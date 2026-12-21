import { generateBase64 } from 'pinecone-avatars';
import {
  DEFAULT_PINECONE_AVATAR,
  PINECONE_BACKGROUNDS,
  PINECONE_EXPRESSIONS,
  PINECONE_HAIRS,
  PINECONE_TSHIRTS,
  type PineconeAvatarSpec,
  type PineconeBackground,
  type PineconeExpression,
  type PineconeHair,
  type PineconeTshirt,
} from '@swhi/system-contracts';

export interface PineconeOptionMeta<T extends string> {
  id: T;
  label: string;
  hex?: string;
}

export interface PineconeAvatarPreset {
  id: string;
  label: string;
  spec: PineconeAvatarSpec;
}

export const PINECONE_BACKGROUND_OPTIONS: readonly PineconeOptionMeta<PineconeBackground>[] = [
  { id: 'babyBlue', label: '晴空蓝', hex: '#B9E8FF' },
  { id: 'mintGreen', label: '薄荷青', hex: '#5AEAB1' },
  { id: 'pastelGreen', label: '嫩叶绿', hex: '#D7FFB8' },
  { id: 'peach', label: '暖杏橙', hex: '#FFCB80' },
  { id: 'softPink', label: '樱花粉', hex: '#FFDFE0' },
  { id: 'coralRed', label: '珊瑚红', hex: '#E56464' },
  { id: 'lightGray', label: '云雾灰', hex: '#E5E5E5' },
  { id: 'darkGray', label: '石墨灰', hex: '#4B4B4B' },
];

export const PINECONE_TSHIRT_OPTIONS: readonly PineconeOptionMeta<PineconeTshirt>[] = [
  { id: 'blue', label: '海湾蓝', hex: '#45A1CD' },
  { id: 'charcoal', label: '炭岩黑', hex: '#424242' },
  { id: 'white', label: '纯棉白', hex: '#ECF0F1' },
  { id: 'green', label: '松林绿', hex: '#79B23C' },
  { id: 'amber', label: '琥珀黄', hex: '#F3A13F' },
  { id: 'orange', label: '落日橙', hex: '#F58D3E' },
  { id: 'yellow', label: '明柠黄', hex: '#F3CC3F' },
  { id: 'raspberry', label: '莓果红', hex: '#C13C65' },
  { id: 'pink', label: '淡桃粉', hex: '#FBC8DE' },
];

export const PINECONE_EXPRESSION_OPTIONS: readonly PineconeOptionMeta<PineconeExpression>[] = [
  { id: 'happy', label: '微笑' },
  { id: 'laughing', label: '开怀' },
  { id: 'starry', label: '闪亮' },
  { id: 'focused', label: '专注' },
  { id: 'sideGlance', label: '侧目' },
  { id: 'suspicious', label: '思索' },
  { id: 'shocked', label: '惊讶' },
  { id: 'sleepy', label: '困倦' },
  { id: 'tired', label: '疲惫' },
  { id: 'worried', label: '担忧' },
  { id: 'sad', label: '低落' },
  { id: 'angry', label: '严肃' },
  { id: 'furious', label: '暴躁' },
];

export const PINECONE_HAIR_OPTIONS: readonly PineconeOptionMeta<PineconeHair>[] = [
  { id: 'shortBuzz', label: '清爽寸头' },
  { id: 'shortCurly', label: '微卷短发' },
  { id: 'sideBangs', label: '斜分刘海' },
  { id: 'bowlCut', label: '齐刘海短发' },
  { id: 'bob', label: '利落波波' },
  { id: 'bobSidePart', label: '偏分波波' },
  { id: 'wavyCenterPart', label: '中分微浪' },
  { id: 'longStraight', label: '顺滑长直' },
  { id: 'longPeak', label: '尖尾长发' },
  { id: 'messyArtistic', label: '随性纹理' },
  { id: 'curlyMessy', label: '蓬松自然卷' },
  { id: 'fullCurly', label: '丰盈卷发' },
  { id: 'curlyHeadband', label: '发带卷发' },
  { id: 'topKnot', label: '丸子束发' },
  { id: 'tinyBun', label: '迷你发髻' },
  { id: 'shortBuns', label: '俏皮双髻' },
  { id: 'spaceBuns', label: '双丸子头' },
  { id: 'asymmetricBuns', label: '不对称发髻' },
  { id: 'pigtailBuns', label: '双辫丸子' },
  { id: 'braids', label: '编织双辫' },
  { id: 'curlyPigtails', label: '卷发双马尾' },
  { id: 'curlyPuff', label: '高蓬卷发' },
  { id: 'afroPuffs', label: '双蓬蓬球' },
  { id: 'longAfro', label: '蓬松长卷' },
  { id: 'wavyPuffs', label: '波浪双蓬' },
  { id: 'bunnyEars', label: '兔耳造型' },
  { id: 'spikyEarmuffs', label: '耳罩刺猬' },
];

