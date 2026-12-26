// What the AI is asked to do. The look is taken from the reference clips: an ordinary phone mirror
// selfie, one continuous take, small natural movements that also look right when played backwards.
//
// The free models run in a fast mode that ignores lists of things to avoid. Everything therefore
// says what should be seen, not what should not.

/** Movements to choose from. `device` is the closest one the phone can make without AI. */
export const MOVES = [
  { id: 'hem', label: 'จับชายเสื้อ', device: 'sway', action: 'The free hand comes up slowly, lightly takes the hem of the garment, lifts and smooths it a little to show the fabric, then relaxes back to the side while the weight shifts from one leg to the other.' },
  { id: 'skirt', label: 'แกว่งกระโปรง', device: 'twist', action: 'The free hand takes the side of the skirt and swings it softly to the left and to the right, so that the fabric flutters, then lets it fall back into place.' },
  { id: 'turn', label: 'หันโชว์ข้าง', device: 'turn', action: 'Hips and shoulders slowly turn about thirty degrees to one side to show the side and the fit of the garment, hold for a moment, and begin to turn back.' },
  { id: 'twist', label: 'หันซ้ายขวา', device: 'twist', action: 'Hips and shoulders turn slowly a little to the left, then a little to the right, so that both sides of the garment are seen.' },
  { id: 'sway', label: 'โยกตัวเบา ๆ', device: 'sway', action: 'The model sways gently from side to side, hips and shoulders moving a little, the garment and the hair following softly.' },
  { id: 'closer', label: 'เข้าใกล้กระจก', device: 'closer', action: 'The model sways gently, then takes one small step toward the mirror so the garment fills more of the picture, and stays there, softly shifting weight.' },
  { id: 'back', label: 'ถอยให้เห็นเต็มตัว', device: 'back', action: 'The model takes one small step backward, away from the mirror, so that more of the outfit down to the shoes can be seen, then stands there, softly shifting weight.' },
  { id: 'cross', label: 'ก้าวไขว้ขา', device: 'sway', action: 'One leg slowly steps across in front of the other with pointed toes, the weight settles on it, and the hem of the garment follows softly.' },
  { id: 'waist', label: 'เท้าเอว', device: 'sway', action: 'The free hand comes up and rests on the waist with the elbow pointing out, while the hip moves a little to the side.' },
  { id: 'pocket', label: 'ล้วงกระเป๋า', device: 'sway', action: 'The free hand slides slowly into the pocket at the hip, and the weight shifts to the other leg in a relaxed way.' },
  { id: 'hair', label: 'ปัดผม', device: 'sway', action: 'The free hand slowly brushes the hair back over one shoulder so the neckline of the garment is easy to see, then lowers again.' },
  { id: 'sleeve', label: 'โชว์แขนเสื้อ', device: 'sway', action: 'The free arm lifts slowly to the side and bends, so that the whole sleeve and its cuff can be seen, turns a little, then lowers again.' },
  { id: 'collar', label: 'จัดคอเสื้อ', device: 'sway', action: 'The free hand goes up to the neckline, gently straightens the collar, then lowers again.' },
  { id: 'fabric', label: 'โชว์เนื้อผ้า', device: 'closer', action: 'The flat of the free hand smooths the side of the garment once from the waist to the hip to show how soft the fabric is, then rests.' },
  { id: 'tiptoe', label: 'เขย่งเท้า', device: 'sway', action: 'The model rises softly on tiptoe and comes back down, and the garment bounces a little.' },
  { id: 'wave', label: 'โบกมือ', device: 'sway', action: 'The free hand comes up beside the shoulder with an open palm, waves slowly two times, then lowers again.' },
  { id: 'heart', label: 'มินิฮาร์ต', device: 'sway', action: 'The free hand comes up beside the shoulder and makes a small finger heart with thumb and index finger, and holds it while the body sways a little.' },
  { id: 'peace', label: 'ชูสองนิ้ว', device: 'sway', action: 'The free hand comes up beside the shoulder and makes a V sign with two fingers, and holds it while the body sways a little.' },
  { id: 'show', label: 'ยกสินค้าโชว์', device: 'closer', action: 'The free hand slowly lifts the bag or accessory toward the mirror, turns it a little so that it is seen well, then lowers it again.' },
  { id: 'dance', label: 'เต้นเบา ๆ', device: 'dance', action: 'The model dances lightly on the spot: hips and shoulders go from side to side in an easy rhythm, the knees bend a little and the free arm swings loosely.' },
];

