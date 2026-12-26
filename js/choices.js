// Ways to choose exactly one thing: rounded buttons, and cards with a drawing.

import { HAIRS, MOVES, POSES, STRENGTHS, isDecent } from './ai/prompts.js';
import { animate, figure } from './figures.js';
import { h, icon } from './ui.js';

let serial = 0;

export function chips(options, value, onChange) {
  const name = `choice-${serial++}`;
  return h('div', { class: 'chips' }, options.map((option) => h('label', { class: 'chip' },
    h('input', {
      class: 'visually-hidden',
      type: 'radio',
      name,
      value: option.id,
      checked: option.id === value,
      onchange: () => onChange(option.id),
    }),
    icon('check'),
    option.label)));
}

export function group(title, options, value, onChange, hint) {
  return h('fieldset', { class: 'group' },
    h('legend', {}, title),
    chips(options, value, onChange),
    hint ? h('p', { class: 'hint' }, hint) : null);
}

/**
 * Cards on a rail that slides sideways. The figure on the chosen card shows its movement.
 * @param {'pose' | 'move' | 'hair'} kind
 * @param {{rows?: number, photo?: string}} [look] 0 rows = as many as it takes, without sliding;
 *        `photo` goes on the card that changes nothing
 */
export function cards(kind, options, value, onChange, { rows = 1, photo = null } = {}) {
  const name = `choice-${serial++}`;
  let chosen;
  const rail = h('div', { class: 'strip', 'data-rows': String(rows) }, options.map((option) => {
    const art = figure(kind, option.id)
      ?? (option.id === 'keep' && photo ? h('img', { src: photo, alt: '' }) : icon(option.id === 'custom' ? 'pen' : 'photo'));
    const card = h('label', { class: 'card', 'data-id': option.id },
      h('input', {
        class: 'visually-hidden',
        type: 'radio',
        name,
        value: option.id,
        checked: option.id === value,
        onchange: () => {
          if (chosen) animate(chosen, false);
          chosen = card;
          animate(card, true);
          onChange(option.id);
        },
      }),
      icon('check'),
      h('span', { class: 'card-art' }, art),
      h('span', { class: 'name' }, option.label));
    if (option.id === value) chosen = card;
    return card;
  }));
  requestAnimationFrame(() => {
    if (!chosen?.isConnected) return;
    animate(chosen, true);
    if (chosen.offsetLeft + chosen.offsetWidth > rail.clientWidth) rail.scrollLeft = chosen.offsetLeft - 16;
  });
  return rail;
}

const CUSTOM = { id: 'custom', label: 'พิมพ์เอง' };
const listed = (options) => options.map(({ id, label }) => ({ id, label }));

export const MOVE_CHOICES = [...listed(MOVES), CUSTOM];
export const POSE_CHOICES = [...listed(POSES), CUSTOM];
export const HAIR_CHOICES = [...listed(HAIRS), CUSTOM];

/** A text box that belongs to the card "write it yourself". */
export const ownWords = (label, placeholder, value, onInput) => h('label', { class: 'field' },
  h('span', {}, label),
  h('textarea', { rows: 2, maxLength: 200, placeholder, value, oninput: (event) => onInput(event.target.value) }));

/**
 * The movement cards, the box for one's own words, and how much of it. `wish` is changed directly.
 * With `only`, the sheet already says what this is about.
 */
export function moveChoice(wish, onChange = () => {}, { only = false } = {}) {
  const words = ownWords('บอกการขยับที่อยากได้', 'เช่น ยกกระเป๋าขึ้นมาโชว์ช้า ๆ', wish.note, (value) => { wish.note = value; onChange(); });
  words.hidden = wish.move !== 'custom';
  return h('fieldset', { class: 'group', 'data-choice': 'move' },
    h('legend', { class: only ? 'visually-hidden' : '' }, 'การขยับ'),
    cards('move', MOVE_CHOICES, wish.move, (id) => {
      wish.move = id;
      words.hidden = id !== 'custom';
      if (id === 'custom') words.querySelector('textarea').focus();
      onChange();
    }, { rows: 2 }),
    words,
    h('fieldset', { class: 'inline' },
      h('legend', {}, 'ขยับแค่ไหน'),
      chips(listed(STRENGTHS), wish.strength, (id) => { wish.strength = id; onChange(); })));
}