export const PINECONE_CURATED_PRESETS: readonly PineconeAvatarPreset[] = [
  {
    id: 'hydro-lead',
    label: '晴空工装',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'babyBlue',
      skin: 'softPeach',
      tshirt: 'blue',
      expression: 'happy',
      hair: 'shortBuzz',
    },
  },
  {
    id: 'studio-focus',
    label: '专注校审',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'lightGray',
      skin: 'softPeach',
      tshirt: 'charcoal',
      expression: 'focused',
      hair: 'sideBangs',
    },
  },
  {
    id: 'mint-design',
    label: '薄荷设计',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'mintGreen',
      skin: 'softPeach',
      tshirt: 'white',
      expression: 'laughing',
      hair: 'bobSidePart',
    },
  },
  {
    id: 'warm-collab',
    label: '暖阳协同',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'peach',
      skin: 'softPeach',
      tshirt: 'amber',
      expression: 'starry',
      hair: 'wavyCenterPart',
    },
  },
  {
    id: 'pastel-planner',
    label: '青禾统筹',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'pastelGreen',
      skin: 'softPeach',
      tshirt: 'green',
      expression: 'happy',
      hair: 'topKnot',
    },
  },
  {
    id: 'sakura-creative',
    label: '樱粉灵感',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'softPink',
      skin: 'softPeach',
      tshirt: 'raspberry',
      expression: 'laughing',
      hair: 'longStraight',
    },
  },
  {
    id: 'graphite-chief',
    label: '石墨沉稳',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'darkGray',
      skin: 'softPeach',
      tshirt: 'orange',
      expression: 'focused',
      hair: 'shortCurly',
    },
  },
  {
    id: 'coral-energy',
    label: '珊瑚活力',
    spec: {
      kind: 'pinecone',
      version: 1,
      background: 'coralRed',
      skin: 'softPeach',
      tshirt: 'yellow',
      expression: 'starry',
      hair: 'messyArtistic',
    },
  },
];

const MAX_CACHE_ENTRIES = 512;
const dataUrlCache = new Map<string, string>();

/**
 * Generates and memoizes a self-contained SVG data URL for a Pinecone avatar spec.
 * Rendering as `<img>` isolates Figma-exported SVG `<clipPath>` / `<mask>` IDs per instance
 * so dozens of avatars in chat timelines or editor pickers never collide.
 */
export function getPineconeAvatarDataUrl(spec: PineconeAvatarSpec): string {
  const key = `${spec.background}|${spec.skin}|${spec.tshirt}|${spec.expression}|${spec.hair}`;
  const cached = dataUrlCache.get(key);
  if (cached) return cached;

  const url = generateBase64(
    {
      background: spec.background,
      skin: spec.skin,
      tshirt: spec.tshirt,
      expression: spec.expression,
      hair: spec.hair,
    },
    474
  );

  if (dataUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = dataUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      dataUrlCache.delete(oldestKey);
    }
  }
  dataUrlCache.set(key, url);
  return url;
}

function pickRandom<T>(items: readonly T[], exclude?: T): T {
  if (items.length === 0) {
    throw new Error('Cannot pick from an empty array');
  }
  if (items.length === 1) return items[0]!;
  let candidate = items[Math.floor(Math.random() * items.length)]!;
  if (exclude !== undefined && candidate === exclude) {
    const nextIndex = (items.indexOf(candidate) + 1) % items.length;
    candidate = items[nextIndex]!;
  }
  return candidate;
}

export function generateRandomPineconeAvatar(previous?: PineconeAvatarSpec | null): PineconeAvatarSpec {
  const base = previous ?? DEFAULT_PINECONE_AVATAR;
  return {
    kind: 'pinecone',
    version: 1,
    background: pickRandom(PINECONE_BACKGROUNDS, base.background),
    skin: 'softPeach',
    tshirt: pickRandom(PINECONE_TSHIRTS, base.tshirt),
    expression: pickRandom(PINECONE_EXPRESSIONS, base.expression),
    hair: pickRandom(PINECONE_HAIRS, base.hair),
  };
}
