import { finishSignIn, readIdentity } from './ai/account.js';
import { openClip, resumeClip } from './clip-sheet.js';
import { create, draftFiles, showQuota, startComposer } from './composer.js';
import { explain } from './errors.js';
import { startGallery } from './gallery.js';
import { loadClips, watchClips } from './jobs.js';
import { openSettings } from './settings-sheet.js';
import { h, icon, toast } from './ui.js';

/** Links opened inside chat and social apps can't save videos to the phone. */
function browserNote() {
  const agent = navigator.userAgent;
  const note = document.getElementById('browser-note');
  const line = /\bLine\//i.test(agent);
  const inside = line || /FBAN|FBAV|Instagram|musical_ly|BytedanceWebview|TikTok|trill/i.test(agent);
  if (inside) {
    const link = new URL(location.href);
    link.searchParams.set('openExternalBrowser', '1');
    note.append(icon('alert'), h('div', {},
      h('b', {}, 'เปิดในเบราว์เซอร์ก่อน'),
      'หน้านี้เปิดอยู่ในแอปอื่น จะบันทึกคลิปลงเครื่องไม่ได้ ',
      line ? h('a', { href: link.href }, 'เปิดใน Safari หรือ Chrome') : 'กดเมนู ⋯ แล้วเลือกเปิดใน Safari หรือ Chrome'));
    note.hidden = false;
  } else if (typeof VideoEncoder === 'undefined') {
    note.append(icon('alert'), h('div', {},
      h('b', {}, 'เบราว์เซอร์นี้ทำคลิปไม่ได้'),
      'อัปเดต iOS เป็น 16.4 ขึ้นไป หรือเปิดด้วย Safari หรือ Chrome รุ่นล่าสุด'));
    note.hidden = false;
  }
}

const settings = document.getElementById('open-settings');
settings.append(icon('settings'));
settings.addEventListener('click', () => openSettings(showQuota));

browserNote();
const signingIn = finishSignIn();
readIdentity(); // so that the sign-in sheet opens without a wait
await startComposer({ onCreated: openClip });
await loadClips(draftFiles);
startGallery();
watchClips(({ kind }) => { if (kind !== 'progress') showQuota(); });

const back = await signingIn;
if (back?.error) {
  const { title, hint } = explain(back.error);
  toast(`${title} ${hint}`);
} else if (back) {
  toast('เข้าสู่ระบบแล้ว');
}
// Take up what the person was doing when they left to sign in.
if (back?.then.clip) {
  if (back.error) openClip(back.then.clip);
  else resumeClip(back.then.clip, back.then);
} else if (back?.then.create && !back.error) {
  create();
}
