// One clip, from "being made" to "save it".

import { dressPrompt, editPrompt } from './ai/prompts.js';
import { ENGINES, ENGINE_HINT, LENGTHS, chips, group, moveChoice, problemWith } from './choices.js';
import { reuseModel } from './composer.js';
import { EDITS, openEdit } from './edit-sheets.js';
import { explain } from './errors.js';
import {
  addClip, continueClip, deleteClip, getClip, isBusy, redoEdit, stopClip, undoEdit, watchClips,
} from './jobs.js';
import { preparePhoto } from './photos.js';
import { openSignIn, openToken } from './sign-in-sheet.js';
import { stepText } from './status.js';
import { fileUrl, loadFile, saveFile } from './store.js';
import { confirmSheet, h, icon, openSheet, pickFiles, shareFiles, toast, when } from './ui.js';

const PHOTOS = 'image/jpeg,image/png,image/webp';

export function openClip(id) {
  if (!getClip(id)) return;
  let sheet;
  let { state } = getClip(id);
  const unwatch = watchClips((event) => {
    if (event.id !== id) return;
    if (event.kind === 'removed') sheet.close();
    else if (event.kind === 'progress') showProgress(sheet.body, getClip(id));
    else {
      sheet.refresh();
      if (getClip(id).state !== state) sheet.body.scrollTop = 0; // another view, so from the top
      state = getClip(id).state;
    }
  });
  sheet = openSheet('คลิป', ({ close }) => {
    const clip = getClip(id);
    if (!clip) return [];
    if (isBusy(clip)) return busyView(clip);
    if (clip.state === 'review') return reviewView(clip);
    if (clip.state === 'stopped') return stoppedView(clip);
    return doneView(clip, close);
  }, { onClose: unwatch });
}

function picture(fileId, alt, props = {}) {
  const image = h('img', { alt });
  if (fileId) fileUrl(fileId).then((url) => { if (url) image.src = url; });
  return h('div', { class: 'stage', ...props }, image);
}

const has = ({ past }) => Boolean(past?.length);

/** Buttons that change one thing. A finished clip stays as it is: the change goes into a new one. */
function editButtons(clip, close) {
  const still = clip.files.still ?? clip.files.poster;
  if (!still) return [];
  const finished = clip.state === 'done';
  const start = async (changes) => {
    if (!finished) { await continueClip(clip.id, changes); return; }
    const { inputs, options, musicName } = clip;
    const id = await addClip({ inputs, musicName, files: { still }, options: { ...options, ...changes.options }, edit: changes.edit });
    close();
    openClip(id);
  };
  return [
    ...Object.entries(EDITS).map(([kind, { label, icon: name }]) => button(label, () => openEdit(kind, still, (edit) => start({ edit })), '', name)),
    button('เปลี่ยนการขยับ', () => openMove(clip, start), '', 'redo'),
  ];
}

const button = (label, onclick, look = '', name = null) => h('button', { class: `button ${look}`.trim(), type: 'button', onclick }, name && icon(name), label);

/** Goes on with a clip after the person came back from signing in. */
export function resumeClip(id, { redo = false } = {}) {
  if (!getClip(id)) return;
  if (redo) moveAgain(id);
  else continueClip(id);
  openClip(id);
}

const moveAgain = (id) => continueClip(id, { notice: null, files: { video: null }, options: { engine: 'ai' } });

/* being made */

function stepsOf({ files, inputs, options, motion, edit }) {
  if (edit) return [['edit', EDITS[edit.kind].label], ['look', 'ให้ดูภาพก่อนทำวิดีโอ']];
  const steps = [];
  if (inputs.products.length) steps.push(['dress', 'ใส่สินค้าให้นางแบบ']);
  if (options.engine === 'ai' && motion !== 'own') steps.push(['move', 'ให้ AI ทำให้ขยับ']);
  steps.push(['cut', files.video || options.engine === 'ai' ? 'ตัดเป็นลูปไป-กลับ' : 'ขยับภาพและตัดเป็นลูป']);
  return steps;
}

