import { z } from 'zod';

export const PINECONE_BACKGROUNDS = [
  'babyBlue',
  'coralRed',
  'darkGray',
  'lightGray',
  'mintGreen',
  'pastelGreen',
  'peach',
  'softPink',
] as const;
export const PineconeBackgroundSchema = z.enum(PINECONE_BACKGROUNDS);
export type PineconeBackground = z.infer<typeof PineconeBackgroundSchema>;

export const PINECONE_SKINS = ['softPeach'] as const;
export const PineconeSkinSchema = z.enum(PINECONE_SKINS);
export type PineconeSkin = z.infer<typeof PineconeSkinSchema>;

export const PINECONE_TSHIRTS = [
  'amber',
  'blue',
  'charcoal',
  'green',
  'orange',
  'pink',
  'raspberry',
  'white',
  'yellow',
] as const;
export const PineconeTshirtSchema = z.enum(PINECONE_TSHIRTS);
export type PineconeTshirt = z.infer<typeof PineconeTshirtSchema>;

export const PINECONE_EXPRESSIONS = [
  'angry',
  'focused',
  'furious',
  'happy',
  'laughing',
  'sad',
  'shocked',
  'sideGlance',
  'sleepy',
  'starry',
  'suspicious',
  'tired',
  'worried',
] as const;
export const PineconeExpressionSchema = z.enum(PINECONE_EXPRESSIONS);
export type PineconeExpression = z.infer<typeof PineconeExpressionSchema>;

export const PINECONE_HAIRS = [
  'afroPuffs',
  'asymmetricBuns',
  'bob',
  'bobSidePart',
  'bowlCut',
  'braids',
  'bunnyEars',
  'curlyHeadband',
  'curlyMessy',
  'curlyPigtails',
  'curlyPuff',
  'fullCurly',
  'longAfro',
  'longPeak',
  'longStraight',
  'messyArtistic',
  'pigtailBuns',
  'shortBuns',
  'shortBuzz',
  'shortCurly',
  'sideBangs',
  'spaceBuns',
  'spikyEarmuffs',
  'tinyBun',
  'topKnot',
  'wavyCenterPart',
  'wavyPuffs',
] as const;
export const PineconeHairSchema = z.enum(PINECONE_HAIRS);
export type PineconeHair = z.infer<typeof PineconeHairSchema>;

export const MonogramAvatarSpecSchema = z.object({
  kind: z.literal('monogram'),
});
export type MonogramAvatarSpec = z.infer<typeof MonogramAvatarSpecSchema>;

export const PineconeAvatarSpecSchema = z.object({
  kind: z.literal('pinecone'),
  version: z.literal(1).default(1),
  background: PineconeBackgroundSchema,
  skin: PineconeSkinSchema.default('softPeach'),
  tshirt: PineconeTshirtSchema,
  expression: PineconeExpressionSchema,
  hair: PineconeHairSchema,
});
export type PineconeAvatarSpec = z.infer<typeof PineconeAvatarSpecSchema>;

export const WATERLINE_PORTRAITS = [
  'current', 'spring', 'summit', 'sunset', 'survey', 'iris', 'forest', 'tide',
] as const;

const WaterlineAvatarSpecSchema = z.object({
  kind: z.literal('waterline'),
  version: z.literal(1),
  portrait: z.enum(WATERLINE_PORTRAITS),
});
export type WaterlineAvatarSpec = z.infer<typeof WaterlineAvatarSpecSchema>;

export const UserAvatarSpecSchema = z.discriminatedUnion('kind', [
  MonogramAvatarSpecSchema,
  PineconeAvatarSpecSchema,
  WaterlineAvatarSpecSchema,
]);
export type UserAvatarSpec = z.infer<typeof UserAvatarSpecSchema>;

export const DEFAULT_PINECONE_AVATAR: PineconeAvatarSpec = {
  kind: 'pinecone',
  version: 1,
  background: 'babyBlue',
  skin: 'softPeach',
  tshirt: 'blue',
  expression: 'happy',
  hair: 'shortBuzz',
};

/**
 * Safely parses an unknown persisted/metadata value into a valid `UserAvatarSpec`.
 * Returns `null` when absent or malformed so UI always falls back to monogram cleanly.
 */
export function parseUserAvatarSpec(raw: unknown): UserAvatarSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = UserAvatarSpecSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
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
  if (left.kind === 'pinecone' && right.kind === 'pinecone') {
    return (
      left.version === right.version &&
      left.background === right.background &&
      left.skin === right.skin &&
      left.tshirt === right.tshirt &&
      left.expression === right.expression &&
      left.hair === right.hair
    );
  }
  return false;
}