/**
 * With `only`, this choice has a page of its own: all cards are in view, and the one that changes
 * nothing is left out.
 */
export function poseChoice(wish, onChange = () => {}, { photo, only = false } = {}) {
  const words = ownWords('บอกท่าที่อยากได้', 'เช่น ยืนเอียงตัว มือข้างหนึ่งจับชายกระโปรง', wish.stanceNote, (value) => { wish.stanceNote = value; onChange(); });
  words.hidden = wish.stance !== 'custom';
  return h('fieldset', { class: 'group', 'data-choice': 'pose' },
    h('legend', { class: only ? 'visually-hidden' : '' }, 'ท่าโพส'),
    cards('pose', only ? POSE_CHOICES.slice(1) : POSE_CHOICES, wish.stance, (id) => {
      wish.stance = id;
      words.hidden = id !== 'custom';
      if (id === 'custom') words.querySelector('textarea').focus();
      onChange();
    }, { photo, rows: only ? 0 : 1 }),
    words);
}

export function hairChoice(wish, onChange = () => {}, { photo, only = false } = {}) {
  const words = ownWords('บอกทรงผมที่อยากได้', 'เช่น ผมยาวลอนอ่อน สีน้ำตาลทอง', wish.hairNote, (value) => { wish.hairNote = value; onChange(); });
  words.hidden = wish.hair !== 'custom';
  return h('fieldset', { class: 'group', 'data-choice': 'hair' },
    h('legend', { class: only ? 'visually-hidden' : '' }, 'ทรงผม'),
    cards('hair', only ? HAIR_CHOICES.slice(1) : HAIR_CHOICES, wish.hair, (id) => {
      wish.hair = id;
      words.hidden = id !== 'custom';
      if (id === 'custom') words.querySelector('textarea').focus();
      onChange();
    }, { photo, rows: only ? 0 : 1 }),
    words);
}

/** Buttons of which any number can be on. `chosen` is a Set that is changed directly. */
export function toggles(title, options, chosen, onChange = () => {}) {
  return h('fieldset', { class: 'group' },
    h('legend', {}, title),
    h('div', { class: 'chips' }, options.map(({ id, label }) => h('label', { class: 'chip' },
      h('input', {
        class: 'visually-hidden',
        type: 'checkbox',
        value: id,
        checked: chosen.has(id),
        onchange: (event) => { chosen[event.target.checked ? 'add' : 'delete'](id); onChange(); },
      }),
      icon('check'),
      label))));
}

/** What is wrong with the typed or chosen wishes, or nothing. */
export function problemWith({ stance, stanceNote = '', move, note = '', hair, hairNote = '', dressNote = '' }) {
  const typed = [
    { at: 'pose', on: stance === 'custom', words: stanceNote, missing: 'พิมพ์ท่าที่อยากได้ก่อน' },
    { at: 'move', on: move === 'custom', words: note, missing: 'พิมพ์การขยับที่อยากได้ก่อน' },
    { at: 'hair', on: hair === 'custom', words: hairNote, missing: 'พิมพ์ทรงผมที่อยากได้ก่อน' },
    { at: 'dress', on: Boolean(dressNote.trim()), words: dressNote },
  ].filter(({ on }) => on);
  for (const { at, words, missing } of typed) if (!words.trim()) return { at, text: missing };
  for (const { at, words } of typed) if (!isDecent(words)) return { at, text: NOT_DECENT };
  return null;
}

export const ENGINES = [
  { id: 'ai', label: 'AI ขยับให้' },
  { id: 'device', label: 'ขยับในเครื่อง' },
];
export const ENGINE_HINT = 'AI ทำได้ทุกท่าและสมจริงกว่า แต่ใช้โควตาฟรีรายวัน ส่วนแบบในเครื่องทำได้ไม่จำกัด แต่ขยับได้แค่ทั้งตัว ไม่ขยับมือ';

export const LENGTHS = [
  { id: 1, label: '10 วินาที' },
  { id: 2, label: '20 วินาที (วน 2 รอบ)' },
];

export const NOT_DECENT = 'เว็บนี้ทำเฉพาะคลิปแฟชั่นที่ใส่เสื้อผ้าครบ แก้ข้อความก่อน';