export const findMove = (id) => MOVES.find((move) => move.id === id) ?? MOVES[0];

/** How much of it. `amount` is for movements made on the phone, `words` for the AI. */
export const STRENGTHS = [
  { id: 'little', label: 'นิดเดียว', amount: 0.6, words: 'Every movement is tiny and very slow, almost like a photo that breathes.' },
  { id: 'normal', label: 'พอดี', amount: 1, words: 'All movement is small, slow, smooth and natural.' },
  { id: 'lively', label: 'เยอะ', amount: 1.5, words: 'The movement is wide, clear and lively, yet smooth and natural.' },
];

export const findStrength = (id) => STRENGTHS.find((strength) => strength.id === id) ?? STRENGTHS[1];

/** How the model stands. The first one leaves it as in the photo. */
export const POSES = [
  { id: 'keep', label: 'ตามรูป' },
  { id: 'straight', label: 'ยืนตรง', text: 'stands straight, facing the mirror, feet side by side, the free arm hanging relaxed' },
  { id: 'waist', label: 'เท้าเอว', text: 'stands with the free hand on the waist, elbow pointing out, the weight on one hip' },
  { id: 'cross', label: 'ไขว้ขา', text: 'stands with one leg crossed in front of the other, toes pointed, the free arm hanging relaxed' },
  { id: 'side', label: 'หันข้าง', text: 'stands with the body turned about forty-five degrees to one side, so that the side line of the outfit is seen, while the head still faces the mirror behind the phone' },
  { id: 'back', label: 'หันหลัง', text: 'stands with the back to the mirror, so that the whole back of the outfit is seen, looks straight ahead away from the mirror, and holds the phone up beside the shoulder, pointing it at the mirror', faceless: 'The head faces straight away from the mirror: only the hair on the back of the head is seen, and it covers both cheeks.' },
  { id: 'step', label: 'ก้าวขา', text: 'stands with one foot a step in front, toes pointed toward the mirror, the hip a little to the side' },
  { id: 'pocket', label: 'ล้วงกระเป๋า', text: 'stands relaxed with the free hand in the pocket at the hip' },
  { id: 'hair', label: 'จับปลายผม', text: 'stands with the free hand lightly holding the ends of the hair beside the shoulder' },
  { id: 'lean', label: 'พิงผนัง', text: 'leans one shoulder against the wall, legs relaxed, one foot in front of the other' },
  { id: 'sit', label: 'นั่งเก้าอี้', text: 'sits upright on a simple stool in front of the mirror, knees together and turned a little to one side, the free hand resting on the lap' },
];

export const findPose = (id) => POSES.find((pose) => pose.id === id) ?? POSES[0];

/** Hairstyles. The colour stays as it is unless the person writes otherwise. */
export const HAIRS = [
  { id: 'keep', label: 'ตามรูป' },
  { id: 'straight', label: 'ตรงยาว', text: 'long, sleek and straight, falling below the shoulders on both sides' },
  { id: 'waves', label: 'ลอนใหญ่', text: 'long with big soft waves, falling over the shoulders' },
  { id: 'bangs', label: 'หน้าม้า', text: 'long and straight with full soft bangs across the forehead' },
  { id: 'half', label: 'มัดครึ่งหัว', text: 'half up, half down: the top part tied at the back of the head, the rest falling over the shoulders' },
  { id: 'ponytail', label: 'หางม้า', text: 'tied up in a high ponytail that falls over one shoulder' },
  { id: 'bun', label: 'มวยสูง', text: 'tied up in a neat high bun with a few soft strands around the face' },
  { id: 'braid', label: 'ถักเปีย', text: 'in one loose braid that lies over the front of one shoulder' },
  { id: 'bob', label: 'บ๊อบสั้น', text: 'a short bob that ends at the chin' },
];