function busyView(clip) {
  const steps = stepsOf(clip);
  const at = clip.state === 'waiting' ? -1 : Math.max(0, steps.findIndex(([step]) => step === clip.step));
  return [
    h('h2', {}, clip.state === 'waiting' ? 'รอทำต่อจากคลิปก่อนหน้า' : 'กำลังทำคลิป'),
    picture(clip.files.still ?? clip.inputs.pose, clip.files.still ? 'ภาพนางแบบใส่สินค้าแล้ว' : 'รูปนางแบบที่แนบ', { 'data-busy': clip.state === 'working' }),
    h('ol', { class: 'steps' }, steps.map(([, label], i) => h('li', { 'data-at': i < at ? 'done' : i === at ? 'now' : 'later' },
      h('span', { class: 'dot', 'aria-hidden': 'true' }, i < at ? icon('check') : i === at ? '' : String(i + 1)),
      h('span', {}, label, i === at && h('small', { 'data-step-text': true }, stepText(clip)), i === at && h('progress', { max: 1, hidden: true, 'aria-label': label }))))),
    h('div', { class: 'note flat' }, icon('clock'), h('p', {}, 'เปิดหน้านี้ค้างไว้จนเสร็จ ถ้าสลับไปแอปอื่น งานอาจหลุดกลางทาง')),
    h('div', { class: 'stack' }, button('หยุด', () => stopClip(clip.id), 'quiet')),
  ];
}

function showProgress(body, clip) {
  const text = body.querySelector('[data-step-text]');
  if (!text) return;
  const words = stepText(clip);
  if (text.textContent !== words) text.textContent = words;
  const share = clip.status?.share;
  const bar = body.querySelector('.steps progress');
  bar.hidden = !share;
  if (share) bar.value = Math.min(1, share);
}

/* a look at the picture first */

function reviewView(clip) {
  const { files, past } = clip;
  const view = picture(files.still, 'ภาพนางแบบใส่สินค้าแล้ว');
  const compare = has(clip) && chips([{ id: 'now', label: 'หลังแก้' }, { id: 'then', label: 'ก่อนแก้' }], 'now', async (id) => {
    view.querySelector('img').src = await fileUrl(id === 'now' ? files.still : past.at(-1).still);
  });
  compare?.classList?.add('compare');
  return [
    h('h2', {}, has(clip) ? 'แก้แล้ว ทำวิดีโอต่อไหม' : 'ภาพเป็นแบบนี้ ทำวิดีโอต่อไหม'),
    view,
    compare,
    h('div', { class: 'stack' }, button('ทำวิดีโอเลย', () => continueClip(clip.id), 'primary')),
    h('section', { class: 'section' },
      h('h3', {}, 'ยังอยากแก้ภาพนี้'),
      h('div', { class: 'actions' },
        editButtons(clip),
        has(clip) && button('ย้อนกลับ', () => undoEdit(clip.id), '', 'undo'),
        has(clip) && clip.lastEdit && button('ลองแก้ใหม่อีกที', () => redoEdit(clip.id), '', 'redo'),
        !has(clip) && clip.inputs.products.length > 0 && button('ทำภาพใหม่', () => continueClip(clip.id, { files: { still: null } }), '', 'redo'),
        button('ใช้ภาพอื่นแทน', () => bringPicture(clip.id), '', 'photo'),
        button('ลบ', () => remove(clip.id), 'quiet wide', 'trash'))),
  ];
}

/* something went wrong */

