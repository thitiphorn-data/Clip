// What the AI is asked to do. The look is taken from the reference clips: an ordinary phone mirror
// selfie, one continuous take, small natural movements that also look right when played backwards.

/** Movements to choose from. `device` is the closest one the phone can make without AI. */
export const MOVES = [
  {
    id: 'hem',
    label: 'จับชายเสื้อ',
    device: 'sway',
    action: 'The free hand comes up slowly, lightly takes the hem of the garment, lifts and smooths it a little to show the fabric, then relaxes back to the side while the weight shifts from one leg to the other.',
  },
  {
    id: 'closer',
    label: 'ขยับเข้าใกล้กระจก',
    device: 'closer',
    action: 'The model sways gently, then takes one small step toward the mirror so the garment fills more of the picture, and stays there, softly shifting weight.',
  },
  {
    id: 'sway',
    label: 'โยกตัวเบา ๆ',
    device: 'sway',
    action: 'The model sways gently from side to side, hips and shoulders moving a little, the garment and the hair following softly.',
  },
  {
    id: 'turn',
    label: 'หันข้างโชว์ทรง',
    device: 'turn',
    action: 'The model slowly turns about thirty degrees to one side to show the side and fit of the garment, holds for a moment, and begins to turn back.',
  },
  {
    id: 'hair',
    label: 'ปัดผม',
    device: 'sway',
    action: 'The free hand slowly brushes the hair back over one shoulder so the neckline of the garment is easy to see, then lowers again.',
  },
];

export const findMove = (id) => MOVES.find((move) => move.id === id) ?? MOVES[0];

/** What the product is worn as. The first choice lets the AI look at the photo and decide. */
export const PARTS = [
  { id: 'auto', label: 'ให้ AI ดูเอง', slot: null },
  { id: 'top', label: 'เสื้อ', slot: 'top', category: 'tops', keep: 'Keep the bottoms and shoes already worn in Picture 1.' },
  { id: 'bottom', label: 'กางเกง / กระโปรง', slot: 'bottoms', category: 'bottoms', keep: 'Keep the top already worn in Picture 1.' },
  { id: 'dress', label: 'เดรส / ทั้งชุด', slot: 'full outfit', category: 'one-pieces', keep: 'It replaces both the top and the bottoms.' },
  { id: 'extra', label: 'กระเป๋า / อื่น ๆ', slot: 'accessory', category: null, keep: 'Keep all the clothes already worn in Picture 1 and add the product naturally.' },
];

export const findPart = (id) => PARTS.find((part) => part.id === id) ?? PARTS[0];

/**
 * Pictures are sent in this order: model, products, room.
 * @param {{products: number, hasRoom: boolean, part?: string, note?: string}} job
 */
export function dressPrompt({ products, hasRoom, part = 'auto', note = '' }) {
  const { slot, keep } = findPart(part);
  const last = products + 1;
  const productPictures = products === 1 ? 'Picture 2' : `Pictures 2 ${products === 2 ? 'and' : 'to'} ${last}`;
  const room = `Picture ${last + 1}`;
  const lines = [
    `Edit Picture 1. The adult model in Picture 1 is now wearing the exact product from ${productPictures}${slot ? ` as the ${slot}` : ''}.`,
    products > 1 ? `${productPictures} show the same product from different sides or matching pieces of one outfit.` : '',
    keep ?? 'Replace only the clothing the product takes the place of and keep the rest of the outfit.',
    'Copy the product faithfully: colour, fabric, texture, neckline, sleeves, length, seams, prints and lettering stay exactly the same. If the product photo shows a box, a hanger, packaging or another person, take only the product itself.',
    'The garment fits the body naturally with realistic folds and is shown completely.',
    'Keep the same person, pose, hands, phone, hair, skin and body proportions as Picture 1. The phone still covers the face.',
    hasRoom
      ? `Place the model in the room from ${room}: use that wall, floor and light as the background, match the light on the body, and add a soft natural shadow behind.`
      : 'Keep the room, light and framing of Picture 1 unchanged.',
    'The result is one ordinary vertical 9:16 phone photo of a mirror selfie, sharp and natural, tasteful everyday fashion. No added text, logo, watermark, border or collage.',
    note ? `Extra wish from the shop owner: ${note}` : '',
  ];
  return lines.filter(Boolean).join(' ');
}

/** @param {{move?: string, note?: string}} job */
export function motionPrompt({ move = 'hem', note = '' }) {
  const action = move === 'custom' && note ? `The model does this slowly and gently: ${note}` : findMove(move).action;
  return [
    'Vertical phone video of a mirror selfie in one continuous take.',
    action,
    'The phone stays in front of the face the whole time. The camera, the room and the light stay still.',
    'All movement is small, slow, smooth and natural. The clothes keep exactly the same design, colour and print.',
    move !== 'custom' && note ? `Extra wish: ${note}` : '',
  ].filter(Boolean).join(' ');
}

export const MOTION_AVOID = 'fast movement, camera shake, zoom, scene change, cut, face reveal, phone lowered, changing clothes, changing print, extra fingers, extra limbs, distorted hands, text, watermark, second person, low quality, blurry, still picture';
