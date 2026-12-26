// The top half of the page: three photos, a movement and the button.

import { readAccount } from './ai/account.js';
import { PARTS } from './ai/prompts.js';
import { ENGINES, ENGINE_HINT, LENGTHS, MOVE_CHOICES, chips, group } from './choices.js';
import { explain } from './errors.js';
import { addClip } from './jobs.js';
import { isVideo, preparePhoto } from './photos.js';
import { openSignIn } from './sign-in-sheet.js';
import { fileUrl, read, saveFile, write } from './store.js';
import { h, icon, openSheet, pickFiles, toast, when } from './ui.js';

const draft = {
  room: null,
  products: [],
  pose: null,
  consent: false,
  move: 'hem',
  note: '',
  dressNote: '',
  part: 'auto',
  engine: 'ai',
  rounds: 1,
  preview: false,
};

let openClip = () => {};

const NAMES = { room: 'พื้นหลัง', product: 'สินค้า', pose: 'ท่านางแบบ' };
const $ = (selector) => document.querySelector(selector);
const tileOf = (slot) => $(`.tile[data-slot="${slot}"]`);
const filesOf = (slot) => (slot === 'product' ? draft.products : [draft[slot]].filter(Boolean));

export const draftFiles = () => [draft.room, draft.pose, ...draft.products];

const keep = () => write('settings', 'draft', { ...draft }).catch(() => {});

async function showTile(slot) {
  const tile = tileOf(slot);
  const files = filesOf(slot);
  const image = tile.querySelector('img');
  const url = files.length ? await fileUrl(files[0]) : null;
  tile.toggleAttribute('data-filled', Boolean(url));
  settle(tile);
  image.hidden = !url;
  if (url) image.src = url;
  image.alt = url ? `รูป${NAMES[slot]}ที่แนบไว้` : '';
  tile.querySelector('.clear').hidden = !url;
  const badge = tile.querySelector('.badge');
  badge.hidden = files.length < 2;
  badge.textContent = `${files.length} รูป`;
  if (slot === 'pose') {
    $('#consent').hidden = !url || draft.consent;
    $('#consent input').checked = draft.consent;
  }
}

async function attach(slot, picked) {
  if (!picked.length) return;
  const files = picked.slice(0, slot === 'product' ? 3 : 1);
  if (picked.length > files.length) toast('ใช้ 3 รูปแรกที่เลือก');
  const tile = tileOf(slot);
  tile.setAttribute('aria-busy', 'true');
  try {
    const ids = [];
    for (const file of files) ids.push(await saveFile(await preparePhoto(file, slot === 'product' ? 1280 : 1600)));
    if (slot === 'product') draft.products = ids;
    else draft[slot] = ids[0];
    if (slot === 'pose') draft.consent = false; // a new person needs a new yes
    await keep();
  } catch (error) {
    const { title, hint } = explain(error);
    toast(`${title} ${hint}`);
  }
  tile.removeAttribute('aria-busy');
  await showTile(slot);
}

/** Lets a finished picture stand in for model and room, so only the product changes next time. */
export async function reuseModel(stillId) {
  draft.pose = stillId;
  draft.room = null;
  draft.products = [];
  draft.consent = true;
  await keep();
  await Promise.all(Object.keys(NAMES).map(showTile));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast('นางแบบกับฉากพร้อมแล้ว แนบสินค้าต่อเลย');
}

/** Says what is still missing, right above the button that was pressed. */
function point(target, text) {
  target.setAttribute('data-missing', '');
  target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  (target.querySelector('input, textarea') ?? target).focus({ preventScroll: true });
  $('#bar-note').textContent = text;
  $('#bar-note').dataset.wants = '';
}

function settle(target) {
  target.removeAttribute('data-missing');
  showQuota();
}

/** Makes a clip from the draft. Also called when the person returns from signing in. */
export async function create() {
  if (!draft.products.length) return point(tileOf('product'), 'แนบรูปสินค้าก่อน');
  if (!draft.pose) return point(tileOf('pose'), 'แนบรูปท่านางแบบก่อน');
  if (!draft.consent) return point($('#consent'), 'ติ๊กยืนยันเรื่องรูปนางแบบก่อน');
  if (draft.move === 'custom' && !draft.note.trim()) return point($('#custom-move'), 'พิมพ์ท่าที่อยากได้ก่อน');
  if (!await readAccount() && !await read('settings', 'guest')) {
    openSignIn({ then: { create: true }, onToken: create, onGuest: async () => { await write('settings', 'guest', true); create(); } });
    return undefined;
  }
  const { room, pose, products, move, note, dressNote, part, engine, rounds, preview } = draft;
  const id = await addClip({
    inputs: { room, pose, products },
    options: { move, note: move === 'custom' ? note.trim() : '', dressNote: dressNote.trim(), part, engine, rounds, preview },
  });
  navigator.storage?.persist?.().catch(() => {});
  draft.products = [];
  await keep();
  await showTile('product');
  openClip(id);
  return id;
}

