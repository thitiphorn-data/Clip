// Settings: more free AI quota, and what is stored on this device.

import { SPACES } from './ai/spaces.js';
import { deleteClip, listClips } from './jobs.js';
import { erase, eraseAll, read, write } from './store.js';
import { confirmSheet, h, icon, openSheet, toast } from './ui.js';

const outside = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label);

/** Free sign-up raises the daily quota. The token stays on this device. */
export function openToken(onDone) {
  openSheet('เพิ่มโควตา AI ฟรี', ({ close }) => {
    const input = h('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'hf_…' });
    const problem = h('p', { class: 'hint', role: 'alert' });
    const save = h('button', { class: 'button primary', type: 'button', onclick: check }, 'บันทึกโทเคน');
    async function check() {
      const token = input.value.trim();
      problem.textContent = '';
      if (!/^hf_\w{20,}$/.test(token)) {
        problem.textContent = 'โทเคนขึ้นต้นด้วย hf_ คัดลอกมาทั้งบรรทัดแล้ววางใหม่';
        return;
      }
      save.setAttribute('aria-busy', 'true');
      try {
        const response = await fetch('https://huggingface.co/api/whoami-v2', { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { name } = await response.json();
        await write('settings', 'token', token);
        await write('settings', 'account', name ?? '');
        await erase('settings', 'quota');
        toast('เพิ่มโควตาแล้ว');
        close();
        onDone?.();
      } catch (error) {
        problem.textContent = error.message.startsWith('HTTP')
          ? 'Hugging Face ไม่รับโทเคนนี้ สร้างใหม่แล้วลองอีกครั้ง'
          : 'ต่อ Hugging Face ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่';
      }
      save.removeAttribute('aria-busy');
    }
    return [
      h('h2', {}, 'เพิ่มโควตา AI ฟรี'),
      h('p', { class: 'soft' }, 'ไม่สมัครใช้ AI ได้ราว 2 นาทีต่อวัน สมัครบัญชีฟรีได้ราว 5 นาทีต่อวัน ไม่ต้องใส่บัตร'),
      h('ol', { class: 'howto' },
        h('li', {}, h('div', {}, 'สมัครที่ ', outside('https://huggingface.co/join', 'huggingface.co/join'), ' แล้วยืนยันอีเมล')),
        h('li', {}, h('div', {}, 'เปิด ', outside('https://huggingface.co/settings/tokens', 'หน้าโทเคน'), ' กด Create new token เลือกแบบ Read ตั้งชื่ออะไรก็ได้ แล้วคัดลอก')),
        h('li', {}, h('label', { class: 'field', style: null }, h('span', {}, 'วางโทเคนตรงนี้'), input))),
      problem,
      h('div', { class: 'stack' }, save),
      h('p', { class: 'hint' }, 'โทเคนเก็บในเครื่องนี้ และส่งให้ Hugging Face เท่านั้น ห้ามส่งให้คนอื่น ลบได้ทุกเมื่อ'),
    ];
  });
}

export async function openSettings(onChange) {
  const [token, account, usage] = await Promise.all([
    read('settings', 'token'),
    read('settings', 'account'),
    navigator.storage?.estimate?.().catch(() => null),
  ]);
  const megabytes = usage?.usage ? Math.round(usage.usage / 1e6) : null;
  openSheet('ตั้งค่า', ({ close }) => [
    h('h2', {}, 'ตั้งค่า'),
    h('section', { class: 'section' },
      h('h3', {}, 'โควตา AI ฟรี'),
      token
        ? h('p', { class: 'soft' }, `ใช้โควตาของบัญชี ${account || 'Hugging Face'} ราว 5 นาทีต่อวัน`)
        : h('p', { class: 'soft' }, 'ตอนนี้ใช้แบบไม่สมัคร ได้ราว 2 นาทีต่อวัน'),
      h('div', { class: 'stack' }, token
        ? h('button', {
          class: 'button',
          type: 'button',
          onclick: async () => { await erase('settings', 'token'); await erase('settings', 'account'); toast('เอาโทเคนออกแล้ว'); close(); },
        }, 'เอาโทเคนออก')
        : h('button', { class: 'button', type: 'button', onclick: () => { close(); openToken(onChange); } }, icon('key'), 'เพิ่มโควตาฟรี'))),
    h('section', { class: 'section' },
      h('h3', {}, 'ข้อมูลในเครื่องนี้'),
      h('p', { class: 'soft' }, `${listClips().length} คลิป${megabytes ? ` ใช้พื้นที่ราว ${megabytes} MB` : ''}`),
      h('div', { class: 'stack' }, h('button', {
        class: 'button quiet',
        type: 'button',
        onclick: async () => {
          const sure = await confirmSheet({
            title: 'ลบทุกอย่างไหม',
            text: 'รูป คลิป และโทเคนในหน้านี้จะหายทั้งหมด เอากลับมาไม่ได้',
            action: 'ลบทั้งหมด',
          });
          if (!sure) return;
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
