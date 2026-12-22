import { z } from 'zod';
import { AppIdSchema, MAX_WIDGET_ID_LENGTH } from './app.js';
import { migrateLegacyPreferencesInput } from './preferences-migration.js';
import {
  AccentColorIdSchema,
  ControlDensitySchema,
  CustomAccentHexSchema,
  FestiveOverlayPreferenceSchema,
  SurfaceMaterialSchema,
  ThemeIdSchema,
} from './theme.js';
import {
  WidgetGridPositionSchema,
  WidgetSizeSchema,
  type WidgetGridPosition,
  type WidgetSize,
} from './widget-primitives.js';
import { WindowRestoreEntrySchema } from './window.js';

export const ThemeModeSchema = z.enum(['light', 'dark', 'system']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const FontScaleSchema = z.enum(['compact', 'default', 'large']);
export type FontScale = z.infer<typeof FontScaleSchema>;

export const DockPositionSchema = z.enum(['bottom', 'left', 'right']);
export type DockPosition = z.infer<typeof DockPositionSchema>;

export const MinimizeEffectSchema = z.enum(['scale', 'genie']);
export type MinimizeEffect = z.infer<typeof MinimizeEffectSchema>;

export const WallpaperIdSchema = z.enum([
  'wp-jingwei',
  'wp-xuanzhi',
  'wp-graphite',
  'wp-qingshan',
  'wp-command',
  'wp-vector-contour',
  'wp-vector-prism',
  'wp-vector-horizon',
]);
export type WallpaperId = z.infer<typeof WallpaperIdSchema>;

export { WidgetGridPositionSchema, WidgetSizeSchema, type WidgetGridPosition, type WidgetSize };

export const WidgetLayoutItemSchema = z.object({
  instanceId: z.string().min(2).max(64),
  widgetId: z.string().min(2).max(MAX_WIDGET_ID_LENGTH),
  size: WidgetSizeSchema.default('sm'),
  order: z.number().int().min(0).max(50).default(0),
  position: WidgetGridPositionSchema.optional(),
  config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});
export type WidgetLayoutItem = z.infer<typeof WidgetLayoutItemSchema>;

export const UserPreferencesSchema = z.object({
  theme: ThemeModeSchema.default('dark'),
  /** Theme System v2 visual language package ID (`jingwei`, `xuanzhi`, `graphite`, `qingshan`, `command`). */
  themeId: ThemeIdSchema.default('jingwei'),
  /** Independent accent color override ('theme' follows the active theme package). */
  accentColor: AccentColorIdSchema.default('theme'),
  /** Custom 6-digit hex accent used when accentColor === 'custom'. */
  customAccentHex: CustomAccentHexSchema.nullable().default(null),
  /** Independent surface material: Liquid Glass, Frosted, or Solid. */
  material: SurfaceMaterialSchema.default('liquid-glass'),
  /** Control & surface density tier (defaults to theme personality, user-overridable). */
  density: ControlDensitySchema.default('regular'),
  fontScale: FontScaleSchema.default('default'),
  wallpaperId: WallpaperIdSchema.default('wp-jingwei'),
  /** Calendar-driven or user-controlled festive atmosphere overlay layered over any base theme. */
  festiveOverlay: FestiveOverlayPreferenceSchema.prefault({}),
  dock: z
    .object({
      pinnedAppIds: z.array(AppIdSchema).max(24).default([]),
      iconSize: z.number().int().min(44).max(76).default(56),
      magnification: z.boolean().default(true),
      autoHide: z.boolean().default(false),
      position: DockPositionSchema.default('bottom'),
      minimizeEffect: MinimizeEffectSchema.default('scale'),
    })
    .prefault({}),
  launchpad: z
    .object({
      appOrder: z.array(AppIdSchema).max(100).default([]),
    })
    .prefault({}),
  widgets: z
    .object({
      items: z.array(WidgetLayoutItemSchema).max(24).default([
        {
          instanceId: 'w-clock',
          widgetId: 'system.clock',
          size: 'sm',
          order: 0,
          position: { x: 0, y: 0 },
          config: {},
        },
        {
          instanceId: 'w-calendar',
          widgetId: 'system.calendar',
          size: 'sm',
          order: 1,
          position: { x: 1, y: 0 },
          config: {},
        },
      ]),
    })
    .prefault({}),
  accessibility: z
    .object({
      reduceMotion: z.boolean().default(false),
      reduceTransparency: z.boolean().default(false),
      highContrast: z.boolean().default(false),
    })
    .prefault({}),
  windowRestore: z.array(WindowRestoreEntrySchema).max(12).default([]),
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export const DEFAULT_USER_PREFERENCES: UserPreferences = UserPreferencesSchema.parse({});

/**
 * Parses stored or remote user preferences, applying one-time migration for legacy v1 IDs
 * before falling back to `DEFAULT_USER_PREFERENCES` on malformed input.
 */
export function parseUserPreferencesWithMigration(raw: unknown): UserPreferences {
  const migrated = migrateLegacyPreferencesInput(raw);
  return UserPreferencesSchema.catch(DEFAULT_USER_PREFERENCES).parse(migrated);
}

export const UserPreferencesEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().min(1),
  preferences: UserPreferencesSchema,
  updatedAt: z.string().datetime(),
});
export type UserPreferencesEnvelope = z.infer<typeof UserPreferencesEnvelopeSchema>;

export const UpdatePreferencesRequestSchema = z.object({
  expectedRevision: z.number().int().min(1),
  preferences: UserPreferencesSchema,
});
export type UpdatePreferencesRequest = z.infer<typeof UpdatePreferencesRequestSchema>;
