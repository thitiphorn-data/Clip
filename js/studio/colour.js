// Tells players the truth about the colours. Some encoders (Safari's among them) store the picture
// in the usual video range, 16 to 235, but describe it as full range, 0 to 255. Players that trust
// the description then show grey blacks and dull whites.

/** Reads numbers of any number of bits, with the 03 bytes taken out that H.264 puts after two zeros. */
function bitReader(bytes) {
  const clean = [];
  for (let i = 0; i < bytes.length; i++) {
    if (!(bytes[i] === 3 && i > 1 && bytes[i - 1] === 0 && bytes[i - 2] === 0)) clean.push(bytes[i]);
  }
  let at = 0;
  const bit = () => {
    if (at >= clean.length * 8) throw new RangeError('end of data');
    const value = (clean[at >> 3] >> (7 - (at & 7))) & 1;
    at += 1;
    return value;
  };
  const bits = (count) => { let value = 0; while (count--) value = value * 2 + bit(); return value; };
  const number = () => { let zeros = 0; while (!bit()) zeros += 1; return 2 ** zeros - 1 + bits(zeros); };
  const signed = () => { const value = number(); return value % 2 ? (value + 1) / 2 : -value / 2; };
  return { bit, bits, number, signed };
}

/**
 * @param {Uint8Array} config the "avcC" description of an H.264 video
 * @returns {boolean} whether its brightness goes from 0 to 255; left unsaid, it goes from 16 to 235
 */
export function isFullRange(config) {
  const length = (config[6] << 8) | config[7];
  const { bit, bits, number, signed } = bitReader(config.subarray(9, 8 + length));
  const profile = bits(8);
  bits(16);
  number();
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(profile)) {
    const chroma = number();
    if (chroma === 3) bit();
    number();
    number();
    bit();
    if (bit()) {
      for (let list = 0; list < (chroma === 3 ? 12 : 8); list++) {
        if (!bit()) continue;
        let last = 8;
        let next = 8;
        for (let k = 0; k < (list < 6 ? 16 : 64) && next; k++) {
          next = (last + signed() + 256) % 256;
          last = next || last;
        }
      }
    }
  }
  number();
  const order = number();
  if (order === 0) number();
  if (order === 1) {
    bit();
    signed();
    signed();
    for (let left = number(); left > 0; left--) signed();
  }
  number();
  bit();
  number();
  number();
  if (!bit()) bit();
  bit();
  if (bit()) for (let side = 0; side < 4; side++) number();
  if (!bit()) return false; // nothing is said about how the picture is shown
  if (bit() && bits(8) === 255) bits(32);
  if (bit()) bit();
  if (!bit()) return false;
  bits(3);
  return bit() === 1;
}

/**
 * Corrects the colour description that goes into the file, so that it says what the video says.
 * @param {EncodedVideoChunkMetadata} [meta] comes with the first encoded frame
 */
export function trueColours(meta) {
  const config = meta?.decoderConfig;
  if (!config?.description || !config.colorSpace) return;
  const { description, colorSpace } = config;
  try {
    const bytes = ArrayBuffer.isView(description)
      ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description);
    const fullRange = isFullRange(bytes);
    if (fullRange === colorSpace.fullRange) return;
    const { primaries, transfer, matrix } = colorSpace;
    meta.decoderConfig = { ...config, colorSpace: { primaries, transfer, matrix, fullRange } };
  } catch (error) {
    console.warn('colour description', error);
  }
}
