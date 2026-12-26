// The steps from photos to a finished clip. The result of every step is kept, so a clip that stops
// halfway continues from there instead of using up the free AI quota again.

import { currentToken, readAccount } from './ai/account.js';
import { MOTION_AVOID, dressPrompt, findMove, findPart, motionPrompt } from './ai/prompts.js';
import { runOnFreeSpace } from './ai/spaces.js';
import { AppError, explain } from './errors.js';
import { preparePhoto } from './photos.js';
import { dropUnused, erase, loadFile, newId, readAll, saveFile, write } from './store.js';
import { renderClip } from './studio/render.js';

const clips = new Map();
const line = [];
const watchers = new Set();
let current = null;
let extraFiles = () => [];

/** Hears about every change: {id, kind: 'change' | 'progress' | 'removed'} */
export function watchClips(listener) {
  watchers.add(listener);
  return () => watchers.delete(listener);
}

const tell = (id, kind) => watchers.forEach((listener) => listener({ id, kind }));

export const getClip = (id) => clips.get(id);
export const listClips = () => [...clips.values()].sort((a, b) => b.createdAt - a.createdAt);
export const isBusy = (clip) => clip.state === 'working' || clip.state === 'waiting';

async function update(clip, changes) {
  Object.assign(clip, changes, { status: null });
  const { status, ...stored } = clip;
  await write('clips', clip.id, stored);
  tell(clip.id, 'change');
}

/** @param {() => string[]} otherFiles stored files in use outside of clips, such as the draft */
export async function loadClips(otherFiles) {
  extraFiles = otherFiles;
  for (const clip of await readAll('clips')) {
    clips.set(clip.id, { ...clip, status: null });
    if (isBusy(clip)) await update(clips.get(clip.id), { state: 'stopped', error: explain(new AppError('stopped')) });
  }
  await tidy();
}

async function tidy() {
  const used = [...clips.values()].flatMap(({ inputs, files }) => [
    inputs.pose, inputs.room, inputs.music, ...inputs.products, ...Object.values(files),
  ]);
  await dropUnused([...used, ...extraFiles()].filter(Boolean));
}

/**
 * @param {object} request
 * @param {object} request.inputs  stored file ids: pose, products[], room, music
 * @param {object} [request.files] already finished parts: still or video
 * @param {object} request.options move, note, part, engine ('ai' | 'device'), rounds, preview
 */
export async function addClip({ inputs, files = {}, options }) {
  const clip = {
    id: newId(),
    createdAt: Date.now(),
    state: 'waiting',
    step: null,
    status: null,
    inputs: { pose: null, products: [], room: null, music: null, ...inputs },
    files: { still: null, video: null, clip: null, poster: null, ...files },
    options: { move: 'hem', note: '', part: 'auto', engine: 'ai', rounds: 1, preview: false, ...options },
    motion: files.video ? 'own' : null,
    notice: null,
    error: null,
    seconds: null,
  };
  clips.set(clip.id, clip);
  await continueClip(clip.id);
  return clip.id;
}

/** Puts a clip (back) in line, optionally with other choices or with some parts redone. */
export async function continueClip(id, { inputs, files, options, ...rest } = {}) {
  const clip = clips.get(id);
  if (!clip || current?.id === id) return;
  await update(clip, {
    ...rest,
    inputs: { ...clip.inputs, ...inputs },
    files: { ...clip.files, ...files },
    options: { ...clip.options, ...options },
    state: 'waiting',
    error: null,
  });
  if (!line.includes(id)) line.push(id);
  next();
}

export async function stopClip(id) {
  if (current?.id === id) {
    current.controller.abort(new AppError('stopped'));
    return;
  }
  const at = line.indexOf(id);
  if (at >= 0) line.splice(at, 1);
  const clip = clips.get(id);
  if (clip && isBusy(clip)) await update(clip, { state: 'stopped', error: explain(new AppError('stopped')) });
}

export async function deleteClip(id) {
  await stopClip(id);
  clips.delete(id);
  await erase('clips', id);
  tell(id, 'removed');
  await tidy();
}

