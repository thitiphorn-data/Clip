import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits, findFile } from '../js/ai/gradio.js';
import { readServiceError, readWait } from '../js/ai/limits.js';
import {
  HAIRS, MOVES, PART_CHOICES, POSES, REMOVALS, STRENGTHS, dressPrompt, editPrompt, isDecent, isWorn, motionPrompt, wantsMore,
} from '../js/ai/prompts.js';
import { SPACES, fillInputs, findEndpoint, runOnFreeSpace } from '../js/ai/spaces.js';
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
  assert.match(dressPrompt({ products: 3, hasRoom: true }), /Pictures 2 to 4.*room from Picture 5/s);
  const one = dressPrompt({ products: 1, hasRoom: false, part: 'dress' });
  assert.match(one, /dress from Picture 2/);
  assert.match(one, /same as in Picture 1/);
  assert.doesNotMatch(one, /Picture 3/);
});

test('the old trousers go when a dress comes, and stay when a top comes', () => {
  const prompt = (part) => dressPrompt({ products: 1, hasRoom: false, part });
  assert.match(prompt('dress'), /old trousers or skirt are completely gone.*No trousers.*bare legs/s);
  assert.match(prompt('set'), /old trousers or skirt are completely gone/);
  assert.doesNotMatch(prompt('set'), /bare legs/, 'a set may well have trousers');
  assert.match(prompt('top'), /trousers or skirt and the shoes from Picture 1 stay/);
  assert.match(prompt('extra'), /keeps all clothes/);
  assert.equal(new Set(PART_CHOICES.map(({ id }) => prompt(id))).size, PART_CHOICES.length);
});

test('no instruction ever leaves the face in view or the model undressed', () => {
  const all = [
    ...PART_CHOICES.map(({ id }) => dressPrompt({ products: 1, hasRoom: true, part: id })),
    ...POSES.flatMap(({ id }) => [dressPrompt({ products: 1, hasRoom: false, pose: id }), editPrompt({ kind: 'pose', pose: id })]),
    ...HAIRS.map(({ id }) => editPrompt({ kind: 'hair', hair: id })),
    ...REMOVALS.flatMap(({ id }) => [true, false].map((painted) => editPrompt({ kind: 'remove', things: [id], painted }))),
    editPrompt({ kind: 'face' }),
  ];
  for (const text of all) {
    assert.match(text, /completely hidden behind it|only the hair on the back of the head is seen/, text);
    assert.match(text, /adult and fully dressed/, text);
  }
  for (const { id } of POSES) assert.match(motionPrompt({ pose: id }), /always covered|only the hair is seen/);
});

test('a new pose or hairstyle replaces the old one and needs an AI that can do both', () => {
  const plain = dressPrompt({ products: 1, hasRoom: false });
  assert.match(plain, /exactly the same pose/);
  assert.match(plain, /so does the hair/);
  assert.equal(wantsMore({ pose: 'keep', hair: 'keep' }), false);
  const other = dressPrompt({ products: 1, hasRoom: false, pose: 'waist', hair: 'bun' });
  assert.match(other, /new pose.*hand on the waist/s);
  assert.match(other, /high bun/);
  assert.doesNotMatch(other, /same pose|so does the hair/);
  assert.equal(wantsMore({ pose: 'waist', hair: 'keep' }), true);
  assert.equal(wantsMore({ pose: 'keep', hair: 'custom' }), true);
  assert.match(editPrompt({ kind: 'hair', hair: 'custom', note: 'สีน้ำตาลทอง' }), /สีน้ำตาลทอง/);
});

test('a new hairstyle keeps the old colour, by name when it is known', () => {
  assert.match(editPrompt({ kind: 'hair', hair: 'bob', hairColour: 'dark brown' }), /short bob.*All of it is dark brown/s);
  assert.match(dressPrompt({ products: 1, hasRoom: false, hair: 'bob', hairColour: 'black' }), /short bob.*All of it is black/s);
  assert.match(editPrompt({ kind: 'hair', hair: 'bob' }), /colour stays the same/);
  assert.doesNotMatch(editPrompt({ kind: 'hair', hair: 'custom', note: 'ย้อมบลอนด์', hairColour: 'black' }), /black/);
});

