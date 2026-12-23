import type {
  BotAccessory,
  BotAvatarSpec,
  BotBackHair,
  BotBackground,
  BotBlushStyle,
  BotEyeColor,
  BotEyeStyle,
  BotFrontHair,
  BotHairColor,
  BotHeadwear,
  BotSkinTone,
} from '@swhi/system-contracts';
import type { BotAvatarRig } from '../vendor/bot-avatar-core';

export type BotPartTag = 'male' | 'female' | 'unisex' | 'cute';

export interface BotOptionMeta<T extends string = string> {
  id: T;
  label: string;
  tag?: BotPartTag;
  hex?: string;
  shadowHex?: string;
}

export interface BotAvatarPreset {
  id: string;
  label: string;
  tag: BotPartTag;
  spec: BotAvatarSpec;
}

export const BOT_BACK_HAIR_OPTIONS: readonly BotOptionMeta<BotBackHair>[] = [
  { id: 'shortNeat', label: '利落短发', tag: 'male' },
  { id: 'shortFluffy', label: '蓬松短碎', tag: 'male' },
  { id: 'buzzCrop', label: '干练寸头', tag: 'male' },
  { id: 'wavyMedium', label: '文艺微卷', tag: 'unisex' },
  { id: 'bob', label: '经典波波', tag: 'female' },
  { id: 'shoulder', label: '清爽齐肩', tag: 'female' },
  { id: 'ponytail', label: '元气高马尾', tag: 'female' },
  { id: 'twinBuns', label: '俏皮双丸子', tag: 'cute' },
];

export const BOT_FRONT_HAIR_OPTIONS: readonly BotOptionMeta<BotFrontHair>[] = [
  { id: 'commaBangs', label: '逗号刘海', tag: 'male' },
  { id: 'shortFringe', label: '短碎刘海', tag: 'male' },
  { id: 'sweptBack', label: '露额背头', tag: 'male' },
  { id: 'ahoge', label: '活力呆毛', tag: 'cute' },
  { id: 'straightBob', label: '齐刘海龙须', tag: 'female' },
  { id: 'centerPart', label: '中分八字', tag: 'unisex' },
  { id: 'airyBangs', label: '空气微卷', tag: 'female' },
  { id: 'sideSweep', label: '斜分轻熟', tag: 'female' },
];

export const BOT_HAIR_COLOR_OPTIONS: readonly BotOptionMeta<BotHairColor>[] = [
  { id: 'midnight', label: '曜石黑', hex: '#2B3240', shadowHex: '#1A1F29' },
  { id: 'espresso', label: '深咖棕', hex: '#4B362A', shadowHex: '#312119' },
  { id: 'chestnut', label: '栗子暖棕', hex: '#7C4F38', shadowHex: '#573423' },
  { id: 'slate', label: '青石冷灰', hex: '#6E7A8A', shadowHex: '#4A5568' },
  { id: 'cobalt', label: '水脉深蓝', hex: '#385C9C', shadowHex: '#253F70' },
  { id: 'honey', label: '暖茶浅金', hex: '#B98A4E', shadowHex: '#8E6431' },
  { id: 'sage', label: '松雾青绿', hex: '#4F7A70', shadowHex: '#35564F' },
  { id: 'coral', label: '绯樱橘粉', hex: '#C6676D', shadowHex: '#96474D' },
  { id: 'plum', label: '星夜暮紫', hex: '#68558A', shadowHex: '#493966' },
  { id: 'silver', label: '霜月银灰', hex: '#A4AEBD', shadowHex: '#7B8596' },
];

export const BOT_SKIN_TONE_OPTIONS: readonly BotOptionMeta<BotSkinTone>[] = [
  { id: 'porcelain', label: '瓷白', hex: '#FFF5EB' },
  { id: 'ivory', label: '暖象牙', hex: '#FBF2E6' },
  { id: 'peach', label: '粉桃肌', hex: '#F9E6D8' },
  { id: 'warmBeige', label: '自然米', hex: '#F0D5BC' },
  { id: 'tan', label: '暖麦色', hex: '#DCBA98' },
  { id: 'deepBrown', label: '深棕肌', hex: '#B48867' },
];

