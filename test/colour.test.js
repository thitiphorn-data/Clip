import assert from 'node:assert/strict';
import test from 'node:test';
import { isFullRange, trueColours } from '../js/studio/colour.js';

const bytes = (hex) => Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
// Beginnings of real files: one written by Chrome, one by an iPhone, one by x264.
const CHROME = bytes('01640c28ffe1001467640c28ac18d0088078f2f37010d0107844235001000468ce3c80');
const IPHONE = bytes('01420028ffe1000b27420028ab402201e3cba001000428ce3c80');
const X264 = bytes('0164001fffe1001b6764001facd94090081a6a021a02800000030080000010078c18cb01000668eb');

test('reads the range of brightness out of the video itself', () => {
  assert.equal(isFullRange(CHROME), true);
  assert.equal(isFullRange(IPHONE), false);
  assert.equal(isFullRange(X264), false);
});

test('the file says about its colours what the video says', () => {
  const colorSpace = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true };
  const washedOut = { decoderConfig: { codec: 'avc1.420028', description: IPHONE.buffer, colorSpace } };
  trueColours(washedOut);
  assert.equal(washedOut.decoderConfig.colorSpace.fullRange, false);
  assert.equal(washedOut.decoderConfig.colorSpace.matrix, 'bt709');
  assert.equal(colorSpace.fullRange, true, 'the encoder\'s own description is left alone');
  const right = { decoderConfig: { codec: 'avc1.640c28', description: CHROME, colorSpace } };
  trueColours(right);
  assert.equal(right.decoderConfig.colorSpace, colorSpace);
  assert.doesNotThrow(() => trueColours({ decoderConfig: { description: new Uint8Array(3), colorSpace } }));
  assert.doesNotThrow(() => trueColours(undefined));
});
