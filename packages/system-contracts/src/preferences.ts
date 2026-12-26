import { z } from 'zod';
import { AppIdSchema, MAX_WIDGET_ID_LENGTH } from './app.js';
import { migrateLegacyPreferencesInput } from './preferences-migration.js';
import {
  AccentColorIdSchema,
  ControlDensitySchema,
  CustomAccentHexSchema,
  SurfaceMaterialSchema,
  ThemeIdSchema,
  ThemeImmersionPreferencesSchema,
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

export const WindowPreferencesSchema = z.object({
  edgeSnap: z.boolean().default(true),
  tileGap: z.boolean().default(true),
});
export type WindowPreferences = z.infer<typeof WindowPreferencesSchema>;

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
  /** Theme System v3 theme ID (`default` native macOS 26, plus optional themed skins `panda`, `tianyuan`, `jiangtun`, `cyber-cat`, `red-panda`). */
  themeId: ThemeIdSchema.default('default'),
  /** Independent accent color override ('theme' follows the active theme package). */
  accentColor: AccentColorIdSchema.default('theme'),
  /** Custom 6-digit hex accent used when accentColor === 'custom'. */
  customAccentHex: CustomAccentHexSchema.nullable().default(null),
  /** Independent surface material: Liquid Glass, Frosted, or Solid. */
  material: SurfaceMaterialSchema.default('liquid-glass'),
  /** Control & surface density tier (defaults to theme personality, user-overridable). */
  density: ControlDensitySchema.default('regular'),
  fontScale: FontScaleSchema.default('default'),
  /** Granular themed-skin toggles (shell interaction accents, hardware cursor, chat emojis). */
  immersion: ThemeImmersionPreferencesSchema.prefault({}),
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
  windows: WindowPreferencesSchema.prefault({}),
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
 * Parses a potentially legacy (v1/v2) preferences payload into a validated v3 UserPreferences object.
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