export const BOT_BLUSH_OPTIONS: readonly BotOptionMeta<BotBlushStyle>[] = [
  { id: 'soft', label: '柔粉腮红', tag: 'female' },
  { id: 'subtle', label: '淡暖元气', tag: 'unisex' },
  { id: 'none', label: '无腮红', tag: 'male' },
];

export const BOT_EYE_STYLE_OPTIONS: readonly BotOptionMeta<BotEyeStyle>[] = [
  { id: 'classic', label: '经典椭圆', tag: 'unisex' },
  { id: 'cool', label: '沉稳窄眼', tag: 'male' },
  { id: 'bright', label: '元气大眼', tag: 'female' },
  { id: 'gentle', label: '软萌豆眼', tag: 'cute' },
];

export const BOT_EYE_COLOR_OPTIONS: readonly BotOptionMeta<BotEyeColor>[] = [
  { id: 'navy', label: '深海蓝', hex: '#26354D' },
  { id: 'charcoal', label: '墨曜黑', hex: '#1F242D' },
  { id: 'espresso', label: '焦糖棕', hex: '#4D3224' },
  { id: 'cobalt', label: '晴空蓝', hex: '#2858A8' },
  { id: 'emerald', label: '青松绿', hex: '#256B5B' },
  { id: 'amber', label: '琥珀金', hex: '#946122' },
  { id: 'plum', label: '葡萄紫', hex: '#593B7D' },
  { id: 'rose', label: '莓果红', hex: '#8F3A4D' },
  { id: 'teal', label: '碧潭青', hex: '#1E6478' },
  { id: 'slate', label: '冷岩灰', hex: '#4C566A' },
];

export const BOT_HEADWEAR_OPTIONS: readonly BotOptionMeta<BotHeadwear>[] = [
  { id: 'none', label: '无头饰', tag: 'unisex' },
  { id: 'hardHat', label: '工程安全帽', tag: 'unisex' },
  { id: 'cap', label: '藏青鸭舌帽', tag: 'male' },
  { id: 'beanie', label: '青灰针织帽', tag: 'male' },
  { id: 'headphones', label: '头戴耳机', tag: 'unisex' },
  { id: 'beret', label: '砖红贝雷帽', tag: 'female' },
  { id: 'waterClip', label: '水滴发卡', tag: 'female' },
  { id: 'ribbon', label: '蝴蝶结发带', tag: 'female' },
  { id: 'catEars', label: '软萌猫耳', tag: 'cute' },
  { id: 'bearEars', label: '呆萌熊耳', tag: 'cute' },
];

export const BOT_ACCESSORY_OPTIONS: readonly BotOptionMeta<BotAccessory>[] = [
  { id: 'none', label: '无配饰', tag: 'unisex' },
  { id: 'squareGlasses', label: '商务黑框镜', tag: 'male' },
  { id: 'goldGlasses', label: '金丝半框镜', tag: 'male' },
  { id: 'sunglasses', label: '酷黑墨镜', tag: 'male' },
  { id: 'roundGlasses', label: '文艺圆框镜', tag: 'unisex' },
  { id: 'earrings', label: '简约珍珠钉', tag: 'female' },
  { id: 'bandaid', label: '元气创可贴', tag: 'cute' },
  { id: 'whiskers', label: '俏皮猫胡须', tag: 'cute' },
];