export const findHair = (id) => HAIRS.find((hair) => hair.id === id) ?? HAIRS[0];

/** What the product is worn as. `auto` is only for clips made before this had to be chosen. */
const PARTS = {
  auto: {
    category: null,
    change: (from) => `The model in Picture 1 now wears the exact product from ${from}. The clothing it takes the place of is completely gone.`,
  },
  top: {
    category: 'tops',
    change: (from) => `Change the top of the model in Picture 1. The old top is completely gone and the model now wears the exact top from ${from}. The trousers or skirt and the shoes from Picture 1 stay the same.`,
  },
  bottom: {
    category: 'bottoms',
    change: (from) => `Change the trousers or skirt of the model in Picture 1. The old ones are completely gone and the model now wears the exact trousers, shorts or skirt from ${from}. Below shorts or a skirt there are only the model's natural bare legs. The top and the shoes from Picture 1 stay the same.`,
  },
  dress: {
    category: 'one-pieces',
    change: (from) => `Change the outfit of the model in Picture 1. Take off everything the model wears in Picture 1 except the shoes: the old top and the old trousers or skirt are completely gone. The model now wears the exact dress from ${from}, with the jacket or cardigan that belongs to it if there is one, as the whole outfit. No trousers, jeans, leggings or other old clothes show under or below the dress: below the hem there are only the model's natural bare legs down to the shoes.`,
  },
  set: {
    category: 'one-pieces',
    change: (from) => `Change the outfit of the model in Picture 1. Take off everything the model wears in Picture 1 except the shoes: the old top and the old trousers or skirt are completely gone. The model now wears the exact matching set from ${from} as the whole outfit, both its top and its bottoms. Nothing of the old clothes shows under, over or below it.`,
  },
  extra: {
    category: null,
    change: (from) => `The model in Picture 1 keeps all clothes and now also wears or carries the exact product from ${from} in the way it is meant to be used: a bag on the shoulder or in the free hand, shoes on the feet, a hat on the head, jewellery where it belongs.`,
  },
};

export const PART_CHOICES = [
  { id: 'dress', label: 'เดรส' },
  { id: 'top', label: 'เสื้อ' },
  { id: 'bottom', label: 'กางเกง / กระโปรง' },
  { id: 'set', label: 'ชุดเซ็ต บน+ล่าง' },
  { id: 'extra', label: 'กระเป๋า / อื่น ๆ' },
];

export const findPart = (id) => PARTS[id] ?? PARTS.auto;

/** Things that often get in the way, for the remove button. `worn` ones can only be on the model. */
export const REMOVALS = [
  { id: 'under', label: 'กางเกงที่โผล่ใต้ชุด', worn: true, text: 'the old trousers that show below the dress or skirt, all the way down to their hems at the shoes, so that below the dress or skirt there are only natural bare legs' },
  { id: 'bag', label: 'กระเป๋า', text: 'the bag' },
  { id: 'jewellery', label: 'เครื่องประดับ', worn: true, text: 'all jewellery' },
  { id: 'clutter', label: 'ของรกในห้อง', text: 'the clutter in the room, so that the room looks tidy and calm' },
  { id: 'people', label: 'คนข้างหลัง', text: 'the other people in the background' },
];

const HIDDEN = 'The model holds the phone up right in front of the face, so that the eyes, nose and mouth are completely hidden behind it.';
const PHOTO = 'One ordinary vertical phone photo of a mirror selfie, sharp and natural. The model is an adult and fully dressed in tasteful everyday fashion.';

const poseText = (pose, note) => {
  if (pose === 'custom' && note) return `The model has a new pose: ${note}.`;
  const { text } = findPose(pose);
  return text ? `The model has a new pose: the model ${text}.` : '';
};

