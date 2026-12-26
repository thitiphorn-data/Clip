// Changing one thing in the picture of a clip: taking something away, another hairstyle, another
// pose. Each sheet collects the wish and hands it over; making the picture is up to jobs.js.

import { REMOVALS, isDecent, isWorn } from './ai/prompts.js';
import { NOT_DECENT, chips, hairChoice, ownWords, poseChoice, problemWith, toggles } from './choices.js';
import { explain } from './errors.js';
import { BRUSHES, createMarker } from './marker.js';
import { loadFile, saveFile } from './store.js';
import { h, icon, openSheet, toast } from './ui.js';

export const EDITS = {
  remove: { label: 'ลบสิ่งที่ไม่อยากได้', icon: 'eraser' },
  hair: { label: 'เปลี่ยนทรงผม', icon: 'hair' },
  pose: { label: 'เปลี่ยนท่าโพส', icon: 'pose' },
};

const COST = 'ใช้โควตา AI ฟรีราว 15 วินาที แล้วให้ดูภาพก่อนทำวิดีโอ';

/** The button at the end of a sheet stays in view, with what is still missing right above it. */
function foot(label, act) {
  const says = h('p', { class: 'foot-note', role: 'alert' });
  const go = h('button', { class: 'button primary', type: 'button' }, label);
  go.addEventListener('click', async () => {
    go.setAttribute('aria-busy', 'true');
    try {
      says.textContent = await act() ?? '';
    } catch (error) {
      says.textContent = explain(error).title;
    }
    go.removeAttribute('aria-busy');
  });
  return { bar: h('div', { class: 'sheet-foot' }, says, go), clear: () => { says.textContent = ''; } };
}

/**
 * @param {'remove' | 'hair' | 'pose'} kind
 * @param {string} still stored picture to change
 * @param {(edit: object) => Promise<void>} onWish
 */
export async function openEdit(kind, still, onWish) {
  await { remove: openRemove, hair: openHair, pose: openPose }[kind](still, onWish);
}

async function openRemove(still, onWish) {
  let marker;
  const things = new Set();
  const wish = { note: '' };
  let bottom;
  const undo = h('button', { class: 'round-button', type: 'button', disabled: true, 'aria-label': 'ลบรอยระบายล่าสุด', onclick: () => marker.undo() }, icon('undo'));
  const changed = () => {
    undo.disabled = marker.empty;
    bottom?.clear();
  };
  try {
    marker = await createMarker(await loadFile(still), { onChange: changed });
  } catch (error) {
    toast(explain(error).title);
    return;
  }
  openSheet(EDITS.remove.label, ({ close }) => {
    bottom = foot('ลบออก', async () => {
      const note = wish.note.trim();
      if (marker.empty && !things.size && !note) return 'ระบายทับของที่จะลบ หรือเลือกจากรายการก่อน';
      if (!isDecent(note)) return NOT_DECENT;
      if (isWorn(note)) return 'ลบชุดที่ใส่อยู่ไม่ได้ ถ้าอยากเปลี่ยนชุด ให้แนบรูปสินค้าใหม่ที่หน้าแรก';
      const marked = marker.empty ? null : await saveFile(await marker.marked());
      await onWish({ kind: 'remove', things: [...things], note, marked });
      close();
      return '';
    });
    return [
      h('h2', {}, EDITS.remove.label),
      h('p', { class: 'soft' }, 'ใช้นิ้วระบายทับของที่จะลบ ไม่ต้องเป๊ะ เว็บเก็บขอบให้เอง'),
      h('div', { class: 'easel' }, marker.view),
      h('div', { class: 'tools', role: 'group', 'aria-label': 'ขนาดหัวแปรง' }, icon('brush'), chips(BRUSHES, BRUSHES[1].id, (size) => { marker.size = size; }), undo),
      toggles('หรือเลือกจากรายการ', REMOVALS, things, () => bottom.clear()),
      ownWords('หรือพิมพ์บอกเอง', 'เช่น ป้ายราคา ถุงบนพื้น', wish.note, (value) => { wish.note = value; bottom.clear(); }),
      h('p', { class: 'hint' }, COST),
      bottom.bar,
    ];
  }, { onClose: () => marker.close() });
}

function openChoice({ label }, choice, collect, onWish) {
  openSheet(label, ({ close }) => {
    const bottom = foot(label, async () => {
      const { problem, edit } = collect();
      if (problem) return problem;
      await onWish(edit);
      close();
      return '';
    });
    return [h('h2', {}, label), choice(() => bottom.clear()), h('p', { class: 'hint' }, COST), bottom.bar];
  });
}

function openHair(still, onWish) {
  const wish = { hair: null, hairNote: '' };
  openChoice(EDITS.hair, (onChange) => hairChoice(wish, onChange, { only: true }), () => (wish.hair
    ? { problem: problemWith(wish)?.text, edit: { kind: 'hair', hair: wish.hair, note: wish.hair === 'custom' ? wish.hairNote.trim() : '' } }
    : { problem: 'เลือกทรงผมก่อน' }), onWish);
}

function openPose(still, onWish) {
  const wish = { stance: null, stanceNote: '' };
  openChoice(EDITS.pose, (onChange) => poseChoice(wish, onChange, { only: true }), () => (wish.stance
    ? { problem: problemWith(wish)?.text, edit: { kind: 'pose', stance: wish.stance, note: wish.stance === 'custom' ? wish.stanceNote.trim() : '' } }
    : { problem: 'เลือกท่าก่อน' }), onWish);
}
