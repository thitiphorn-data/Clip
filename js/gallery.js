// "My clips": a grid like a TikTok profile, with running clips in it.

import { openClip } from './clip-sheet.js';
import { getClip, listClips, watchClips } from './jobs.js';
import { statusText } from './status.js';
import { fileUrl } from './store.js';
import { h, icon } from './ui.js';

const TIPS = [
  'รูปท่านางแบบ: ถ่ายผ่านกระจก มือถือบังหน้า เห็นตั้งแต่หัวถึงต้นขา',
  'รูปสินค้า: เห็นทั้งตัว ไม่ยับ พื้นหลังเรียบ',
  'พื้นหลัง: ผนังโล่ง แสงนุ่ม ถ้าไม่แนบจะใช้ฉากในรูปนางแบบ',
];

const tiles = new Map();

async function draw(id) {
  const clip = getClip(id);
  const tile = tiles.get(id);
  if (!clip || !tile) return;
  const { files, inputs, state } = clip;
  const picture = files.poster ?? files.still ?? inputs.pose;
  const url = picture ? await fileUrl(picture) : null;
  const text = statusText(clip);
  tile.dataset.state = state;
  tile.setAttribute('aria-label', state === 'done' ? `เปิดคลิป ${text}` : `คลิปที่ยังไม่เสร็จ ${text}`);
  tile.replaceChildren(...[
    url && h('img', { src: url, alt: '', loading: 'lazy' }),
    state === 'working' && h('span', { class: 'ring' }),
    h('span', { class: 'foot' },
      icon({ done: 'play', stopped: 'alert', waiting: 'clock', working: 'clock', review: 'photo' }[state]),
      h('span', { class: 'foot-text' }, text)),
  ].filter(Boolean));
}

function layout() {
  const holder = document.querySelector('.clips');
  const clips = listClips();
  for (const [id, tile] of tiles) if (!getClip(id)) { tile.remove(); tiles.delete(id); }
  clips.forEach((clip, i) => {
    let tile = tiles.get(clip.id);
    if (!tile) {
      tile = h('button', { class: 'clip', type: 'button', onclick: () => openClip(clip.id) });
      tiles.set(clip.id, tile);
      draw(clip.id);
    }
    if (holder.children[i] !== tile) holder.insertBefore(tile, holder.children[i] ?? null);
  });
  const empty = document.querySelector('.empty');
  if (clips.length) empty?.remove();
  else if (!empty) {
    holder.after(h('div', { class: 'empty' },
      h('h3', {}, 'คลิปแรกจะอยู่ตรงนี้'),
      h('p', { class: 'soft' }, 'รูปที่ทำให้คลิปออกมาสวย'),
      h('ul', {}, TIPS.map((tip) => h('li', {}, icon('check'), h('span', {}, tip))))));
  }
}

export function startGallery() {
  layout();
  watchClips(({ id, kind }) => {
    if (kind === 'progress') {
      const text = tiles.get(id)?.querySelector('.foot-text');
      if (text) text.textContent = statusText(getClip(id));
      return;
    }
    layout();
    draw(id);
  });
}
