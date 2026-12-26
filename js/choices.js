// Groups of rounded buttons where exactly one is chosen.

import { MOVES } from './ai/prompts.js';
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

export const MOVE_CHOICES = [...MOVES.map(({ id, label }) => ({ id, label })), { id: 'custom', label: 'พิมพ์เอง' }];

export const ENGINES = [
  { id: 'ai', label: 'AI ขยับให้' },
  { id: 'device', label: 'ขยับในเครื่อง' },
];
export const ENGINE_HINT = 'AI ขยับมือและตัวได้สมจริงกว่า แต่ใช้โควตาฟรีรายวัน ส่วนแบบในเครื่องทำได้ไม่จำกัด ขยับได้แค่โยกตัว หันตัว และเข้าใกล้กระจก';

export const LENGTHS = [
  { id: 1, label: '10 วินาที' },
  { id: 2, label: '20 วินาที (วน 2 รอบ)' },
];
