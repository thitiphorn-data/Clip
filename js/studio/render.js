// Turns a still photo or a short video into a finished TikTok clip: 1080 x 1920 MP4, on this device.

import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo,
} from '../../vendor/mediabunny/mediabunny.min.mjs';
import { AppError } from '../errors.js';
import { trueColours } from './colour.js';
import { coverCrop, createEnlarger } from './enlarge.js';
import { VISIBLE, createFaceGuard, createTouchUp, hiddenStretch, watchFaces } from './faces.js';
import { openVideo } from './frames.js';
import { createPuppet } from './puppet.js';
import { findMotion } from './smooth.js';
import { fitMusic } from './sound.js';
import { loopPositions, oncePositions, poseAt } from './timeline.js';

const SIZES = [
  { width: 1080, height: 1920, bitrate: 10_000_000 },
  { width: 720, height: 1280, bitrate: 6_000_000 },
];

const pause = () => new Promise((resolve) => setTimeout(resolve));

function sheet(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function drawCover(context, picture, sourceWidth, sourceHeight, width, height) {
  const [cropX, cropY] = coverCrop(sourceWidth, sourceHeight, width, height);
  const w = sourceWidth * cropX;
  const h = sourceHeight * cropY;
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, (sourceWidth - w) / 2, (sourceHeight - h) / 2, w, h, 0, 0, width, height);
}

const LOOP_SECONDS = 10;

/** Without the finder there is no telling whether a face shows, and the person has to be told so. */
async function unlessStopped(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.warn('face check', error);
    return null;
  }
}

async function photoPainter({ image, move, strength, rounds, hideFace }, { width, height }) {
  const bitmap = await createImageBitmap(image).catch(() => { throw new AppError('image-format'); });
  const photo = sheet(width, height);
  drawCover(photo.getContext('2d'), bitmap, bitmap.width, bitmap.height, width, height);
  bitmap.close();
  const face = hideFace ? await hideFaceIn(photo) : undefined;
  const puppet = await createPuppet(photo);
  if (!puppet) throw new AppError('cannot-export', { detail: 'no webgl' });
  const once = LOOP_SECONDS * 30;
  return {
    fps: 30,
    total: once * rounds,
    found: puppet.found,
    face,
    async paint(context, index) {
      puppet.draw(poseAt(move, (index % once) / once, LOOP_SECONDS, strength));
      context.drawImage(puppet.canvas, 0, 0);
    },
    async close() {
      puppet.dispose();
      photo.width = photo.height = 0;
    },
  };
}

/**
 * Covers whatever shows of a face in a picture.
 * @param {HTMLCanvasElement} canvas changed in place
 * @returns {Promise<'hidden' | 'covered' | 'unchecked'>}
 */
export async function hideFaceIn(canvas) {
  const guard = createFaceGuard(canvas.width, canvas.height);
  const brush = createTouchUp();
  try {
    const found = await unlessStopped(async () => ({ look: await guard.check(canvas) }));
    if (!found) return 'unchecked';
    brush.apply(canvas, found.look);
    return found.look?.shown >= VISIBLE ? 'covered' : 'hidden';
  } finally {
    guard.close();
    brush.close();
  }
}

/**
 * @param {Blob} blob a picture
 * @returns {Promise<{picture: Blob, face: 'hidden' | 'covered' | 'unchecked'}>} the picture without
 *          anything of the face, and whether a lot of it had to be covered
 */