/** For pictures and videos made elsewhere: skip the AI dressing step. */
async function useOwn() {
  const [file] = await pickFiles({ accept: 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm' });
  if (!file) return;
  if (isVideo(file)) {
    openClip(await addClip({ files: { video: await saveFile(file) }, options: { rounds: 1 } }));
    return;
  }
  let still;
  try {
    still = await saveFile(await preparePhoto(file, 2048));
  } catch (error) {
    toast(explain(error).title);
    return;
  }
  const url = await fileUrl(still);
  const wish = { move: draft.move === 'custom' ? 'hem' : draft.move, engine: draft.engine, sure: false };
  openSheet('ทำคลิปจากภาพนี้', ({ close }) => {
    const reminder = h('p', { class: 'hint', role: 'alert' });
    const consent = h('label', { class: 'consent' },
      h('input', { type: 'checkbox', onchange: (event) => { wish.sure = event.target.checked; consent.removeAttribute('data-missing'); reminder.textContent = ''; } }),
      h('span', {}, 'ฉันมีสิทธิ์ใช้รูปนี้ และคนในรูปอายุ\u00a018\u00a0ปีขึ้นไป'));
    return [
      h('h2', {}, 'ทำคลิปจากภาพนี้'),
      h('div', { class: 'stage' }, h('img', { src: url, alt: 'ภาพที่เลือก' })),
      group('ให้นางแบบทำอะไร', MOVE_CHOICES.slice(0, -1), wish.move, (id) => { wish.move = id; }),
      group('วิธีทำให้ขยับ', ENGINES, wish.engine, (id) => { wish.engine = id; }, ENGINE_HINT),
      consent,
      reminder,
      h('div', { class: 'stack' }, h('button', {
        class: 'button primary',
        type: 'button',
        onclick: async () => {
          if (!wish.sure) { consent.setAttribute('data-missing', ''); reminder.textContent = 'ติ๊กยืนยันเรื่องรูปก่อน'; return; }
          const id = await addClip({ files: { still }, options: { move: wish.move, engine: wish.engine } });
          close();
          openClip(id);
        },
      }, 'สร้างคลิป')),
    ];
  });
}

export async function showQuota() {
  const quota = await read('settings', 'quota');
  const note = $('#bar-note');
  delete note.dataset.wants;
  note.textContent = quota?.until > Date.now() ? `โควตา AI ฟรีจะคืน${when(quota.until)}` : '';
}

export async function startComposer({ onCreated }) {
  openClip = onCreated;
  Object.assign(draft, await read('settings', 'draft'));

  document.querySelectorAll('.tile').forEach((tile) => {
    const { slot } = tile.dataset;
    const input = tile.querySelector('input');
    input.addEventListener('change', async () => {
      await attach(slot, [...input.files]);
      input.value = ''; // choosing the same photo again should count
    });
    const clear = tile.querySelector('.clear');
    clear.append(icon('close'));
    clear.addEventListener('click', async () => {
      if (slot === 'product') draft.products = [];
      else draft[slot] = null;
      await keep();
      await showTile(slot);
      input.focus();
    });
  });

  $('#consent input').addEventListener('change', (event) => {
    draft.consent = event.target.checked;
    settle($('#consent'));
    keep();
  });

  const custom = $('#custom-move');
  const showCustom = () => { custom.hidden = draft.move !== 'custom'; };
  $('#moves .chips').replaceWith(chips(MOVE_CHOICES, draft.move, (id) => {
    draft.move = id;
    showCustom();
    if (id === 'custom') custom.querySelector('textarea').focus();
    keep();
  }));
  custom.querySelector('textarea').value = draft.note;
  custom.querySelector('textarea').addEventListener('input', (event) => {
    draft.note = event.target.value;
    settle(custom);
    keep();
  });
  showCustom();

  const set = (key) => (value) => { draft[key] = value; keep(); };
  $('.more-body').append(
    group('วิธีทำให้ขยับ', ENGINES, draft.engine, set('engine'), ENGINE_HINT),
    group('สินค้าเป็นอะไร', PARTS, draft.part, set('part')),
    group('ความยาวคลิป', LENGTHS, draft.rounds, set('rounds')),
    h('label', { class: 'field' },
      h('span', {}, 'บอก AI เรื่องชุดเพิ่ม'),
      h('textarea', { rows: 2, maxLength: 200, placeholder: 'เช่น ใส่ชายเสื้อไว้ในกางเกง ใส่คู่กับยีนส์ขาสั้น', value: draft.dressNote, oninput: (event) => set('dressNote')(event.target.value) })),
    h('label', { class: 'switch' },
      h('span', {}, 'ขอดูภาพก่อนทำวิดีโอ'),
      h('input', { type: 'checkbox', role: 'switch', checked: draft.preview, onchange: (event) => set('preview')(event.target.checked) })),
  );

  $('#create').addEventListener('click', create);
  $('#use-own').addEventListener('click', useOwn);
  await Promise.all(Object.keys(NAMES).map(showTile));
  await showQuota();
}
