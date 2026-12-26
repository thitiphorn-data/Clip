// Every failure the person can meet, in plain Thai: what happened and what to do next.

const TEXT = {
  'not-a-video': ['ไฟล์นี้ไม่มีภาพวิดีโอ', 'ลองเลือกไฟล์วิดีโออื่น'],
  'video-format': ['เบราว์เซอร์นี้เปิดวิดีโอแบบนี้ไม่ได้', 'ใช้ไฟล์ MP4 หรืออัปเดต iOS เป็นรุ่นล่าสุด'],
  'video-too-short': ['วิดีโอสั้นเกินไป', 'ใช้วิดีโอยาวอย่างน้อย 1 วินาที'],
  'music-format': ['เปิดไฟล์เพลงนี้ไม่ได้', 'ใช้ไฟล์ MP3 หรือ M4A'],
  'image-format': ['เปิดรูปนี้ไม่ได้', 'ใช้รูป JPG หรือ PNG'],
  'cannot-export': ['เบราว์เซอร์นี้บันทึกวิดีโอไม่ได้', 'อัปเดต iOS เป็น 16.4 ขึ้นไป หรือเปิดด้วย Safari หรือ Chrome รุ่นล่าสุด'],
  'storage-full': ['พื้นที่ในเครื่องเต็ม', 'บันทึกคลิปเก่าลงแอปรูปภาพ แล้วลบออกจากหน้านี้'],
  quota: ['โควตา AI ฟรีของวันนี้หมดแล้ว', 'รอให้โควตาคืน หรือเลือกทางอื่นข้างล่าง'],
  'guest-quota': ['โควตากองกลางหมดแล้ว', 'เข้าสู่ระบบฟรี แล้วใช้โควตาของคุณเองได้เลย'],
  busy: ['คิว AI ฟรีเต็มอยู่', 'รอ 2-3 นาทีแล้วกดทำต่อ'],
  'service-down': ['ตอนนี้ AI ฟรีไม่ตอบ', 'รอสักพักแล้วกดทำต่อ'],
  'service-changed': ['AI ฟรีตัวนี้เปลี่ยนวิธีใช้งาน', 'กดทำต่อเพื่อลองตัวสำรอง'],
  service: ['AI ทำภาพนี้ไม่สำเร็จ', 'กดทำต่อ หรือเปลี่ยนรูปให้ชัดขึ้น'],
  refused: ['AI ไม่รับรูปชุดนี้', 'เปลี่ยนรูปสินค้าหรือรูปนางแบบ แล้วลองใหม่'],
  'signed-out': ['หลุดจากบัญชี Hugging Face', 'เข้าสู่ระบบอีกครั้ง แล้วทำต่อจากเดิมได้เลย'],
  'sign-in': ['เข้าสู่ระบบไม่สำเร็จ', 'ลองอีกครั้ง หรือวางโทเคนแทน'],
  'sign-in-cancelled': ['ยังไม่ได้เข้าสู่ระบบ', 'กดเข้าสู่ระบบอีกครั้งเมื่อพร้อม'],
  'no-sign-in': ['ที่อยู่เว็บนี้ใช้ปุ่มเข้าสู่ระบบไม่ได้', 'วางโทเคนแทน'],
  'bad-token': ['Hugging Face ไม่รับโทเคนนี้', 'สร้างใหม่แล้วลองอีกครั้ง'],
  'hub-down': ['ต่อ Hugging Face ไม่ได้', 'ตรวจอินเทอร์เน็ตแล้วลองใหม่'],
  offline: ['ไม่ได้ต่ออินเทอร์เน็ต', 'ต่อเน็ตแล้วกดทำต่อ'],
  connection: ['การเชื่อมต่อหลุดระหว่างรอ', 'เปิดหน้านี้ค้างไว้ แล้วกดทำต่อ'],
  stopped: ['หยุดไว้แล้ว', 'กดทำต่อได้ทุกเมื่อ'],
  unknown: ['มีบางอย่างผิดพลาด', 'กดทำต่ออีกครั้ง'],
};

export class AppError extends Error {
  constructor(code, { cause, detail, retryAt = null, needed = null, left = null } = {}) {
    super(detail ? `${code}: ${detail}` : code, { cause });
    this.name = 'AppError';
    this.code = code;
    this.detail = detail;
    this.retryAt = retryAt;
    this.needed = needed;
    this.left = left;
  }
}

/** Plain, storable description of any error. */
export function explain(error) {
  const code = error?.code in TEXT ? error.code : 'unknown';
  const [title, hint] = TEXT[code];
  return {
    code,
    title,
    hint,
    detail: error?.detail ?? (code === 'unknown' ? String(error?.message ?? error) : ''),
    retryAt: error?.retryAt ?? null,
  };
}
