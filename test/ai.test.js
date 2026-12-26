import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits, findFile } from '../js/ai/gradio.js';
import { readServiceError, readWait } from '../js/ai/limits.js';
import { MOVES, dressPrompt, motionPrompt } from '../js/ai/prompts.js';
import { SPACES, fillInputs, findEndpoint } from '../js/ai/spaces.js';
import { DEVICE_MOVES } from '../js/studio/timeline.js';

const input = (parameter_name, component, initial, extra = {}) => ({
  parameter_name, label: parameter_name, component, parameter_has_default: initial !== undefined, parameter_default: initial, ...extra,
});

test('reads how long until the free quota returns', () => {
  assert.equal(readWait('Try again in 23:12:05'), ((23 * 60 + 12) * 60 + 5) * 1000);
  assert.equal(readWait('Try again in 1 day, 0:00:10'), (24 * 3600 + 10) * 1000);
  assert.equal(readWait('later'), null);
});

test('tells used-up quota, a full queue and a refusal apart', () => {
  const quota = readServiceError({ error: 'You have exceeded your free ZeroGPU quota (60s requested vs. 12s left). Try again in 1:00:00' }, 1000);
  assert.deepEqual([quota.code, quota.needed, quota.left, quota.retryAt], ['quota', 60, 12, 3_601_000]);
  assert.equal(readServiceError({ error: 'You have exceeded your ZeroGPU runs limit' }).code, 'quota');
  assert.equal(readServiceError({ error: 'No GPU was available after 60s' }).code, 'busy');
  assert.equal(readServiceError({ error: 'NSFW content detected' }).code, 'refused');
  assert.equal(readServiceError({ error: null }).code, 'service');
});

test('puts pictures and wishes into a gallery-style service', () => {
  const values = fillInputs([
    input('images', 'Gallery'), input('prompt', 'Textbox'), input('seed', 'Slider', 0), input('randomize_seed', 'Checkbox', false),
    input('true_guidance_scale', 'Slider', 1), input('height', 'Slider', null), input('width', 'Slider', null), input('rewrite_prompt', 'Checkbox', true),
  ], { files: ['model', 'shirt', 'room'], values: { prompt: 'wear it', width: 928, height: 1664 } });
  assert.deepEqual(values[0], [{ image: 'model', caption: null }, { image: 'shirt', caption: null }, { image: 'room', caption: null }]);
  assert.equal(values[1], 'wear it');
  assert.equal(values[3], true);
  assert.deepEqual(values.slice(4), [1, 1664, 928, false]);
});

test('puts model and garment into the right boxes of a try-on service', () => {
  const values = fillInputs([
    input('garment_image', 'Image'), input('person_image', 'Image'),
    input('category', 'Dropdown', 'tops', { type: { enum: ['tops', 'bottoms', 'one-pieces'] } }),
  ], { files: ['model', 'dress'], values: { category: 'one-pieces' } });
  assert.deepEqual(values, ['dress', 'model', 'one-pieces']);
});

test('keeps the video length inside what a service allows', () => {
  const seconds = (description) => fillInputs(
    [input('duration_seconds', 'Slider', 3.5, { type: { description } })], { files: [], values: { seconds: 5 } },
  )[0];
  assert.equal(seconds('numeric value between 0.5 and 5.0'), 5);
  assert.equal(seconds('numeric value between 0.5 and 4'), 4);
});

test('finds the working function even after it was renamed', () => {
  const space = {
    endpoints: {
      '/clear': { parameters: [], returns: [{ component: 'Image' }] },
      '/run_v2': { parameters: [input('image', 'Image'), input('prompt', 'Textbox')], returns: [{ component: 'Video' }] },
    },
  };
  assert.equal(findEndpoint(space, '/generate_video', 'video')[0], '/run_v2');
  assert.throws(() => findEndpoint(space, '/infer', 'image'), { code: 'service-changed' });
});

test('follows streamed edits and finds the resulting file', () => {
  assert.deepEqual(applyEdits({ a: ['x'], t: 'he' }, [['append', ['t'], 'y'], ['add', ['a', 1], 'z'], ['replace', ['a', 0], 'w']]), { a: ['w', 'z'], t: 'hey' });
  const video = { path: '/tmp/a.mp4' };
  assert.equal(findFile([{ video }, 5], 'video'), video);
  assert.equal(findFile([[{ image: { path: '/tmp/b.webp' } }]], 'image').path, '/tmp/b.webp');
  assert.equal(findFile([null, 'text'], 'image'), null);
});

test('numbers the pictures in the order they are sent', () => {
  const both = dressPrompt({ products: 2, hasRoom: true, note: 'tuck it in' });
  assert.match(both, /Pictures 2 and 3/);
  assert.match(both, /room from Picture 4/);
  assert.match(both, /tuck it in/);
  const one = dressPrompt({ products: 1, hasRoom: false, part: 'dress' });
  assert.match(one, /product from Picture 2 as the full outfit/);
  assert.match(one, /Keep the room/);
});

test('every movement also works without AI', () => {
  for (const { id, device } of MOVES) {
    assert.ok(DEVICE_MOVES.includes?.(device) ?? device in DEVICE_MOVES, id);
    assert.match(motionPrompt({ move: id }), /mirror selfie/);
  }
  assert.match(motionPrompt({ move: 'custom', note: 'wave' }), /wave/);
});

test('every AI service is an address the page is allowed to reach', () => {
  for (const { id, host } of Object.values(SPACES).flat()) {
    assert.equal(host, `https://${id.toLowerCase().replace(/[/.]/g, '-')}.hf.space`);
  }
});