export const BOT_BACKGROUND_OPTIONS: readonly BotOptionMeta<BotBackground>[] = [
  { id: 'sky', label: '晴空浅蓝', hex: '#DDF0FF' },
  { id: 'ice', label: '冰川素白', hex: '#EDF3F8' },
  { id: 'mint', label: '薄荷青绿', hex: '#D8F5EA' },
  { id: 'sage', label: '浅雾松绿', hex: '#E3EFE6' },
  { id: 'peach', label: '蜜桃暖杏', hex: '#FFE7D9' },
  { id: 'butter', label: '奶油鹅黄', hex: '#FFF4CE' },
  { id: 'rose', label: '柔雾樱粉', hex: '#FDE4EC' },
  { id: 'lavender', label: '淡紫丁香', hex: '#EAE5FF' },
  { id: 'slate', label: '极简雾灰', hex: '#E4E8EE' },
  { id: 'dusk', label: '深蓝暮色', hex: '#2A3548' },
];

export const BOT_CURATED_PRESETS: readonly BotAvatarPreset[] = [
  {
    id: 'hydro-engineer-m',
    label: '水利工长',
    tag: 'male',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'shortNeat',
      frontHair: 'shortFringe',
      hairColor: 'midnight',
      skinTone: 'warmBeige',
      blush: 'none',
      eyeStyle: 'cool',
      eyeColor: 'charcoal',
      headwear: 'hardHat',
      accessory: 'squareGlasses',
      background: 'sky',
    },
  },
  {
    id: 'hydro-designer-f',
    label: '水脉设计',
    tag: 'female',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'ponytail',
      frontHair: 'airyBangs',
      hairColor: 'cobalt',
      skinTone: 'ivory',
      blush: 'soft',
      eyeStyle: 'bright',
      eyeColor: 'cobalt',
      headwear: 'waterClip',
      accessory: 'earrings',
      background: 'ice',
    },
  },
  {
    id: 'tech-lead-m',
    label: '极客研发',
    tag: 'male',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'shortFluffy',
      frontHair: 'commaBangs',
      hairColor: 'slate',
      skinTone: 'ivory',
      blush: 'none',
      eyeStyle: 'classic',
      eyeColor: 'navy',
      headwear: 'headphones',
      accessory: 'roundGlasses',
      background: 'mint',
    },
  },
  {
    id: 'cat-sweet-f',
    label: '猫耳甜心',
    tag: 'cute',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'bob',
      frontHair: 'straightBob',
      hairColor: 'coral',
      skinTone: 'porcelain',
      blush: 'soft',
      eyeStyle: 'bright',
      eyeColor: 'rose',
      headwear: 'catEars',
      accessory: 'whiskers',
      background: 'rose',
    },
  },
  {
    id: 'executive-m',
    label: '沉稳主管',
    tag: 'male',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'buzzCrop',
      frontHair: 'sweptBack',
      hairColor: 'espresso',
      skinTone: 'warmBeige',
      blush: 'none',
      eyeStyle: 'cool',
      eyeColor: 'espresso',
      headwear: 'none',
      accessory: 'goldGlasses',
      background: 'slate',
    },
  },
  {
    id: 'art-beret-f',
    label: '文艺画师',
    tag: 'female',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'shoulder',
      frontHair: 'sideSweep',
      hairColor: 'chestnut',
      skinTone: 'peach',
      blush: 'soft',
      eyeStyle: 'classic',
      eyeColor: 'amber',
      headwear: 'beret',
      accessory: 'roundGlasses',
      background: 'peach',
    },
  },
  {
    id: 'bear-sunny-m',
    label: '熊耳暖男',
    tag: 'cute',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'wavyMedium',
      frontHair: 'centerPart',
      hairColor: 'honey',
      skinTone: 'ivory',
      blush: 'subtle',
      eyeStyle: 'gentle',
      eyeColor: 'espresso',
      headwear: 'bearEars',
      accessory: 'bandaid',
      background: 'butter',
    },
  },
  {
    id: 'street-cap-m',
    label: '外业勘测',
    tag: 'male',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'shortFluffy',
      frontHair: 'shortFringe',
      hairColor: 'midnight',
      skinTone: 'tan',
      blush: 'none',
      eyeStyle: 'cool',
      eyeColor: 'charcoal',
      headwear: 'cap',
      accessory: 'sunglasses',
      background: 'sage',
    },
  },
  {
    id: 'ribbon-buns-f',
    label: '元气双丸',
    tag: 'female',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'twinBuns',
      frontHair: 'ahoge',
      hairColor: 'plum',
      skinTone: 'porcelain',
      blush: 'soft',
      eyeStyle: 'bright',
      eyeColor: 'plum',
      headwear: 'ribbon',
      accessory: 'none',
      background: 'lavender',
    },
  },
  {
    id: 'winter-beanie-u',
    label: '青松极简',
    tag: 'unisex',
    spec: {
      kind: 'bot',
      version: 1,
      backHair: 'wavyMedium',
      frontHair: 'centerPart',
      hairColor: 'silver',
      skinTone: 'ivory',
      blush: 'subtle',
      eyeStyle: 'classic',
      eyeColor: 'teal',
      headwear: 'beanie',
      accessory: 'none',
      background: 'dusk',
    },
  },
];

