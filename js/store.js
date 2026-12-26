// Everything the person makes stays on this device, in the browser's own database.

import { AppError } from './errors.js';

const STORES = ['clips', 'files', 'settings'];
const memory = Object.fromEntries(STORES.map((name) => [name, new Map()]));
let opening;

function open() {
  opening ??= new Promise((resolve) => {
    let request;
    try {
      request = indexedDB.open('mirror-clips', 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => STORES.forEach((name) => request.result.createObjectStore(name));
    request.onsuccess = () => resolve(request.result);
    // Private browsing can refuse storage. The app still works until the page is closed.
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return opening;
}

async function act(name, mode, work, fallback) {
  const database = await open();
  if (!database) return fallback(memory[name]);
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(name, mode);
    const request = work(transaction.objectStore(name));
    const fail = () => {
      const full = /quota/i.test(`${transaction.error?.name} ${request.error?.name}`);
      reject(new AppError(full ? 'storage-full' : 'unknown', { cause: transaction.error ?? request.error }));
    };
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
}

export const read = (store, key) => act(store, 'readonly', (s) => s.get(key), (m) => m.get(key));
export const readAll = (store) => act(store, 'readonly', (s) => s.getAll(), (m) => [...m.values()]);
export const readKeys = (store) => act(store, 'readonly', (s) => s.getAllKeys(), (m) => [...m.keys()]);
export const write = (store, key, value) => act(store, 'readwrite', (s) => s.put(value, key), (m) => { m.set(key, value); });
export const erase = (store, key) => act(store, 'readwrite', (s) => s.delete(key), (m) => { m.delete(key); });
export const eraseAll = (store) => act(store, 'readwrite', (s) => s.clear(), (m) => { m.clear(); });

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Files are kept as raw bytes: Safari has lost stored Blobs in the past. */
export async function saveFile(blob) {
  const id = newId();
  await write('files', id, { type: blob.type, bytes: await blob.arrayBuffer() });
  return id;
}

export async function loadFile(id) {
  const file = id && await read('files', id);
  return file ? new Blob([file.bytes], { type: file.type }) : null;
}

const urls = new Map();

/** A link to a stored file that <img> and <video> can show. */
export async function fileUrl(id) {
  if (!urls.has(id)) {
    urls.set(id, loadFile(id).then((blob) => {
      if (!blob) urls.delete(id);
      return blob ? URL.createObjectURL(blob) : null;
    }));
  }
  return urls.get(id);
}

/** Deletes stored files that nothing refers to any more. */
export async function dropUnused(usedIds) {
  const used = new Set(usedIds);
  for (const id of await readKeys('files')) {
    if (used.has(id)) continue;
    await erase('files', id);
    const url = await urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
  }
}