export async function withoutFace(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = sheet(bitmap.width, bitmap.height);
  canvas.getContext('2d', { alpha: false }).drawImage(bitmap, 0, 0);
  bitmap.close();
  try {
    const face = await hideFaceIn(canvas);
    const clean = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    return { picture: clean ?? blob, face };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function videoPainter({ video, loop, rounds, maxSeconds, hideFace }, { width, height }, { onProgress, signal }) {
  const reader = await openVideo(video, { maxSeconds });
  const enlarger = createEnlarger(reader.width, reader.height, width, height);
  let faces;
  try {
    const out = reader.fps < 24.5 && enlarger?.follows ? 30 : reader.fps;
    const seconds = (reader.count - 1) / reader.fps;
    let face;
    let part = {};
    let again = 1;
    // Looking for a face in one frame takes about as long as drawing six, following a movement three.
    const steps = [hideFace ? 6 : 0, enlarger?.follows ? 3 : 0, (loop ? 2 : 1) * rounds * (out / reader.fps)];
    const all = steps.reduce((sum, v) => sum + v);
    if (hideFace) {
      faces = await unlessStopped(() => watchFaces(reader, { signal, onProgress: (share) => onProgress((share * steps[0]) / all) }));
      face = faces ? 'hidden' : 'unchecked';
      if (faces) {
        await reader.retouch(faces.touchUp);
        const clear = hiddenStretch(faces.shown);
        const length = (clear.to - clear.from) / reader.fps;
        if (length > seconds - 0.05) part = {};
        else if (!loop || length < 1.4) face = 'covered'; // too little to work with
        else {
          // The loop keeps its length: the rest of the take is played a little slower, or twice.
          face = 'trimmed';
          const pace = Math.max(0.75, length / Math.min(seconds, LOOP_SECONDS / 2));
          part = { ...clear, pace };
          again = Math.max(1, Math.round(Math.min(2 * seconds, LOOP_SECONDS) / ((2 * length) / pace)));
        }
      }
    }
    const once = (loop ? loopPositions : oncePositions)(reader.count, reader.fps, { out, ...part });
    let motion;
    if (enlarger?.follows) {
      motion = await findMotion(reader, once, {
        signal, onProgress: (done, pairs) => onProgress((steps[0] + (steps[1] * done) / pairs) / all),
      });
    }
    return {
      fps: out,
      total: once.length * rounds * again,
      found: true,
      face,
      before: (steps[0] + steps[1]) / all,
      async paint(context, index) {
        const frame = await reader.at(once[index % once.length]);
        if (!frame.a) return;
        if (enlarger) {
          enlarger.draw(frame, motion?.ways.get(frame.first), motion);
          context.drawImage(enlarger.canvas, 0, 0);
          return;
        }
        drawCover(context, frame.a, reader.width, reader.height, width, height);
        if (frame.mix > 0) {
          context.globalAlpha = frame.mix;
          drawCover(context, frame.b, reader.width, reader.height, width, height);
          context.globalAlpha = 1;
        }
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }

  async function close() {
    faces?.close();
    enlarger?.dispose();
    await reader.close();
  }
}

async function pickSize() {
  if (typeof VideoEncoder === 'undefined') throw new AppError('cannot-export');
  for (const size of SIZES) if (await canEncodeVideo('avc', size)) return size;
  throw new AppError('cannot-export');
}

async function ensureAac() {
  if (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 })) return;
  const { registerAacEncoder } = await import('../../vendor/aac-encoder/mediabunny-aac-encoder.min.mjs');
  registerAacEncoder();
}

/**
 * @param {object} job
 * @param {Blob} [job.image]  a still photo to set in motion, or
 * @param {Blob} [job.video]  a short video to loop
 * @param {string} [job.move] movement for a still photo, one of DEVICE_MOVES
 * @param {number} [job.strength] how much of that movement, 1 = normal
 * @param {boolean} [job.loop] play the video forward then backward (default), or once
 * @param {number} [job.rounds] how many times the loop repeats
 * @param {number} [job.maxSeconds] how much of the video to use
 * @param {boolean} [job.hideFace] make sure that no face can be seen (default)
 * @param {Blob} [job.music]
 * @param {{onProgress?: (share: number) => void, signal?: AbortSignal}} [options]
 * @returns {Promise<{blob: Blob, poster: Blob, seconds: number, width: number, height: number, found: boolean,
 *          face?: 'hidden' | 'trimmed' | 'covered' | 'unchecked'}>} `face` says what was needed to hide it
 */
export async function renderClip(job, { onProgress = () => {}, signal } = {}) {
  const settings = { move: 'sway', strength: 1, loop: true, rounds: 1, maxSeconds: 10, hideFace: true, ...job };
  const size = await pickSize();
  const stopIfAsked = () => { if (signal?.aborted) throw new AppError('stopped'); };
  stopIfAsked();

  const painter = settings.image ? await photoPainter(settings, size) : await videoPainter(settings, size, { onProgress, signal });
  const stage = sheet(size.width, size.height);
  const context = stage.getContext('2d', { alpha: false });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  try {
    const picture = new CanvasSource(stage, {
      codec: 'avc', bitrate: size.bitrate, keyFrameInterval: 1, onEncodedPacket: (packet, meta) => trueColours(meta),
    });
    output.addVideoTrack(picture, { frameRate: painter.fps });
    const seconds = painter.total / painter.fps;
    let sound;
    let music;
    if (settings.music) {
      music = await fitMusic(settings.music, seconds);
      await ensureAac();
      sound = new AudioBufferSource({ codec: 'aac', bitrate: 160_000 });
      output.addAudioTrack(sound);
    }
    await output.start();
    if (sound) await sound.add(music);

    const before = painter.before ?? 0; // share of the work that is done before the first frame is drawn
    let poster;
    for (let i = 0; i < painter.total; i++) {
      stopIfAsked();
      await painter.paint(context, i);
      if (i === 0) poster = await makePoster(stage);
      await picture.add(i / painter.fps, 1 / painter.fps);
      if (i % 3 === 0) {
        onProgress(before + (1 - before) * (i / painter.total));
        await pause(); // lets the page repaint and react to taps
      }
    }
    await output.finalize();
    onProgress(1);
    return {
      blob: new Blob([output.target.buffer], { type: 'video/mp4' }),
      poster,
      seconds,
      width: size.width,
      height: size.height,
      found: painter.found,
      face: painter.face,
    };
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  } finally {
    await painter.close();
    stage.width = stage.height = 0;
  }
}

function makePoster(stage) {
  const small = sheet(540, 960);
  const context = small.getContext('2d', { alpha: false });
  context.imageSmoothingQuality = 'high';
  context.drawImage(stage, 0, 0, small.width, small.height);
  return new Promise((resolve) => small.toBlob(resolve, 'image/jpeg', 0.86));
}
