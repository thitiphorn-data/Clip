// Fits a song from the phone to the clip's length.

import { AppError } from '../errors.js';

const RATE = 48000;

/** @returns {Promise<AudioBuffer>} exactly `seconds` long, with a soft start and end */
export async function fitMusic(blob, seconds) {
  const offline = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  let song;
  try {
    song = await offline.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new AppError('music-format');
  }
  const player = offline.createBufferSource();
  player.buffer = song;
  player.loop = song.duration < seconds;
  const volume = offline.createGain();
  volume.gain.setValueAtTime(0, 0);
  volume.gain.linearRampToValueAtTime(1, 0.04);
  volume.gain.setValueAtTime(1, Math.max(0.05, seconds - 0.4));
  volume.gain.linearRampToValueAtTime(0, seconds);
  player.connect(volume).connect(offline.destination);
  player.start();
  return offline.startRendering();
}
