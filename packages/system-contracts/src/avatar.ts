import { z } from 'zod';

export const BOT_BACK_HAIRS = [
  'bob',
  'shortNeat',
  'shortFluffy',
  'buzzCrop',
  'wavyMedium',
  'shoulder',
  'ponytail',
  'twinBuns',
] as const;
export const BotBackHairSchema = z.enum(BOT_BACK_HAIRS);
export type BotBackHair = z.infer<typeof BotBackHairSchema>;

export const BOT_FRONT_HAIRS = [
  'straightBob',
  'centerPart',
  'airyBangs',
  'sideSweep',
  'commaBangs',
  'shortFringe',
  'sweptBack',
  'ahoge',
] as const;
export const BotFrontHairSchema = z.enum(BOT_FRONT_HAIRS);
export type BotFrontHair = z.infer<typeof BotFrontHairSchema>;

export const BOT_HAIR_COLORS = [
  'slate',
  'midnight',
  'espresso',
  'chestnut',
  'honey',
  'cobalt',
  'sage',
  'coral',
  'plum',
  'silver',
] as const;
export const BotHairColorSchema = z.enum(BOT_HAIR_COLORS);
export type BotHairColor = z.infer<typeof BotHairColorSchema>;

export const BOT_SKIN_TONES = [
  'ivory',
  'porcelain',
  'peach',
  'warmBeige',
  'tan',
  'deepBrown',
] as const;
export const BotSkinToneSchema = z.enum(BOT_SKIN_TONES);
export type BotSkinTone = z.infer<typeof BotSkinToneSchema>;

export const BOT_BLUSH_STYLES = ['soft', 'subtle', 'none'] as const;
export const BotBlushStyleSchema = z.enum(BOT_BLUSH_STYLES);
export type BotBlushStyle = z.infer<typeof BotBlushStyleSchema>;

export const BOT_EYE_STYLES = ['classic', 'bright', 'gentle', 'cool'] as const;
export const BotEyeStyleSchema = z.enum(BOT_EYE_STYLES);
export type BotEyeStyle = z.infer<typeof BotEyeStyleSchema>;

export const BOT_EYE_COLORS = [
  'navy',
  'charcoal',
  'espresso',
  'cobalt',
  'emerald',
  'amber',
  'plum',
  'rose',
  'teal',
  'slate',
] as const;
export const BotEyeColorSchema = z.enum(BOT_EYE_COLORS);
export type BotEyeColor = z.infer<typeof BotEyeColorSchema>;

export const BOT_HEADWEARS = [
  'none',
  'hardHat',
  'cap',
  'beanie',
  'beret',
  'headphones',
  'catEars',
  'bearEars',
  'waterClip',
  'ribbon',
] as const;
export const BotHeadwearSchema = z.enum(BOT_HEADWEARS);
export type BotHeadwear = z.infer<typeof BotHeadwearSchema>;

export const BOT_ACCESSORIES = [
  'none',
  'squareGlasses',
  'roundGlasses',
  'goldGlasses',
  'sunglasses',
  'earrings',
  'bandaid',
  'whiskers',
] as const;
export const BotAccessorySchema = z.enum(BOT_ACCESSORIES);
export type BotAccessory = z.infer<typeof BotAccessorySchema>;

export const BOT_BACKGROUNDS = [
  'sky',
  'mint',
  'peach',
  'lavender',
  'butter',
  'rose',
  'slate',
  'ice',
  'sage',
  'dusk',
] as const;
export const BotBackgroundSchema = z.enum(BOT_BACKGROUNDS);
export type BotBackground = z.infer<typeof BotBackgroundSchema>;

export const MonogramAvatarSpecSchema = z.object({
  kind: z.literal('monogram'),
});
export type MonogramAvatarSpec = z.infer<typeof MonogramAvatarSpecSchema>;

export const BotAvatarSpecSchema = z.object({
  kind: z.literal('bot'),
  version: z.literal(1).default(1),
  backHair: BotBackHairSchema,
  frontHair: BotFrontHairSchema,
  hairColor: BotHairColorSchema,
  skinTone: BotSkinToneSchema.default('ivory'),
  blush: BotBlushStyleSchema.default('soft'),
  eyeStyle: BotEyeStyleSchema.default('classic'),
  eyeColor: BotEyeColorSchema.default('navy'),
  headwear: BotHeadwearSchema.default('none'),
  accessory: BotAccessorySchema.default('none'),
  background: BotBackgroundSchema.default('sky'),
});
export type BotAvatarSpec = z.infer<typeof BotAvatarSpecSchema>;

