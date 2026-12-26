// Free video models make about 16 pictures a second; TikTok clips show 30. The pictures in between
// are drawn by following the movement, which is worked out here, off the page's own thread.

import { AppError } from '../errors.js';

const WIDTH = 160; // enough to follow a hand; more only takes longer

/**
 * @param {Awaited<ReturnType<import('./frames.js').openVideo>>} reader
 * @param {number[]} positions the places in the video that will be shown
 * @param {{onProgress?: (done: number, all: number) => void, signal?: AbortSignal}} [options]
 * @returns {Promise<{width: number, height: number, ways: Map<number, Float32Array>}>}
 *          `ways` holds the movement from frame n to n + 1, for each n where it helps
 */
export async function findMotion(reader, positions, { onProgress, signal } = {}) {
  const width = Math.min(WIDTH, reader.width);
  const height = Math.max(2, Math.round((reader.height * width) / reader.width));
  const pairs = [...new Set(positions.filter((p) => p % 1 > 0.01 && p % 1 < 0.99).map(Math.floor))].sort((a, b) => a - b);
  const ways = new Map();
  const motion = { width, height, ways };
  if (!pairs.length) return motion;

  const small = document.createElement('canvas');
  small.width = width;
  small.height = height;
  const context = small.getContext('2d', { alpha: false, willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  const brightness = async (index) => {
    const { a } = await reader.at(index);
    context.drawImage(a, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const grey = new Float32Array(width * height);
    for (let i = 0; i < grey.length; i++) grey[i] = (0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]) / 255;
    return grey;
  };

  const team = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1), pairs.length) }, () => (
    new Worker(new URL('./flow-worker.js', import.meta.url), { type: 'module' })));
  let stop;
  try {
    let left = pairs.length;
    const finished = new Promise((resolve, reject) => {
      stop = () => reject(new AppError('stopped'));
      signal?.addEventListener('abort', stop);
      for (const worker of team) {
        worker.onerror = (event) => { event.preventDefault?.(); reject(new Error(event.message || 'worker')); };
        worker.onmessage = ({ data: { pair, way } }) => {
          if (way) ways.set(pair, way);
          left -= 1;
          onProgress?.(pairs.length - left, pairs.length);
          if (!left) resolve();
        };
      }
    });
    finished.catch(() => {}); // reported where it is awaited
    let last = { index: -1 };
    for (const [n, pair] of pairs.entries()) {
      if (signal?.aborted) throw new AppError('stopped');
      const a = last.index === pair ? last.grey : await brightness(pair);
      last = { index: pair + 1, grey: await brightness(pair + 1) };
      team[n % team.length].postMessage({ pair, width, height, a, b: last.grey });
    }
    await finished;
    return motion;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.warn('smooth motion', error);
    ways.clear(); // the clip still works, with plain blending
    return motion;
  } finally {
    signal?.removeEventListener('abort', stop);
    for (const worker of team) worker.terminate();
    small.width = small.height = 0;
  }
}
