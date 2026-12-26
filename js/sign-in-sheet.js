// "Sign in, it's free": asked once, because the AI runs on each person's own daily quota.

import { readIdentity, signIn, useToken } from './ai/account.js';
import { explain } from './errors.js';
import { h, icon, openSheet, toast } from './ui.js';

const PROMISES = [
  'ฟรี ไม่ต้องใส่บัตร',
  'เว็บนี้เห็นแค่ชื่อบัญชี แตะต้องอย่างอื่นไม่ได้',
  'เสร็จแล้วกลับมาทำต่อให้เอง',
];

export const outside = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label);

const say = ({ title, hint }) => `${title} ${hint}`;

/**
 * @param {object} [options]
 * @param {object} [options.then] what to go on with once the person is back from the sign-in page
 * @param {() => void} [options.onToken] the same, for someone who pasted a token instead
 * @param {() => void} [options.onGuest] offers to go on without an account
 */
export async function openSignIn({ then, onToken, onGuest } = {}) {
  if (!await readIdentity()) {
    openToken(onToken, { onGuest });
    return;
  }
  openSheet('เข้าสู่ระบบ', ({ close }) => {
    const problem = h('p', { class: 'hint', role: 'alert' });
    const go = h('button', {
      class: 'button primary',
      type: 'button',
      onclick: async () => {
        go.setAttribute('aria-busy', 'true');
        try {
          await signIn(then);
        } catch (error) {
          problem.textContent = say(explain(error));
          go.removeAttribute('aria-busy');
        }
      },
    }, icon('key'), 'เข้าสู่ระบบ Hugging Face');
    // Going back from the sign-in page can show this very sheet again, as it was left.
    window.addEventListener('pageshow', () => go.removeAttribute('aria-busy'), { once: true });
    return [
      h('h2', {}, 'เข้าสู่ระบบฟรีก่อนทำคลิป'),
      h('p', { class: 'soft' }, 'AI ที่ใส่ชุดและทำให้นางแบบขยับเปิดให้ใช้ฟรีบน Hugging Face พอเข้าสู่ระบบ คุณจะมีโควตาของตัวเองทุกวัน'),
      h('ul', { class: 'ticks' }, PROMISES.map((text) => h('li', {}, icon('check'), h('span', {}, text)))),
      problem,
      h('div', { class: 'stack' }, go),
      h('p', { class: 'hint' }, 'ยังไม่มีบัญชี ให้กดปุ่มเดียวกันแล้วเลือก Sign Up ยืนยันอีเมลเสร็จแล้วกลับมากดปุ่มนี้อีกครั้ง'),
      guestWay(onGuest, close),
      h('button', { class: 'text-button', type: 'button', onclick: () => { close(); openToken(onToken, { onGuest }); } }, 'เข้าสู่ระบบไม่ได้? วางโทเคนแทน'),
    ];
  });
}

const guestWay = (onGuest, close) => onGuest && h('section', { class: 'section' },
  h('div', { class: 'stack' }, h('button', { class: 'button', type: 'button', onclick: () => { close(); onGuest(); } }, 'ลองแบบไม่เข้าสู่ระบบ')),
  h('p', { class: 'hint' }, 'ใช้โควตากองกลางร่วมกับคนอื่น มักหมดก่อนทำเสร็จ'));

/** The same thing by hand. */
export function openToken(onDone, { onGuest } = {}) {
  openSheet('วางโทเคน', ({ close }) => {
    const input = h('input', { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'hf_…' });
    const problem = h('p', { class: 'hint', role: 'alert' });
    const save = h('button', {
      class: 'button primary',
      type: 'button',
      onclick: async () => {
        const token = input.value.trim();
        problem.textContent = '';
        if (!/^hf_\w{20,}$/.test(token)) {
          problem.textContent = 'โทเคนขึ้นต้นด้วย hf_ คัดลอกมาทั้งบรรทัดแล้ววางใหม่';
          return;
        }
        save.setAttribute('aria-busy', 'true');
        try {
          await useToken(token);
          toast('เข้าสู่ระบบแล้ว');
          close();
          onDone?.();
        } catch (error) {
          problem.textContent = say(explain(error));
        }
        save.removeAttribute('aria-busy');
      },
    }, 'บันทึกโทเคน');
    return [
      h('h2', {}, 'ใช้โทเคน Hugging Face'),
      h('p', { class: 'soft' }, 'ได้โควตาฟรีของคุณเองเหมือนการเข้าสู่ระบบ ไม่ต้องใส่บัตร'),
      h('ol', { class: 'howto' },
        h('li', {}, h('div', {}, 'สมัครที่ ', outside('https://huggingface.co/join', 'huggingface.co/join'), ' แล้วยืนยันอีเมล')),
        h('li', {}, h('div', {}, 'เปิด ', outside('https://huggingface.co/settings/tokens', 'หน้าโทเคน'), ' กด Create new token เลือกแบบ Read ตั้งชื่ออะไรก็ได้ แล้วคัดลอก')),
        h('li', {}, h('label', { class: 'field' }, h('span', {}, 'วางโทเคนตรงนี้'), input))),
      problem,
      h('div', { class: 'stack' }, save),
      h('p', { class: 'hint' }, 'โทเคนเก็บในเครื่องนี้ และส่งให้ Hugging Face เท่านั้น ห้ามส่งให้คนอื่น'),
      guestWay(onGuest, close),
    ];
  });
}