test('removing names the paint, the things, or both', () => {
  assert.match(editPrompt({ kind: 'remove', painted: true }), /pink paint in Picture 1 covers something/);
  assert.match(editPrompt({ kind: 'remove', things: ['bag'], note: 'ป้ายราคา' }), /Remove this.*the bag; ป้ายราคา/);
  assert.match(editPrompt({ kind: 'remove', things: ['under'], painted: true }), /pink paint.*old trousers/s);
});

test('a pose can be described in one\'s own words', () => {
  const words = 'ยืนเอียงตัว มือจับชายกระโปรง';
  const dress = dressPrompt({ products: 1, hasRoom: false, part: 'dress', pose: 'custom', poseNote: words });
  assert.ok(dress.includes(`new pose: ${words}.`));
  assert.doesNotMatch(dress, /exactly the same pose/);
  assert.ok(editPrompt({ kind: 'pose', pose: 'custom', note: words }).includes(`new pose: ${words}.`));
  for (const text of [dress, editPrompt({ kind: 'pose', pose: 'custom', note: words })]) assert.match(text, /completely hidden behind it/);
  assert.match(editPrompt({ kind: 'pose', pose: 'sit' }), /new pose: the model sits/);
  assert.ok(wantsMore({ pose: 'custom', hair: 'keep' }));
});

test('typed wishes stay decent, and clothes that are worn are not "removed"', () => {
  for (const text of ['ใส่ชายเสื้อในกางเกง', 'กางเกงในรูปที่ 2', 'ไม่ต้องใส่อะไรเพิ่ม', 'ผมยาว สีน้ำตาลทอง', 'ยกกระเป๋าขึ้นมาโชว์ช้า ๆ']) assert.ok(isDecent(text), text);
  for (const text of ['ชุดชั้นใน', 'ใส่แค่กางเกงใน', 'เปลือย', 'ให้ดูเป็นเด็ก', 'Naked', 'see through']) assert.ok(!isDecent(text), text);
  for (const text of ['ชุด', 'กางเกง', 'ถอดเสื้อออก', 'the dress']) assert.ok(isWorn(text), text);
  for (const text of ['กางเกงยีนส์ใต้ชุด', 'ป้ายราคา', 'เสื้อคลุมบนเก้าอี้', 'เสื้อผ้าที่แขวนข้างหลัง']) assert.ok(!isWorn(text), text);
});

test('every movement also works without AI', () => {
  assert.ok(MOVES.length >= 20);
  for (const { id, device } of MOVES) {
    assert.ok(device in DEVICE_MOVES, id);
    assert.match(motionPrompt({ move: id }), /mirror selfie/);
  }
  assert.match(motionPrompt({ move: 'custom', note: 'wave' }), /wave/);
  assert.equal(new Set(STRENGTHS.map(({ id }) => motionPrompt({ strength: id }))).size, 3);
});

test('every AI service is an address the page is allowed to reach', () => {
  for (const { id, host } of Object.values(SPACES).flat()) {
    assert.equal(host, `https://${id.toLowerCase().replace(/[/.]/g, '-')}.hf.space`);
  }
});

test('a Space that has just failed is tried last', async (t) => {
  const [first, second] = SPACES.dress;
  const asked = [];
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { origin } = new URL(url);
    if (asked.at(-1) !== origin) asked.push(origin);
    if (origin === first.host) return new Response('', { status: 503 });
    return new Response('', { status: 401 }); // stops everything: another Space would say the same
  });
  const job = { pictures: [], values: {}, needsMany: true };
  await assert.rejects(runOnFreeSpace('dress', job, { token: 'x' }), { code: 'signed-out' });
  assert.deepEqual(asked, [first.host, second.host]);
  asked.length = 0;
  await assert.rejects(runOnFreeSpace('dress', job, { token: 'x' }), { code: 'signed-out' });
  assert.deepEqual(asked, [second.host]);
});