export const WATERLINE_PORTRAITS = [
  'current',
  'spring',
  'summit',
  'sunset',
  'survey',
  'iris',
  'forest',
  'tide',
] as const;

const WaterlineAvatarSpecSchema = z.object({
  kind: z.literal('waterline'),
  version: z.literal(1),
  portrait: z.enum(WATERLINE_PORTRAITS),
});
export type WaterlineAvatarSpec = z.infer<typeof WaterlineAvatarSpecSchema>;

export const UserAvatarSpecSchema = z.discriminatedUnion('kind', [
  MonogramAvatarSpecSchema,
  BotAvatarSpecSchema,
  WaterlineAvatarSpecSchema,
]);
export type UserAvatarSpec = z.infer<typeof UserAvatarSpecSchema>;

export const DEFAULT_BOT_AVATAR: BotAvatarSpec = {
  kind: 'bot',
  version: 1,
  backHair: 'shortNeat',
  frontHair: 'commaBangs',
  hairColor: 'midnight',
  skinTone: 'ivory',
  blush: 'subtle',
  eyeStyle: 'classic',
  eyeColor: 'navy',
  headwear: 'none',
  accessory: 'none',
  background: 'sky',
};

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

const LEGACY_BG_MAP: Record<string, BotBackground> = {
  babyBlue: 'sky',
  coralRed: 'rose',
  darkGray: 'dusk',
  lightGray: 'slate',
  mintGreen: 'mint',
  pastelGreen: 'sage',
  peach: 'peach',
  softPink: 'lavender',
};

function mapLegacyPineconeToBot(raw: Record<string, unknown>): BotAvatarSpec {
  const hairStr = typeof raw.hair === 'string' ? raw.hair : 'default';
  const bgStr = typeof raw.background === 'string' ? raw.background : 'babyBlue';
  const h = hashSeed(hairStr);
  return {
    ...DEFAULT_BOT_AVATAR,
    backHair: BOT_BACK_HAIRS[h % BOT_BACK_HAIRS.length]!,
    frontHair: BOT_FRONT_HAIRS[(h >>> 3) % BOT_FRONT_HAIRS.length]!,
    hairColor: BOT_HAIR_COLORS[(h >>> 6) % BOT_HAIR_COLORS.length]!,
    background: LEGACY_BG_MAP[bgStr] ?? 'sky',
  };
}

/**
 * Safely parses an unknown persisted/metadata value into a valid `UserAvatarSpec`.
 * Smoothly migrates legacy persisted `pinecone` rows into a deterministic `bot` spec,
 * and returns `null` when absent or malformed so UI always falls back cleanly.
 */
export function parseUserAvatarSpec(raw: unknown): UserAvatarSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = UserAvatarSpecSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const record = raw as Record<string, unknown>;
  if (record.kind === 'pinecone') {
    return mapLegacyPineconeToBot(record);
  }
  return null;
}

/** Stable serialization key for caching rendered bot-avatar packs and textures. */
export function getBotAvatarCacheKey(spec: BotAvatarSpec): string {
  return [
    'bot',
    spec.version,
    spec.backHair,
    spec.frontHair,
    spec.hairColor,
    spec.skinTone,
    spec.blush,
    spec.eyeStyle,
    spec.eyeColor,
    spec.headwear,
    spec.accessory,
    spec.background,
  ].join(':');
}

/** Deterministic equality check for two avatar specs (treats null/undefined as monogram). */
export function isSameAvatarSpec(
  a: UserAvatarSpec | null | undefined,
  b: UserAvatarSpec | null | undefined
): boolean {
  const left: UserAvatarSpec = a ?? { kind: 'monogram' };
  const right: UserAvatarSpec = b ?? { kind: 'monogram' };
  if (left.kind !== right.kind) return false;
  if (left.kind === 'monogram' && right.kind === 'monogram') return true;
  if (left.kind === 'waterline' && right.kind === 'waterline') {
    return left.version === right.version && left.portrait === right.portrait;
  }
  if (left.kind === 'bot' && right.kind === 'bot') {
    return getBotAvatarCacheKey(left) === getBotAvatarCacheKey(right);
  }
  return false;
}