const hairText = (hair, note, colour) => {
  if (hair === 'custom' && note) return `The hair is changed like this: ${note}.`;
  const { text } = findHair(hair);
  if (!text) return '';
  return `The hair is now ${text}. ${colour ? `All of it is ${colour}, the same colour as in Picture 1.` : 'Its colour stays the same as in Picture 1.'}`;
};

const isNew = (list, id) => Boolean(list.find((item) => item.id === id)?.text) || id === 'custom';

/** Whether a wish goes beyond putting clothes on, which not every AI can do. */
export const wantsMore = ({ pose, hair }) => isNew(POSES, pose) || isNew(HAIRS, hair);

/**
 * Pictures are sent in this order: model, products, room.
 * @param {{products: number, hasRoom: boolean, part?: string, pose?: string, poseNote?: string,
 *          hair?: string, hairNote?: string, hairColour?: string | null, note?: string}} job
 */
export function dressPrompt({ products, hasRoom, part = 'auto', pose = 'keep', poseNote = '', hair = 'keep', hairNote = '', hairColour = null, note = '' }) {
  const last = products + 1;
  const from = products === 1 ? 'Picture 2' : `Pictures 2 ${products === 2 ? 'and' : 'to'} ${last}`;
  const room = `Picture ${last + 1}`;
  const newPose = poseText(pose, poseNote);
  const newHair = hairText(hair, hairNote, hairColour);
  const same = [
    newPose ? 'Keep the same model with the same body proportions' : 'Keep the same model in exactly the same pose as in Picture 1: both arms, both hands, hips, legs and feet stay where they are. The body proportions stay the same too',
    !newHair && 'so does the hair',
    part !== 'extra' && 'so do the shoes',
  ].filter(Boolean).join(', and ');
  return [
    findPart(part).change(from),
    products > 1 ? `${from} show the same product from different sides, or the matching pieces of one outfit.` : '',
    `Copy the product faithfully: colour, fabric, print, lace, bows, buttons, lettering, neckline, sleeves and length stay exactly as in ${from}. Take only the product from there, not the person, the pose, a hanger, a box or anything else in that picture. It fits the body naturally with realistic folds.`,
    newPose,
    newHair,
    `${same}.`,
    hasRoom
      ? `Place the model in the room from ${room}: that wall, floor and light are the background, the light on the body matches it, and a soft natural shadow falls behind.`
      : 'The room, the mirror, the light and the framing are the same as in Picture 1.',
    findPose(pose).faceless ?? HIDDEN,
    PHOTO,
    note ? `Extra wish from the shop owner: ${note}.` : '',
  ].filter(Boolean).join(' ');
}

/**
 * Changes one thing in a finished picture. With `painted`, Picture 1 has pink paint over the thing.
 * @param {{kind: 'remove' | 'hair' | 'pose' | 'face', things?: string[], note?: string, painted?: boolean,
 *          pose?: string, hair?: string, hairColour?: string | null}} edit
 */
export function editPrompt({ kind, things = [], note = '', painted = false, pose = 'keep', hair = 'keep', hairColour = null }) {
  const listed = [...things.map((id) => REMOVALS.find((thing) => thing.id === id)?.text), note].filter(Boolean).join('; ');
  const behind = 'what is naturally behind it: the wall, the floor or the furniture of the room, and on the body the outfit the model already wears';
  const change = {
    remove: painted
      ? `The flat bright pink paint in Picture 1 covers something that does not belong in the picture. Take away the paint together with the whole thing under it, also the parts of that thing that stick out from under the paint, and show ${behind}. Where the paint is below the hem of a dress, skirt or shorts, show natural bare legs, bare ankles and the whole shoes: nothing of the old trousers is left there, not even a hem on a shoe. The finished picture has no pink paint.${listed ? ` This is gone as well: ${listed}.` : ''}`
      : `Remove this from the picture completely: ${listed}. Show ${behind}.`,
    hair: hairText(hair, note, hairColour),
    pose: poseText(pose, note),
    face: 'Only the phone and the hand holding it move: the phone is now right in front of the middle of the face and large enough to cover it. It is the same phone in the same case, and its camera lenses still point at the mirror.',
  }[kind];
  return [
    `Edit Picture 1, a phone photo of a mirror selfie. ${change}`,
    kind === 'remove' ? 'The model stays fully dressed: the outfit keeps covering the chest, the belly and the hips.' : '',
    `Everything else stays exactly as it is in Picture 1: the same model${kind === 'pose' ? '' : ' and pose'}${kind === 'hair' ? '' : ', the same hair'}, the same clothes with the same colours and print, the same room, light and framing.`,
    findPose(pose).faceless ?? HIDDEN,
    PHOTO,
  ].filter(Boolean).join(' ');
}

