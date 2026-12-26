// A small client for AI demos hosted on Hugging Face Spaces (Gradio 4, 5 and 6).

import { AppError } from '../errors.js';
import { readServiceError } from './limits.js';

// A phone that was locked or switched to another app loses its connection without any event.
const SILENCE = 60_000;

async function request(url, { token, signal, headers, ...init } = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...init,
      signal,
      headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch (cause) {
    if (signal?.aborted) throw signal.reason instanceof AppError ? signal.reason : new AppError('stopped');
    throw new AppError(navigator.onLine === false ? 'offline' : 'service-down', { cause });
  }
  if (response.ok) return response;
  if (token && (response.status === 401 || response.status === 403)) throw new AppError('bad-token');
  if (response.status === 429) throw new AppError('busy', { detail: 'HTTP 429' });
  throw new AppError('service-down', { detail: `HTTP ${response.status}` });
}

/** Opens a Space and reads which functions it offers. */
export async function connect(host, { token, signal } = {}) {
  const config = await (await request(`${host}/config`, { token, signal })).json();
  const root = host + (config.api_prefix ?? '');
  const info = await (await request(`${root}/info`, { token, signal })).json();
  return { host, root, config, token, endpoints: info.named_endpoints ?? {} };
}

/** Sends pictures to the Space. Returns the references its functions accept. */
export async function upload(space, blobs, { signal } = {}) {
  const form = new FormData();
  blobs.forEach((blob, i) => form.append('files', blob, `photo-${i + 1}.${blob.type === 'image/png' ? 'png' : 'jpg'}`));
  const paths = await (await request(`${space.root}/upload`, { method: 'POST', body: form, token: space.token, signal })).json();
  return paths.map((path, i) => ({
    path,
    orig_name: `photo-${i + 1}.jpg`,
    size: blobs[i].size,
    mime_type: blobs[i].type || 'image/jpeg',
    meta: { _type: 'gradio.FileData' },
  }));
}

/** Later results of a streaming function arrive as edits to the first one. */
export function applyEdits(value, edits) {
  let result = value;
  for (const [action, path, change] of edits) {
    if (path.length === 0) {
      result = action === 'append' ? result + change : change;
      continue;
    }
    const last = path.at(-1);
    const parent = path.slice(0, -1).reduce((node, key) => node[key], result);
    if (action === 'append') parent[last] += change;
    else if (action === 'delete') Array.isArray(parent) ? parent.splice(last, 1) : delete parent[last];
    else if (action === 'add' && Array.isArray(parent)) parent.splice(last, 0, change);
    else parent[last] = change;
  }
  return result;
}

async function* messages(response, touch) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    touch();
    rest += decoder.decode(value, { stream: true }).replaceAll('\r\n', '\n');
    const events = rest.split('\n\n');
    rest = events.pop();
    for (const event of events) {
      const data = event.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
      if (data) yield JSON.parse(data);
    }
  }
}

/**
 * Runs one function of a Space and waits for its result.
 *
 * @param {object} space    from connect()
 * @param {string} name     for example "/infer"
 * @param {unknown[]} values one per parameter, in order
 * @param {{signal?: AbortSignal, onStatus?: (status: object) => void}} [options]
 */
export async function run(space, name, values, { signal, onStatus } = {}) {
  const { root, token, config } = space;
  const fn = config.dependencies.find((d) => d.api_name === name.slice(1));
  if (!fn) throw new AppError('service-changed', { detail: name });

  // Hidden session values are not listed as parameters but still need a place.
  const types = new Map(config.components.map((c) => [c.id, c.type]));
  const queue = [...values];
  const data = fn.inputs.length === values.length
    ? values
    : fn.inputs.map((id) => (types.get(id) === 'state' ? null : queue.shift()));

  const session = Math.random().toString(36).slice(2, 13);
  const life = new AbortController();
  let seen = Date.now();
  const touch = () => { seen = Date.now(); };
  const watch = setInterval(() => {
    if (Date.now() - seen > SILENCE) life.abort(new AppError('connection'));
  }, 5000);
  const stop = () => life.abort(new AppError('stopped'));
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) stop();

  let ticket;
  try {
    const joined = await request(`${root}/queue/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ data, event_data: null, fn_index: fn.id, trigger_id: null, session_hash: session }),
      token,
      signal: life.signal,
    });
    ticket = (await joined.json()).event_id;
    const stream = await request(`${root}/queue/data?session_hash=${session}`, { token, signal: life.signal });

    let latest = null;
    for await (const message of messages(stream, touch)) {
      const { msg, output } = message;
      if (msg === 'estimation') {
        onStatus?.({ stage: 'queue', ahead: message.rank ?? 0, eta: message.rank_eta });
      } else if (msg === 'process_starts') {
        onStatus?.({ stage: 'start', eta: message.eta });
      } else if (msg === 'progress') {
        const step = message.progress_data?.at(-1);
        if (step) onStatus?.({ stage: 'work', share: step.length ? step.index / step.length : step.progress });
      } else if (msg === 'log' && /waiting for a gpu/i.test(message.log ?? '')) {
        onStatus?.({ stage: 'gpu' });
      } else if (msg === 'process_generating' && message.success) {
        latest = latest
          ? output.data.map((edits, i) => applyEdits(latest[i], edits))
          : output.data;
      } else if (msg === 'process_completed') {
        ticket = null;
        if (!message.success || output.error) throw readServiceError(output);
        return output.data?.length ? output.data : latest;
      } else if (msg === 'unexpected_error') {
        ticket = null;
        throw readServiceError({ error: message.message });
      }
    }
    throw new AppError('connection');
  } catch (error) {
    if (life.signal.aborted) throw life.signal.reason;
    if (error instanceof AppError) throw error;
    throw new AppError('connection', { cause: error });
  } finally {
    clearInterval(watch);
    signal?.removeEventListener('abort', stop);
    if (ticket) {
      request(`${root}/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event_id: ticket, session_hash: session, fn_index: fn.id }),
        token,
        keepalive: true,
      }).catch(() => {});
    }
    life.abort();
  }
}

/** Finds the first picture or video in a result, whatever component returned it. */
export function findFile(result, kind) {
  const pattern = kind === 'video' ? /\.(mp4|webm|mov)(\?|$)/i : /\.(png|jpe?g|webp)(\?|$)/i;
  const look = (node) => {
    if (!node || typeof node !== 'object') return null;
    if (typeof node.path === 'string' && (pattern.test(node.path) || node.mime_type?.startsWith(`${kind}/`))) return node;
    for (const child of Array.isArray(node) ? node : Object.values(node)) {
      const found = look(child);
      if (found) return found;
    }
    return null;
  };
  return look(result);
}

export async function download(space, file, { signal } = {}) {
  const url = file.url?.startsWith('http') ? file.url : `${space.root}/file=${file.path}`;
  const blob = await (await request(url, { token: space.token, signal })).blob();
  if (!blob.size) throw new AppError('service-changed', { detail: 'empty file' });
  return blob;
}
