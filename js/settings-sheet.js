// Settings: the account behind the free AI, and what is stored on this device.

import { readAccount, signOut } from './ai/account.js';
import { SPACES } from './ai/spaces.js';
import { deleteClip, listClips } from './jobs.js';
import { openSignIn, outside } from './sign-in-sheet.js';
import { eraseAll } from './store.js';
import { confirmSheet, h, icon, openSheet, toast } from './ui.js';

export async function openSettings(onChange) {
  const [account, usage] = await Promise.all([
    readAccount(),
    navigator.storage?.estimate?.().catch(() => null),
  ]);
  const megabytes = usage?.usage ? Math.round(usage.usage / 1e6) : null;
  openSheet('ตั้งค่า', ({ close }) => [
    h('h2', {}, 'ตั้งค่า'),
    h('section', { class: 'section' },
      h('h3', {}, 'บัญชีสำหรับ AI ฟรี'),
      h('p', { class: 'soft' }, account
        ? `เข้าสู่ระบบอยู่${account.name ? ` ในชื่อ ${account.name}` : ''} โควตาคืนทุก 24 ชั่วโมง`
        : 'ยังไม่ได้เข้าสู่ระบบ ตอนนี้ใช้โควตากองกลางร่วมกับคนอื่น'),
      h('div', { class: 'stack' }, account
        ? h('button', {
          class: 'button',
          type: 'button',
          onclick: async () => { await signOut(); toast('ออกจากระบบแล้ว'); close(); onChange?.(); },
        }, 'ออกจากระบบ')
        : h('button', { class: 'button', type: 'button', onclick: () => { close(); openSignIn({ onToken: onChange }); } }, icon('key'), 'เข้าสู่ระบบฟรี'))),
    h('section', { class: 'section' },
      h('h3', {}, 'ข้อมูลในเครื่องนี้'),
      h('p', { class: 'soft' }, `${listClips().length} คลิป${megabytes ? ` ใช้พื้นที่ราว ${megabytes} MB` : ''}`),
      h('div', { class: 'stack' }, h('button', {
        class: 'button quiet',
        type: 'button',
        onclick: async () => {
          const sure = await confirmSheet({
            title: 'ลบทุกอย่างไหม',
            text: 'รูป คลิป และการเข้าสู่ระบบในหน้านี้จะหายทั้งหมด เอากลับมาไม่ได้',
            action: 'ลบทั้งหมด',
          });
          if (!sure) return;
          await signOut();
          await Promise.all(listClips().map(({ id }) => deleteClip(id)));
          await Promise.all(['files', 'settings', 'clips'].map(eraseAll));
          location.reload();
        },
      }, icon('trash'), 'ลบข้อมูลทั้งหมด'))),
    h('section', { class: 'section' },
      h('h3', {}, 'เบื้องหลัง'),
      h('p', { class: 'soft' }, 'ใส่สินค้าให้นางแบบด้วย ', outside(`https://huggingface.co/spaces/${SPACES.dress[0].id}`, 'Qwen Image Edit'), ' ทำให้ขยับด้วย ', outside(`https://huggingface.co/spaces/${SPACES.move[0].id}`, 'Wan 2.2'), ' ทั้งคู่เป็น AI เปิดให้ใช้ฟรีบน Hugging Face ส่วนการทำลูปและบันทึกวิดีโอทำในเครื่องนี้')),
  ]);
}
