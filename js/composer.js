// The top half of the page: three photos, how the model poses and moves, and the button.

import { readAccount } from './ai/account.js';
import { PART_CHOICES, findMove } from './ai/prompts.js';
import {
  ENGINES, ENGINE_HINT, LENGTHS, group, hairChoice, moveChoice, poseChoice, problemWith,
} from './choices.js';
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
  part: null, // what the product is; asked again for every product
  stance: 'keep',
  stanceNote: '',
  move: 'hem',
  note: '',
  strength: 'normal',
  hair: 'keep',
  hairNote: '',
  dressNote: '',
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
  if (slot === 'product') showPart();
  if (slot === 'pose') {
    $('#consent').hidden = !url || draft.consent;
    $('#consent input').checked = draft.consent;
    showChoices(url);
  }
}

/** What the product is decides which of the old clothes have to go. */
function showPart() {
  const holder = $('#part');
  holder.hidden = !draft.products.length;
  holder.replaceChildren(group('สินค้าคืออะไร', PART_CHOICES, draft.part, (id) => {
    draft.part = id;
    settle(holder);
    keep();
  }, 'AI จะได้ถอดของเดิมออกให้ถูกชิ้น กางเกงเดิมจะได้ไม่ติดมาใต้ชุด'));
}

/** Pose, movement and hair. The photo of the model stands on the cards that leave things as they are. */
function showChoices(photo = null) {
  const holder = $('#choices');
  const changed = () => {
    holder.querySelectorAll('[data-missing]').forEach((group) => group.removeAttribute('data-missing'));
    showQuota();
    keep();
  };
  holder.replaceChildren(poseChoice(draft, changed, { photo }), moveChoice(draft, changed), hairChoice(draft, changed, { photo }));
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
    if (slot === 'product') Object.assign(draft, { products: ids, part: null });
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
  Object.assign(draft, { pose: stillId, room: null, products: [], part: null, consent: true, stance: 'keep', hair: 'keep' });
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
  if (!draft.part) return point($('#part'), 'เลือกก่อนว่าสินค้าคืออะไร');
  if (!draft.consent) return point($('#consent'), 'ติ๊กยืนยันเรื่องรูปนางแบบก่อน');
  const problem = problemWith(draft);
  if (problem) {
    $('#more').open ||= problem.at === 'dress';
    return point($(problem.at === 'dress' ? '#dress-note' : `[data-choice="${problem.at}"] .field`), problem.text);
  }
  if (!await readAccount() && !await read('settings', 'guest')) {
    openSignIn({ then: { create: true }, onToken: create, onGuest: async () => { await write('settings', 'guest', true); create(); } });
    return undefined;
  }
  const { room, pose, products, consent, ...wish } = draft;
  const id = await addClip({
    inputs: { room, pose, products },
    options: {
      ...wish,
      note: wish.move === 'custom' ? wish.note.trim() : '',
      stanceNote: wish.stance === 'custom' ? wish.stanceNote.trim() : '',
      hairNote: wish.hair === 'custom' ? wish.hairNote.trim() : '',
      dressNote: wish.dressNote.trim(),
    },
  });
  navigator.storage?.persist?.().catch(() => {});
  Object.assign(draft, { products: [], part: null });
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
  const wish = { move: draft.move, note: draft.note, strength: draft.strength, engine: draft.engine };
  let sure = false;
  openSheet('ทำคลิปจากภาพนี้', ({ close }) => {
    const reminder = h('p', { class: 'foot-note', role: 'alert' });
    const consent = h('label', { class: 'consent' },
      h('input', { type: 'checkbox', onchange: (event) => { sure = event.target.checked; consent.removeAttribute('data-missing'); reminder.textContent = ''; } }),
      h('span', {}, 'ฉันมีสิทธิ์ใช้รูปนี้ และคนในรูปอายุ\u00a018\u00a0ปีขึ้นไป'));
    return [
      h('h2', {}, 'ทำคลิปจากภาพนี้'),
      h('div', { class: 'stage' }, h('img', { src: url, alt: 'ภาพที่เลือก' })),
      moveChoice(wish, () => { reminder.textContent = ''; }),
      group('วิธีทำให้ขยับ', ENGINES, wish.engine, (id) => { wish.engine = id; }, ENGINE_HINT),
      consent,
      h('div', { class: 'sheet-foot' }, reminder, h('button', {
        class: 'button primary',
        type: 'button',
        onclick: async () => {
          const problem = problemWith(wish);
          if (problem) { reminder.textContent = problem.text; return; }
          if (!sure) {
            consent.setAttribute('data-missing', '');
            consent.scrollIntoView({ block: 'center' });
            reminder.textContent = 'ติ๊กยืนยันเรื่องรูปก่อน';
            return;
          }
          const id = await addClip({ files: { still }, options: { ...wish, note: wish.move === 'custom' ? wish.note.trim() : '' } });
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
  if (!PART_CHOICES.some(({ id }) => id === draft.part)) draft.part = null; // drafts from before it was asked
  if (draft.move !== 'custom') draft.move = findMove(draft.move).id;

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

  const set = (key) => (value) => { draft[key] = value; keep(); };
  $('.more-body').append(
    group('วิธีทำให้ขยับ', ENGINES, draft.engine, set('engine'), ENGINE_HINT),
    group('ความยาวคลิป', LENGTHS, draft.rounds, set('rounds')),
    h('label', { class: 'field', id: 'dress-note' },
      h('span', {}, 'บอก AI เรื่องชุดเพิ่ม'),
      h('textarea', { rows: 2, maxLength: 200, placeholder: 'เช่น ใส่ชายเสื้อไว้ในกางเกง ใส่คู่กับยีนส์ขาสั้น', value: draft.dressNote, oninput: (event) => { set('dressNote')(event.target.value); settle($('#dress-note')); } })),
    h('label', { class: 'switch' },
      h('span', {}, 'ขอดูภาพก่อนทำวิดีโอ'),
      h('input', { type: 'checkbox', role: 'switch', checked: draft.preview, onchange: (event) => set('preview')(event.target.checked) })),
  );

  $('#create').addEventListener('click', create);
  $('#use-own').addEventListener('click', useOwn);
  await Promise.all(Object.keys(NAMES).map(showTile));
  await showQuota();
}