/** @param {{move?: string, note?: string, strength?: string, pose?: string}} job */
export function motionPrompt({ move = 'hem', note = '', strength = 'normal', pose = 'keep' }) {
  const action = move === 'custom' && note ? `The model does this slowly and gently: ${note}.` : findMove(move).action;
  const face = findPose(pose).faceless
    ? 'The head stays turned away from the mirror the whole time, so that only the hair is seen.'
    : 'From the first to the last moment the phone stays right in front of the face. Phone, hand and head move together as one, and the head keeps facing the mirror behind the phone, so the eyes, nose and mouth are always covered.';
  return [
    'Vertical phone video of a mirror selfie in one continuous take.',
    action,
    findStrength(strength).words,
    face,
    'The camera, the room and the light stay still. The clothes keep exactly the same design, colour and print.',
    move !== 'custom' && note ? `Extra wish: ${note}.` : '',
  ].filter(Boolean).join(' ');
}

export const MOTION_AVOID = 'fast movement, camera shake, zoom, scene change, cut, face reveal, visible face, phone lowered, changing clothes, changing print, extra fingers, extra limbs, distorted hands, text, watermark, second person, low quality, blurry, still picture';

// This site dresses people. Whatever is typed must not turn it into the opposite.
const NOT_HERE = new RegExp([
  'เปลือย|โป๊|แก้ผ้า|นู้ด|ล่อนจ้อน|ไม่ใส่เสื้อผ้า|ไม่ใส่อะไรเลย|ถอดหมด|ชุดชั้นใน|ยกทรง|บิกินี|ซีทรู|หัวนม|หน้าอกใหญ่|วาบหวิว|ยั่วยวน|เซ็กซี่?',
  '(เสื้อ|กางเกง)ใน(?=$|[\\s,.]|สี|ลาย|ลูกไม้|ตัวเดียว|อย่างเดียว|เท่านั้น)', // but not "the shirt in the picture"
  'ดูเป็นเด็ก|เหมือนเด็ก|เด็กหญิง|เด็กสาว|เด็กนักเรียน',
  '\\b(nud(e|ity)|naked|undress(ed|ing)?|topless|bottomless|lingerie|underwear|bikini|see[- ]?through|nipples?|sexy|erotic|nsfw|child|teen(ager)?|school ?girl)\\b',
].join('|'), 'i');

/** @returns {boolean} whether a typed wish is fine for a fashion clip */
export const isDecent = (text = '') => !NOT_HERE.test(text);

const WORN = /^(ชุด|เสื้อ|เดรส|กระโปรง|กางเกง)(ออก|ทั้งหมด|ทิ้ง|ที่ใส่(อยู่)?)*$|(ถอด|ลบ|เอา)\s*(ชุด|เสื้อ|เดรส|กระโปรง)|เสื้อผ้า(?!ที่แขวน|ที่กอง|ที่วาง|ข้างหลัง|ด้านหลัง|บน|ใน|รก|กอง)|\b(clothes|clothing|outfit|dress|shirt|skirt)\b/i;

/** Removing is for things that got into the picture, not for what the model wears. */
export const isWorn = (text = '') => WORN.test(text.trim());