export function getHairPalette(color: BotHairColor): { base: string; shadow: string } {
  const item = BOT_HAIR_COLOR_OPTIONS.find((c) => c.id === color);
  return { base: item?.hex ?? '#6E7A8A', shadow: item?.shadowHex ?? '#4A5568' };
}

export function getSkinToneHex(tone: BotSkinTone): string {
  return BOT_SKIN_TONE_OPTIONS.find((c) => c.id === tone)?.hex ?? '#FBF2E6';
}

export function getEyeColorHex(color: BotEyeColor): string {
  return BOT_EYE_COLOR_OPTIONS.find((c) => c.id === color)?.hex ?? '#26354D';
}

export function getBotBackgroundHex(bg: BotBackground): string {
  return BOT_BACKGROUND_OPTIONS.find((c) => c.id === bg)?.hex ?? '#DDF0FF';
}

const GLASSES_ACCESSORIES = new Set<BotAccessory>([
  'squareGlasses',
  'roundGlasses',
  'goldGlasses',
  'sunglasses',
]);

/** Builds a tailored 2.5D WebGL rig matched to our canonical 512x512 anchor geometry. */
export function buildBotAvatarRig(spec: BotAvatarSpec): BotAvatarRig {
  const hasGlasses = GLASSES_ACCESSORIES.has(spec.accessory);
  const isShortCrop = spec.backHair === 'buzzCrop' || spec.backHair === 'shortNeat';
  const isShortOrUpdo =
    isShortCrop ||
    spec.backHair === 'shortFluffy' ||
    spec.backHair === 'ponytail' ||
    spec.backHair === 'twinBuns';

  const bumps: Array<Record<string, unknown>> = [
    { x: 0.5, y: 0.61, rx: 0.37, ry: 0.34, depth: 0.31, power: 1, mode: 'max' },
    { x: 0.5, y: 0.71, r: 0.27, depth: 0.025, mode: 'add' },
  ];
  if (spec.backHair === 'twinBuns') {
    bumps.push(
      { x: 0.22, y: 0.28, r: 0.14, depth: 0.07, mode: 'max' },
      { x: 0.78, y: 0.28, r: 0.14, depth: 0.07, mode: 'max' }
    );
  } else if (spec.backHair === 'ponytail') {
    bumps.push({ x: 0.74, y: 0.24, r: 0.17, depth: 0.08, mode: 'max' });
  }

  // Fit skull ellipsoid strictly inside each hairstyle's contour.
  // Short & updo cuts have exposed cheeks/chin below ear level, so omitting `backShell`
  // prevents WebGL's full-ellipse back dome from protruding as a stray ring when turning.
  const head = isShortCrop
    ? { x: 0.5, y: 0.5, rx: 0.295, ry: 0.29, depth: 0.28, profile: 0.8 }
    : isShortOrUpdo
      ? { x: 0.5, y: 0.5, rx: 0.315, ry: 0.29, depth: 0.29, profile: 0.8 }
      : { x: 0.5, y: 0.52, rx: 0.34, ry: 0.295, depth: 0.3, profile: 0.8 };

  const backShell = isShortOrUpdo
    ? undefined
    : { depth: 0.28, taper: [0.58, 0.76], uv: 0.92 };

  return {
    schemaVersion: 2,
    head,
    bumps,
    outlineFill: 0,
    hairDepth: 0.055,
    backDepth: isShortOrUpdo ? -0.04 : -0.06,
    ...(backShell ? { backShell } : {}),
    locks: {
      root: hasGlasses ? 0.68 : 0.56,
      full: hasGlasses ? 0.78 : 0.7,
      x: hasGlasses ? [0.22, 0.78] : [0.33, 0.67],
      center: 0.29,
      rootBlur: 0.06,
      swing: isShortOrUpdo ? 0.16 : 0.32,
      maxSwing: 0.11,
      straighten: [0.74, 0.88, 0.025],
      width: [0.95, 0.66, 0.78],
      length: 1.02,
    },
    shade: 0.42,
    camera: 3.2,
    rest: { yaw: 0, pitch: 0 },
    idle: { yaw: 10, pitch: -6 },
    headYaw: [-18, 18],
    headPitch: [-12, 8],
    gazeYaw: [-40, 40],
    gazePitch: [-28, 28],
    eyes: {
      mode: 'sprite',
      at: [0.374, 0.624, 0.6064],
      perDeg: 0.00058,
      x: [-0.017, 0.017],
      y: [-0.012, 0.011],
    },
    reach: 1.4,
    overflow: 0.08,
  };
}

