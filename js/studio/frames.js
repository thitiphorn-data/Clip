// Random access to the frames of a video file, light enough for a phone.

import {
  ALL_FORMATS, BlobSource, EncodedPacketSink, Input, VideoSampleSink,
} from '../../vendor/mediabunny/mediabunny.min.mjs';
import { AppError } from '../errors.js';

// Going backwards means decoding forward in short runs. Twelve frames at a time keeps memory low.
const RUN = 12;

/**
 * @param {Blob} blob
 * @param {{maxSeconds?: number, maxSide?: number}} [limits]
 */
export async function openVideo(blob, { maxSeconds = 10, maxSide = 1920 } = {}) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack().catch(() => null);
  if (!track) throw new AppError('not-a-video');
  if (!(await track.canDecode())) throw new AppError('video-format');

  let times = [];
  const packets = new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true });
  for await (const packet of packets) if (packet.timestamp > -1e-4) times.push(packet.timestamp);
  times.sort((a, b) => a - b);
  times = times.filter((t) => t < times[0] + maxSeconds);
  if (times.length < 2) throw new AppError('video-too-short');

  // Slow-motion and 60 fps phone recordings carry more frames than a clip needs.
  const rate = () => (times.length - 1) / (times.at(-1) - times[0]);
  const every = Math.max(1, Math.round(rate() / 30));
  if (every > 1) times = times.filter((_, i) => i % every === 0);

  const fullWidth = await track.getDisplayWidth();
  const fullHeight = await track.getDisplayHeight();
  const scale = Math.min(1, maxSide / Math.max(fullWidth, fullHeight));
  const width = Math.round(fullWidth * scale);
  const height = Math.round(fullHeight * scale);

  const sink = new VideoSampleSink(track);
  const held = new Map();
  const spare = [];
  let stream = null;
  let touchUp = null;

  const nearest = (time) => {
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < time - 1e-4) lo = mid + 1;
      else hi = mid;
    }
    return Math.abs(times[lo] - time) < 2e-3 ? lo : -1;
  };

  const keep = (sample) => {
    const index = nearest(sample.timestamp);
    if (index >= 0 && !held.has(index)) {
      let canvas = spare.pop();
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
      }
      sample.draw(canvas.getContext('2d', { alpha: false }), 0, 0, width, height);
      touchUp?.(canvas, index);
      held.set(index, canvas);
    }
    sample.close();
    return index;
  };

  const stopStream = async () => {
    await stream?.return();
    stream = null;
  };

  async function load(index, backwards) {
    if (held.has(index)) return;
    if (backwards) {
      await stopStream();
      const from = Math.max(0, index - RUN + 1);
      for await (const sample of sink.samples(times[from], times[index] + 1e-3)) keep(sample);
      return;
    }
    stream ??= sink.samples(times[index]);
    for (;;) {
      const { value, done } = await stream.next();
      if (done) return;
      if (keep(value) >= index) return;
    }
  }

  let previous = -1;

  return {
    count: times.length,
    fps: rate(),
    width,
    height,

    /** The two frames around a fractional position, how much of the second one to show, and the first one's number. */
    async at(position) {
      const first = Math.min(times.length - 1, Math.floor(position + 1e-6));
      const second = Math.min(times.length - 1, first + 1);
      const mix = second === first ? 0 : Math.max(0, position - first);
      const backwards = position < previous;
      if (position < previous && previous - position > RUN) await stopStream(); // a new round starts
      previous = position;

      const wanted = mix > 0.01 ? [first, second] : [first];
      for (const index of backwards ? wanted.reverse() : wanted) await load(index, backwards && previous > 0);
      for (const [index, canvas] of held) {
        if (backwards ? index > second : index < first) {
          held.delete(index);
          spare.push(canvas);
        }
      }
      const a = held.get(first) ?? held.values().next().value;
      return { a, b: held.get(second) ?? a, mix: mix > 0.01 ? mix : 0, first };
    },

    /** From now on, `change(canvas, index)` is applied to every frame before it is handed out. */
    async retouch(change) {
      await stopStream();
      spare.push(...held.values());
      held.clear();
      previous = -1;
      touchUp = change;
    },

    async close() {
      await stopStream();
      for (const canvas of [...held.values(), ...spare]) canvas.width = canvas.height = 0;
      held.clear();
      input.dispose();
    },
  };
}
