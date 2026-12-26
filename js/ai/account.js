// Signing in to Hugging Face, so the free AI counts against the person's own daily quota instead
// of the small one that everybody without an account shares.
//
// This is OAuth with PKCE. The site introduces itself with the file named below: Hugging Face
// reads it from the site's own address, so there is nothing to register and no secret to keep.
// The file must list the exact address the site is opened at.

import { AppError } from '../errors.js';
import { erase, read, write } from '../store.js';

const HUB = 'https://huggingface.co';
const IDENTITY = 'oauth/client.json';
const SOON = 20 * 60_000;

const home = () => new URL('./', location.href.split(/[?#]/)[0]).href;
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const random = (length) => base64url(crypto.getRandomValues(new Uint8Array(length)));

/** @returns {Promise<{name: string, token: string, refresh?: string, until?: number} | undefined>} */
export const readAccount = () => read('settings', 'login');

let identity;

/** The site's own identity, or null where it is not valid (a copy at another address, a test server). */
export function readIdentity() {
  identity ??= fetch(IDENTITY)
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => (data?.client_id === home() + IDENTITY && data.redirect_uris.includes(home()) ? data : null))
    .catch(() => null)
    .then((found) => { if (!found) identity = undefined; return found; });
  return identity;
}

/**
 * Leaves for the sign-in page. The person comes back to this page with a code in the address.
 * @param {object} [then] what to go on with afterwards
 */
export async function signIn(then = {}) {
  const client = await readIdentity();
  if (!client) throw new AppError('no-sign-in');
  const verifier = random(48);
  const state = random(16);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  await write('settings', 'signing-in', { state, verifier, then, at: Date.now() });
  const url = new URL(`${HUB}/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: home(),
    response_type: 'code',
    scope: 'openid profile',
    state,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
  });
  location.assign(url);
}

/**
 * Picks up the answer of the sign-in page, if there is one in the address.
 * @returns {Promise<null | {then: object, error?: AppError}>}
 */
export async function finishSignIn() {
  const answer = new URL(location.href).searchParams;
  if (!answer.has('state') || !(answer.has('code') || answer.has('error'))) return null;
  // The code works once and should not stay in the address or be shared with a link.
  history.replaceState(null, '', home());
  const started = await read('settings', 'signing-in');
  await erase('settings', 'signing-in');
  const then = started?.then ?? {};
  if (!started || started.state !== answer.get('state')) return { then: {}, error: new AppError('sign-in') };
  if (answer.has('error')) {
    const code = answer.get('error') === 'access_denied' ? 'sign-in-cancelled' : 'sign-in';
    return { then, error: new AppError(code, { detail: answer.get('error_description') ?? answer.get('error') }) };
  }
  try {
    const client = await readIdentity();
    if (!client) throw new AppError('no-sign-in');
    const login = await askForToken({
      grant_type: 'authorization_code',
      client_id: client.client_id,
      code: answer.get('code'),
      redirect_uri: home(),
      code_verifier: started.verifier,
    });
    await keep({ ...login, name: await readName(login.token) });
    return { then };
  } catch (error) {
    return { then, error: error instanceof AppError ? error : new AppError('sign-in', { cause: error }) };
  }
}

async function askForToken(form) {
  let response;
  try {
    response = await fetch(`${HUB}/oauth/token`, { method: 'POST', body: new URLSearchParams(form) });
  } catch (cause) {
    throw new AppError('hub-down', { cause });
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok || !answer.access_token) {
    throw new AppError(response.status >= 500 ? 'hub-down' : 'sign-in', { detail: answer.error_description ?? answer.error ?? `HTTP ${response.status}` });
  }
  return {
    token: answer.access_token,
    refresh: answer.refresh_token ?? form.refresh_token ?? null,
    until: answer.expires_in ? Date.now() + answer.expires_in * 1000 : null,
  };
}

async function readName(token) {
  const response = await fetch(`${HUB}/oauth/userinfo`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
  return (response?.ok && (await response.json()).preferred_username) || '';
}

async function keep(login) {
  await write('settings', 'login', login);
  await erase('settings', 'quota'); // that was about the shared quota
}

/** For people who would rather paste a token, and for copies of this site at another address. */
export async function useToken(token) {
  let response;
  try {
    response = await fetch(`${HUB}/api/whoami-v2`, { headers: { Authorization: `Bearer ${token}` } });
  } catch (cause) {
    throw new AppError('hub-down', { cause });
  }
  if (!response.ok) throw new AppError(response.status >= 500 ? 'hub-down' : 'bad-token', { detail: `HTTP ${response.status}` });
  await keep({ token, name: (await response.json()).name ?? '' });
}

let renewing = null;

/** The token to send with AI requests, renewed when it is about to run out. */
export async function currentToken() {
  const login = await readAccount();
  if (!login) return undefined;
  if (!login.until || login.until - Date.now() > SOON) return login.token;
  renewing ??= renew(login).finally(() => { renewing = null; });
  return renewing;
}

async function renew(login) {
  try {
    const client = login.refresh && await readIdentity();
    if (!client) throw new AppError('signed-out');
    const fresh = await askForToken({ grant_type: 'refresh_token', client_id: client.client_id, refresh_token: login.refresh });
    await write('settings', 'login', { ...login, ...fresh });
    return fresh.token;
  } catch (error) {
    if (login.until > Date.now()) return login.token; // still good for now
    if (error.code === 'hub-down') throw error;
    await erase('settings', 'login');
    throw new AppError('signed-out', { cause: error, detail: error.detail });
  }
}

export async function signOut() {
  const login = await readAccount();
  await erase('settings', 'login');
  await erase('settings', 'quota');
  const client = login?.refresh && await readIdentity();
  if (!client) return;
  fetch(`${HUB}/oauth/revoke`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: client.client_id, token: login.refresh, token_type_hint: 'refresh_token' }),
    keepalive: true,
  }).catch(() => {});
}
