// What a clip is doing right now, in words.

const DOING = {
  dress: 'AI กำลังวาดภาพ',
  edit: 'AI กำลังแก้ภาพ',
  move: 'AI กำลังทำวิดีโอ',
  cut: 'กำลังบันทึกวิดีโอ',
};

/** Short text for a grid tile. */
export function statusText(clip) {
  if (clip.state === 'done') return `${Math.round(clip.seconds)} วิ`;
  if (clip.state === 'waiting') return 'รอคิว';
  if (clip.state === 'review') return 'รอดูภาพ';
  if (clip.state === 'stopped') return (/quota/.test(clip.error?.code) ? 'โควตาหมด' : 'ยังไม่เสร็จ');
  return { dress: 'ใส่ชุด', edit: 'แก้ภาพ', move: 'ทำให้ขยับ', cut: 'ตัดลูป' }[clip.step] ?? 'กำลังทำ';
}

/** One line under the running step. */
export function stepText({ status, step }) {
  const share = status?.share ? ` ${Math.round(status.share * 100)}%` : '';
  switch (step === 'cut' ? 'work' : status?.stage) {
    case 'connect': return 'กำลังเปิด AI';
    case 'upload': return 'กำลังส่งรูป';
    case 'queue': return status.ahead > 0 ? `รอคิว AI อีก ${status.ahead} คน` : 'ถึงคิวแล้ว';
    case 'gpu': return 'รอเครื่อง AI ว่าง';
    case 'download': return 'กำลังรับผล';
    case 'face': return 'ยังเห็นหน้าอยู่ กำลังให้มือถือบังให้มิด';
    default: return `${DOING[step] ?? ''}${share}`;
  }
}