function stoppedView(clip) {
  const error = clip.error ?? explain(null);
  const painting = Boolean(clip.edit) || (!clip.files.still && !clip.files.video);
  const signedOut = error.code === 'signed-out';
  const asksLogin = signedOut || error.code === 'guest-quota';
  const needsPicture = painting && ['quota', 'guest-quota', 'busy', 'service', 'service-down', 'service-changed', 'refused'].includes(error.code);
  const goOn = () => continueClip(clip.id);
  const attach = clip.edit
    ? h('div', {}, 'บันทึกภาพนี้ แล้วแนบในแอปพร้อมคำ\u2060สั่ง', button('บันทึกภาพ', () => shareStill(clip, clip.edit.marked ?? clip.files.still), '', 'save'))
    : h('div', {}, `เปิดแอป แนบรูปเดิมตามลำดับ ${['นางแบบ', 'สินค้า', clip.inputs.room && 'พื้นหลัง'].filter(Boolean).join(' → ')} แล้ววางคำสั่ง`);
  return [
    h('h2', {}, error.title),
    h('p', { class: 'soft' }, error.code === 'quota' && error.retryAt > Date.now() ? `ใช้ได้อีกครั้ง${when(error.retryAt)} หรือเลือกทางอื่นข้างล่าง` : error.hint),
    clip.files.still && picture(clip.files.still, 'ภาพนางแบบใส่สินค้าแล้ว'),
    h('div', { class: 'stack' }, asksLogin
      ? [
        // Trying again right away is no use without a login, so that comes second.
        button(signedOut ? 'เข้าสู่ระบบอีกครั้ง' : 'เข้าสู่ระบบฟรีแล้วทำต่อ', () => openSignIn({ then: { clip: clip.id }, onToken: goOn }), 'primary', 'key'),
        // Coming back here right after signing in means the login did not count: offer the other way.
        signedOut ? button('วางโทเคนแทน', () => openToken(goOn)) : button('ลองอีกครั้ง', goOn, '', 'redo'),
      ]
      : button('ทำต่อ', goOn, 'primary', 'redo'),
    clip.edit && button('ไม่แก้แล้ว ใช้ภาพนี้', () => undoEdit(clip.id), '', 'undo')),
    needsPicture && h('section', { class: 'section' },
      h('h3', {}, 'ไม่อยากรอ? ให้แอป Gemini หรือ ChatGPT ทำภาพให้ฟรี'),
      h('ol', { class: 'howto' },
        h('li', {}, h('div', {}, 'คัดลอกคำสั่งที่เตรียมไว้ให้', button('คัดลอกคำสั่ง', () => copyPrompt(clip), '', 'copy'))),
        h('li', {}, attach),
        h('li', {}, h('div', {}, 'บันทึกภาพที่ได้ แล้วแนบกลับมา ที่เหลือทำต่อให้เอง', button('แนบภาพที่ได้', () => bringPicture(clip.id), '', 'photo'))))),
    error.detail && h('details', { class: 'more' },
      h('summary', {}, 'ข้อความจากระบบ'),
      h('p', { class: 'hint' }, error.detail)),
    h('div', { class: 'stack' }, button('ลบ', () => remove(clip.id), 'quiet', 'trash')),
  ];
}

async function copyPrompt({ inputs, options, edit }) {
  const text = edit
    ? editPrompt({ ...edit, pose: edit.stance ?? options.stance, painted: Boolean(edit.marked) })
    : dressPrompt({
      products: inputs.products.length,
      hasRoom: Boolean(inputs.room),
      part: options.part,
      pose: options.stance,
      poseNote: options.stanceNote,
      hair: options.hair,
      hairNote: options.hairNote,
      note: options.dressNote,
    });
  try {
    await navigator.clipboard.writeText(text);
    toast('คัดลอกแล้ว เปิดแอปแล้ววางได้เลย');
  } catch {
    openSheet('คำสั่ง', () => [h('h2', {}, 'กดค้างเพื่อคัดลอก'), h('p', { class: 'note flat' }, text)]);
  }
}

async function bringPicture(id) {
  const [file] = await pickFiles({ accept: PHOTOS });
  if (!file) return;
  try {
    const still = await saveFile(await preparePhoto(file, 2048));
    await continueClip(id, { files: { still, video: null, clip: null, poster: null }, edit: null, past: [], lastEdit: null });
  } catch (error) {
    toast(explain(error).title);
  }
}

/* finished */

