import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const HOME = 'https://thitiphorn-data.github.io/Clip/';
const card = JSON.parse(readFileSync(new URL('../oauth/client.json', import.meta.url), 'utf8'));

// A page and a Hugging Face to talk to. Without a browser database the app keeps things in memory.
const page = { href: HOME, went: null };
globalThis.location = { get href() { return page.href; }, assign: (url) => { page.went = new URL(url); } };
globalThis.history = { replaceState: (state, title, url) => { page.href = url; } };
const hub = { asked: [], token: () => ({ access_token: 'first', refresh_token: 'again', expires_in: 28800 }), status: 200 };
globalThis.fetch = async (url, { body, headers } = {}) => {
  const answer = (data, status = 200) => new Response(JSON.stringify(data), { status });
  if (url === 'oauth/client.json') return answer(card);
  hub.asked.push({ url, form: body && Object.fromEntries(body), headers });
  if (url.endsWith('/oauth/token')) return answer(hub.token(), hub.status);
  if (url.endsWith('/oauth/userinfo')) return answer({ preferred_username: 'somchai' });
  if (url.endsWith('/api/whoami-v2')) return answer({ name: 'somsri' }, headers.Authorization.includes('good') ? 200 : 401);
  return answer({});
};

const account = await import('../js/ai/account.js');
const { whoseQuota } = await import('../js/ai/spaces.js');
const { AppError } = await import('../js/errors.js');
const { write } = await import('../js/store.js');

test('the card the site shows to Hugging Face names its own address', () => {
  assert.equal(card.client_id, `${HOME}oauth/client.json`);
  assert.deepEqual(card.redirect_uris, [HOME]);
  assert.equal(card.token_endpoint_auth_method, 'none');
});

test('signs in, comes back and remembers what to go on with', async () => {
  page.href = `${HOME}?openExternalBrowser=1#x`;
  await account.signIn({ create: true });
  const asked = Object.fromEntries(page.went.searchParams);
  assert.equal(page.went.origin + page.went.pathname, 'https://huggingface.co/oauth/authorize');
  assert.equal(asked.redirect_uri, HOME);
  assert.equal(asked.scope, 'openid profile');

  page.href = `${HOME}?code=abc&state=${asked.state}`;
  assert.deepEqual(await account.finishSignIn(), { then: { create: true } });
  assert.equal(page.href, HOME, 'the code does not stay in the address');
  const { form } = hub.asked.find(({ url }) => url.endsWith('/oauth/token'));
  assert.equal(form.code, 'abc');
  assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'), asked.code_challenge);
  assert.equal((await account.readAccount()).name, 'somchai');
  assert.equal(await account.currentToken(), 'first');
});

test('does not accept an answer it did not ask for', async () => {
  await account.signIn();
  page.href = `${HOME}?code=abc&state=somebody-else`;
  assert.equal((await account.finishSignIn()).error.code, 'sign-in');
  page.href = `${HOME}?openExternalBrowser=1`;
  assert.equal(await account.finishSignIn(), null);
});

test('tells a change of mind from a failure', async () => {
  await account.signIn({ clip: 'c1' });
  page.href = `${HOME}?error=access_denied&state=${page.went.searchParams.get('state')}`;
  const back = await account.finishSignIn();
  assert.deepEqual([back.error.code, back.then], ['sign-in-cancelled', { clip: 'c1' }]);
});

test('renews a login before it runs out, once for everybody who waits', async () => {
  await write('settings', 'login', { token: 'old', refresh: 'r1', until: Date.now() + 60_000, name: 'somchai' });
  hub.asked = [];
  hub.token = () => ({ access_token: 'new', expires_in: 28800 });
  assert.deepEqual(await Promise.all([account.currentToken(), account.currentToken()]), ['new', 'new']);
  assert.equal(hub.asked.length, 1);
  assert.equal(hub.asked[0].form.refresh_token, 'r1');
  const login = await account.readAccount();
  assert.deepEqual([login.refresh, login.name], ['r1', 'somchai']);
});

test('keeps using a login that still works when it cannot be renewed, and drops a dead one', async () => {
  hub.status = 400;
  hub.token = () => ({ error: 'invalid_grant' });
  await write('settings', 'login', { token: 'old', refresh: 'r1', until: Date.now() + 60_000 });
  assert.equal(await account.currentToken(), 'old');
  await write('settings', 'login', { token: 'old', refresh: 'r1', until: Date.now() - 1 });
  await assert.rejects(account.currentToken(), { code: 'signed-out' });
  assert.equal(await account.readAccount(), undefined);
  assert.equal(await account.currentToken(), undefined);
});

test('takes a pasted token only if Hugging Face knows it', async () => {
  await assert.rejects(account.useToken('hf_bad'), { code: 'bad-token' });
  await account.useToken('hf_good');
  assert.deepEqual(await account.readAccount(), { token: 'hf_good', name: 'somsri' });
  assert.equal(await account.currentToken(), 'hf_good');
  await account.signOut();
  assert.equal(await account.readAccount(), undefined);
});

test('says whose quota is used up', () => {
  const shared = new AppError('quota', { detail: 'You have exceeded your ZeroGPU runs limit. Authenticate with a Hugging Face token for more quota' });
  assert.equal(whoseQuota(shared, undefined).code, 'guest-quota');
  assert.equal(whoseQuota(shared, 'hf_x').code, 'signed-out', 'the login did not count');
  const own = new AppError('quota', { detail: 'You have exceeded your free ZeroGPU quota (60s requested vs. 12s left). Subscribe to Hugging Face PRO', left: 12 });
  assert.equal(whoseQuota(own, 'hf_x'), own);
});