async function next() {
  if (current || !line.length) return;
  const id = line.shift();
  const clip = clips.get(id);
  if (!clip) {
    next();
    return;
  }
  current = { id, controller: new AbortController() };
  const { signal } = current.controller;
  const awake = keepAwake();
  try {
    await work(clip, signal);
  } catch (error) {
    if (error.code !== 'stopped') console.warn(error);
    await rememberQuota(error);
    if (clips.has(id)) await update(clip, { state: 'stopped', error: explain(error) });
  } finally {
    current = null;
    awake.end();
    await tidy().catch(() => {});
    next();
  }
}

async function work(clip, signal) {
  const { inputs, files, options } = clip;
  await update(clip, { state: 'working', step: files.still || files.video ? clip.step : 'dress' });
  const report = (status) => {
    clip.status = status;
    tell(clip.id, 'progress');
  };
  const ai = (stage, job) => steady(
    async () => runOnFreeSpace(stage, job, { token: await currentToken(), signal, onStatus: report }),
    signal,
  );

  if (!files.still && !files.video) {
    const pictures = await Promise.all([inputs.pose, ...inputs.products, inputs.room].filter(Boolean).map(loadFile));
    const hasRoom = Boolean(inputs.room);
    const { blob, space } = await ai('dress', {
      pictures,
      values: {
        prompt: dressPrompt({ products: inputs.products.length, hasRoom, part: options.part, note: options.dressNote }),
        width: 928,
        height: 1664,
        category: findPart(options.part).category,
      },
      needsMany: hasRoom || inputs.products.length > 1 || options.part === 'extra',
    });
    files.still = await saveFile(await preparePhoto(blob, 2048, 0.94));
    await update(clip, { dressedBy: space });
    if (options.preview) {
      await update(clip, { state: 'review' });
      return;
    }
  }

  if (!files.video && options.engine === 'ai') {
    await update(clip, { step: 'move', notice: null });
    try {
      const { blob, space } = await ai('move', {
        pictures: [await loadFile(files.still)],
        values: { prompt: motionPrompt(options), negative: MOTION_AVOID, seconds: 5, steps: 4, fps: 32, width: 576, height: 1024 },
      });
      files.video = await saveFile(blob);
      await update(clip, { motion: 'ai', movedBy: space });
    } catch (error) {
      // The clip still gets made: the phone moves the picture instead.
      if (error.code === 'stopped') throw error;
      await rememberQuota(error);
      await update(clip, { notice: explain(error) });
    }
  }

  await update(clip, { step: 'cut' });
  const music = await loadFile(inputs.music);
  const source = files.video
    ? { video: await loadFile(files.video), loop: true }
    : { image: await loadFile(files.still), move: findMove(options.move).device };
  const result = await steady(() => renderClip(
    { ...source, music, rounds: options.rounds },
    { signal, onProgress: (share) => report({ stage: 'work', share }) },
  ), signal);
  files.clip = await saveFile(result.blob);
  files.poster = await saveFile(result.poster);
  await update(clip, {
    state: 'done',
    step: null,
    motion: files.video ? clip.motion ?? 'own' : 'device',
    seconds: result.seconds,
    finishedAt: Date.now(),
  });
}

/** Tries once more when the first try died because the phone was locked or showed another app. */
async function steady(task, signal) {
  let wasHidden = document.hidden;
  const note = () => { wasHidden ||= document.hidden; };
  document.addEventListener('visibilitychange', note);
  try {
    return await task();
  } catch (error) {
    const final = ['stopped', 'quota', 'guest-quota', 'signed-out'].includes(error.code);
    const interrupted = error.code === 'connection' || (wasHidden && !final);
    if (!interrupted || signal.aborted) throw error;
    await visible(signal);
    return task();
  } finally {
    document.removeEventListener('visibilitychange', note);
  }
}

function visible(signal) {
  if (!document.hidden) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', check);
      resolve();
    };
    document.addEventListener('visibilitychange', check);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

async function rememberQuota({ code, retryAt }) {
  if (code === 'quota' && retryAt && await readAccount()) await write('settings', 'quota', { until: retryAt });
}

function keepAwake() {
  let lock = null;
  let over = false;
  const ask = async () => {
    if (over || document.hidden) return;
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (over) lock?.release();
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  return {
    end() {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      lock?.release().catch(() => {});
    },
  };
}