/** What the check for faces found, frame by frame. */
const FACES = {
  hidden: ['check', 'เช็กแล้วทุกเฟรม ไม่เห็นหน้า'],
  trimmed: ['check', 'มีช่วงที่เห็นหน้า ตัดออกให้แล้ว'],
  covered: ['alert', 'มีช่วงที่เห็นหน้า เลยเบลอหน้าไว้ให้ ถ้าไม่อยากได้แบบเบลอ กด “เปลี่ยนการขยับ” แล้วทำใหม่'],
  unchecked: ['alert', 'เช็กหน้าให้ไม่ได้ ดูทั้งคลิปให้แน่ใจก่อนโพสต์'],
};

function faceNote(clip) {
  if (clip.face) {
    const [name, text] = FACES[clip.face];
    return h('ul', { class: 'ticks' }, h('li', {}, icon(name), h('span', {}, text)));
  }
  return h('div', { class: 'note flat' }, icon('alert'), h('div', {},
    h('b', {}, 'คลิปนี้ยังไม่ได้เช็กว่าเห็นหน้าไหม'),
    'ทำไว้ก่อนเว็บจะเช็กให้ได้',
    h('button', { class: 'text-button', type: 'button', onclick: () => cutAgain(clip) }, 'เช็กแล้วตัดใหม่ ไม่ใช้โควตา')));
}

/** Only the last step, which happens on the phone. It keeps the way the clip already moves. */
const cutAgain = (clip, { inputs, options, ...rest } = {}) => continueClip(clip.id, {
  ...rest, inputs, options: { ...options, engine: clip.motion === 'device' ? 'device' : clip.options.engine },
});

function doneView(clip, close) {
  const { files, notice } = clip;
  const asksLogin = ['guest-quota', 'signed-out'].includes(notice?.code);
  const video = h('video', {
    autoplay: true, loop: true, playsInline: true, muted: !clip.inputs.music, controls: Boolean(clip.inputs.music), preload: 'auto', 'aria-label': 'คลิปที่ทำเสร็จแล้ว',
  });
  // Safari only honours these as attributes.
  video.setAttribute('playsinline', '');
  if (!clip.inputs.music) video.setAttribute('muted', '');
  fileUrl(files.poster).then((url) => { if (url) video.poster = url; });
  fileUrl(files.clip).then((url) => { if (url) video.src = url; });

  // Sharing must start straight from the tap, so the file is ready beforehand.
  let file = null;
  const save = button('บันทึกหรือแชร์คลิป', async () => {
    file ??= await clipFile(clip);
    if (await shareFiles([file]) === 'downloaded') toast('บันทึกไฟล์แล้ว');
  }, 'primary', 'save');
  clipFile(clip).then((ready) => { file = ready; });

  return [
    h('h2', {}, 'คลิปเสร็จแล้ว'),
    h('div', { class: 'stage' }, video),
    faceNote(clip),
    h('div', { class: 'stack' }, save),
    h('p', { class: 'hint' }, 'บน iPhone กด “บันทึกวิดีโอ” เพื่อเก็บลงแอปรูปภาพ ตอนโพสต์ TikTok ให้เปิดป้ายเนื้อหา AI ด้วย'),
    notice && h('div', { class: 'note flat' }, icon('alert'), h('div', {},
      h('b', {}, 'คลิปนี้ขยับด้วยเครื่อง ไม่ใช่ AI'),
      `${notice.title}${notice.retryAt > Date.now() ? ` ใช้ได้อีกครั้ง${when(notice.retryAt)}` : ''}`,
      h('button', {
        class: 'text-button',
        type: 'button',
        onclick: () => (asksLogin
          ? openSignIn({ then: { clip: clip.id, redo: true }, onToken: () => moveAgain(clip.id) })
          : moveAgain(clip.id)),
      }, asksLogin ? 'เข้าสู่ระบบฟรีแล้วให้ AI ขยับ' : 'ลองให้ AI ขยับอีกครั้ง'))),
    h('section', { class: 'section' },
      h('h3', {}, 'แก้คลิปนี้'),
      h('p', { class: 'soft' }, 'ได้เป็นคลิปใหม่ คลิปนี้ยังอยู่'),
      h('div', { class: 'actions' },
        editButtons(clip, close),
        button('ใส่เพลง ปรับความยาว', () => openSound(clip), 'wide', 'music'))),
    h('section', { class: 'section' },
      h('h3', {}, 'ใช้ต่อ'),
      h('div', { class: 'actions' },
        files.still && button('ใช้นางแบบนี้กับสินค้าต่อไป', () => { close(); reuseModel(files.still); }, 'wide', 'shirt'),
        files.still && button('บันทึกภาพนิ่ง', () => shareStill(clip, files.still), '', 'photo'),
        button('ลบคลิป', () => remove(clip.id), files.still ? '' : 'wide', 'trash'))),
  ];
}