function pickRandom<T>(list: readonly T[], exclude?: T): T {
  const pool = exclude !== undefined && list.length > 1 ? list.filter((v) => v !== exclude) : list;
  return pool[Math.floor(Math.random() * pool.length)] ?? list[0]!;
}

/** Generates a cohesive, tasteful random BotAvatarSpec (optionally biased to a style tag). */
export function generateRandomBotAvatar(
  previous?: BotAvatarSpec,
  styleFilter?: 'all' | 'male' | 'female' | 'cute'
): BotAvatarSpec {
  const filterPool = <T extends string>(options: readonly BotOptionMeta<T>[]): readonly T[] => {
    if (!styleFilter || styleFilter === 'all') return options.map((o) => o.id);
    const matched = options.filter((o) => o.tag === styleFilter || o.tag === 'unisex');
    return (matched.length > 0 ? matched : options).map((o) => o.id);
  };

  const headwearPool = filterPool(BOT_HEADWEAR_OPTIONS);
  const accPool = filterPool(BOT_ACCESSORY_OPTIONS);
  const blushPool = filterPool(BOT_BLUSH_OPTIONS);

  return {
    kind: 'bot',
    version: 1,
    backHair: pickRandom(filterPool(BOT_BACK_HAIR_OPTIONS), previous?.backHair),
    frontHair: pickRandom(filterPool(BOT_FRONT_HAIR_OPTIONS), previous?.frontHair),
    hairColor: pickRandom(BOT_HAIR_COLOR_OPTIONS.map((c) => c.id), previous?.hairColor),
    skinTone: pickRandom(BOT_SKIN_TONE_OPTIONS.map((c) => c.id)),
    blush: pickRandom(blushPool),
    eyeStyle: pickRandom(filterPool(BOT_EYE_STYLE_OPTIONS)),
    eyeColor: pickRandom(BOT_EYE_COLOR_OPTIONS.map((c) => c.id)),
    headwear: Math.random() < 0.7 ? pickRandom(headwearPool) : 'none',
    accessory: Math.random() < 0.55 ? pickRandom(accPool) : 'none',
    background: pickRandom(BOT_BACKGROUND_OPTIONS.map((c) => c.id), previous?.background),
  };
}
