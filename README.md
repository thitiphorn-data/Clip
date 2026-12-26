# คลิปหน้ากระจก

เว็บทำคลิปลองชุดหน้ากระจกแบบ TikTok แนบรูปพื้นหลัง รูปสินค้า และรูปท่าทางนางแบบ กด "สร้างคลิป" แล้วได้วิดีโอแนวตั้ง 1080 × 1920 ยาว 10 วินาที วนลูปเนียน ใช้ฟรีทั้งหมด ไม่ต้องใส่บัตร

## เปิดใช้เว็บ (ทำครั้งเดียว)

1. เปิด [Settings → Pages](https://github.com/thitiphorn-data/Clip/settings/pages) ของ repo นี้
2. ที่ **Source** เลือก **Deploy from a branch**
3. ที่ **Branch** เลือก branch ที่มีไฟล์เว็บนี้ และโฟลเดอร์ `/ (root)` แล้วกด **Save**
4. รอ 1-2 นาที แล้วเปิด <https://thitiphorn-data.github.io/Clip/> ด้วย Safari หรือ Chrome

บน iPhone กดแชร์ → **เพิ่มไปยังหน้าจอโฮม** จะเปิดได้เหมือนแอป

## วิธีใช้

1. แนบ **สินค้า** (ได้ถึง 3 รูป) และ **ท่านางแบบ** ส่วน **พื้นหลัง** ถ้าไม่แนบจะใช้ฉากในรูปนางแบบ
2. เลือกท่า เช่น จับชายเสื้อ หรือขยับเข้าใกล้กระจก
3. กด **สร้างคลิป** ครั้งแรกเว็บจะให้เข้าสู่ระบบ Hugging Face (ฟรี ไม่ใส่บัตร) แล้วพากลับมาทำคลิปต่อเอง เปิดหน้าค้างไว้จนเสร็จ
4. กด **บันทึกหรือแชร์คลิป** ตอนโพสต์ TikTok ให้เปิดป้ายเนื้อหา AI ด้วย

อยากให้ทุกคลิปเป็นนางแบบและห้องเดิม กด **ใช้นางแบบนี้กับสินค้าต่อไป** แล้วเปลี่ยนแค่รูปสินค้า

## ฟรีแค่ไหน

| ขั้นตอน | ทำที่ไหน | จำกัดไหม |
| --- | --- | --- |
| ใส่สินค้าให้นางแบบ | AI เปิดบน Hugging Face | โควตาฟรีรายวัน |
| ทำให้ขยับด้วย AI | AI เปิดบน Hugging Face | โควตาฟรีรายวัน |
| ขยับในเครื่อง ตัดลูป ใส่เพลง บันทึก | ในมือถือหรือคอมของคุณ | ไม่จำกัด |

- เข้าสู่ระบบด้วยบัญชี Hugging Face ฟรี ได้เวลาใช้ AI ของตัวเองวันละ 5 นาที คืนทุก 24 ชั่วโมงหลังใช้ครั้งแรก ([กติกาของ Hugging Face](https://huggingface.co/docs/hub/spaces-zerogpu))
- ไม่เข้าสู่ระบบก็ลองได้ แต่ใช้โควตากองกลางร่วมกับคนอื่น มักหมดก่อนทำเสร็จ
- โควตาหมดตอนทำวิดีโอ เว็บจะขยับภาพในเครื่องให้แทน ยังได้คลิปครบ
- โควตาหมดตอนใส่สินค้า ใช้แอป Gemini หรือ ChatGPT ทำภาพให้ได้ มีปุ่มคัดลอกคำสั่งเตรียมไว้ แล้วแนบภาพกลับมาทำคลิปต่อ
- มีวิดีโอหรือภาพอยู่แล้ว กด **ทำเป็นลูปได้เลย** ไม่ใช้โควตา

## รูปของคุณอยู่ที่ไหน

รูปและคลิปเก็บในเบราว์เซอร์ของเครื่องที่ใช้ เว็บนี้ไม่มีเซิร์ฟเวอร์ของตัวเอง รูปจะถูกส่งไปที่ Hugging Face เฉพาะตอนให้ AI ทำงาน ตอนเข้าสู่ระบบ เว็บขอดูแค่ชื่อบัญชี เบราว์เซอร์อาจลบข้อมูลเว็บที่ไม่ได้เปิดนาน จึงควรบันทึกคลิปลงเครื่องไว้ด้วย

---

## For developers

Plain ES modules, no build step, no dependencies to install.

```sh
npm start   # http://localhost:5173
npm test    # Node 20 or newer
```

- `js/ai/spaces.js` lists the free Hugging Face Spaces in the order they are tried. They belong to other people and can change or vanish; replace a dead one there. Inputs are filled in by reading each Space's own description.
- `js/ai/account.js` signs people in to Hugging Face (OAuth with PKCE, nothing to register, no secret). Hugging Face reads who is asking from `oauth/client.json`, so **the site's address is written in that file**. After moving the site, change the address there; until then the site offers to paste a token instead.
- `js/ai/prompts.js` holds what the AI is asked to do, and the movements on offer.
- `js/jobs.js` runs a clip through its steps and keeps every finished part, so a stopped clip continues where it was.
- `js/studio/` is the on-device editor: forward-and-back loop, still-photo movement, enlarging, music, MP4 export. Free video models make about 16 pictures a second; `flow.js` follows the movement between two of them so the clip plays at 30 without ghosts (needs WebGL 2, otherwise the original rate is kept).

Bundled third-party work, each with its licence next to it: [Mediabunny](https://mediabunny.dev) and its AAC encoder (MPL-2.0), [MediaPipe](https://ai.google.dev/edge/mediapipe) and its selfie segmenter (Apache-2.0), [Anuphan](https://github.com/cadsondemak/Anuphan) font (OFL-1.1).