async function shareStill(clip, still) {
  shareFiles([new File([await loadFile(still)], `${stamp(clip)}.jpg`, { type: 'image/jpeg' })]);
}

function stamp({ createdAt }) {
  const date = new Date(createdAt);
  const two = (n) => String(n).padStart(2, '0');
  return `clip-${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`;
}

async function clipFile(clip) {
  return new File([await loadFile(clip.files.clip)], `${stamp(clip)}.mp4`, { type: 'video/mp4' });
}

async function remove(id) {
  const sure = await confirmSheet({
    title: 'ลบคลิปนี้ไหม',
    text: 'ลบแล้วเอากลับมาไม่ได้ คลิปที่บันทึกไว้ในแอปรูปภาพไม่หายไปด้วย',
    action: 'ลบ',
  });
  if (sure) await deleteClip(id);
}

/** Same picture, another movement. */
function openMove(clip, start) {
  const { move, note, strength = 'normal' } = clip.options;
  const wish = { move, note, strength, engine: 'ai' };
  openSheet('เปลี่ยนการขยับ', ({ close }) => {
    const says = h('p', { class: 'foot-note', role: 'alert' });
    return [
      h('h2', {}, 'เปลี่ยนการขยับ'),
      h('p', { class: 'soft' }, 'ใช้ภาพเดิม ไม่เสียโควตาใส่ชุดซ้ำ'),
      moveChoice(wish, () => { says.textContent = ''; }, { only: true }),
      group('วิธีทำให้ขยับ', ENGINES, wish.engine, (id) => { wish.engine = id; }, ENGINE_HINT),
      h('div', { class: 'sheet-foot' }, says, button('สร้างคลิป', async () => {
        const problem = problemWith(wish);
        if (problem) { says.textContent = problem.text; return; }
        close();
        await start({ options: { ...wish, note: wish.move === 'custom' ? wish.note.trim() : '' } });
      }, 'primary')),
    ];
  });
}

/** Music and length. Cutting again happens on the phone and is always free. */
function openSound(clip) {
  const wish = { rounds: clip.options.rounds, music: clip.inputs.music, musicName: clip.musicName ?? '' };
  openSheet('ใส่เพลง ปรับความยาว', ({ close, refresh }) => [
    h('h2', {}, 'ใส่เพลง ปรับความยาว'),
    group('ความยาวคลิป', LENGTHS, wish.rounds, (id) => { wish.rounds = id; }),
    h('section', { class: 'section' },
      h('h3', {}, 'เพลง'),
      h('p', { class: 'soft' }, 'ใช้ไฟล์เพลงที่มีสิทธิ์ใช้ ถ้าอยากใช้เพลงฮิต ใส่ในแอป TikTok ตอนโพสต์จะติดเทรนด์ง่ายกว่า'),
      h('div', { class: 'stack' },
        button(wish.music ? wish.musicName || 'เพลงที่ใส่ไว้' : 'เลือกไฟล์เพลง', async () => {
          const [file] = await pickFiles({ accept: 'audio/*,video/mp4,video/quicktime' });
          if (!file) return;
          wish.music = await saveFile(file);
          wish.musicName = file.name;
          refresh();
        }, '', 'music'),
        wish.music && button('เอาเพลงออก', () => { wish.music = null; refresh(); }, 'quiet'))),
    h('div', { class: 'stack' }, button('ตัดใหม่', () => {
      close();
      cutAgain(clip, { inputs: { music: wish.music }, musicName: wish.musicName, options: { rounds: wish.rounds } });
    }, 'primary')),
  ]);
}
