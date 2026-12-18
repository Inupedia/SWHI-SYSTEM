import { z } from 'zod';
import { AppIdSchema, MAX_WIDGET_ID_LENGTH } from './app.js';
import {
  AccentColorIdSchema,
  CustomAccentHexSchema,
  SurfaceMaterialSchema,
  ThemeIdSchema,
  ThemePresetIdSchema,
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

export const SkinIdSchema = z.enum([
  'default',
  'spring-festival',
  'mid-autumn',
  'dragon-boat',
  'national-day',
  'new-year',
]);
export type SkinId = z.infer<typeof SkinIdSchema>;

export const DockPositionSchema = z.enum(['bottom', 'left', 'right']);
export type DockPosition = z.infer<typeof DockPositionSchema>;

export const MinimizeEffectSchema = z.enum(['scale', 'genie']);
export type MinimizeEffect = z.infer<typeof MinimizeEffectSchema>;

export const WallpaperIdSchema = z.enum([
  'swhi-aurora',
  'swhi-ocean',
  'swhi-slate',
  'swhi-dusk',
  'swhi-mist',
  'swhi-spring-lantern',
  'swhi-mid-autumn-moon',
  'swhi-dragon-bamboo',
  'swhi-national-dawn',
  'swhi-new-year-aurora',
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
  /** Decoupled Theme package ID (replaces coupled holiday skinId while preserving backward compat). */
  themeId: ThemeIdSchema.default('default'),
  /** Last applied Theme Preset. Axes stay independent; a mismatch is the customized appearance state. */
  presetId: ThemePresetIdSchema.nullable().default(null),
  /** Independent accent color override ('theme' follows the active theme package). */
  accentColor: AccentColorIdSchema.default('theme'),
  /** Custom 6-digit hex accent used when accentColor === 'custom'. */
  customAccentHex: CustomAccentHexSchema.nullable().default(null),
  /** Independent surface material: Liquid Glass, Frosted, or Solid. */
  material: SurfaceMaterialSchema.default('liquid-glass'),
  fontScale: FontScaleSchema.default('default'),
  /** Legacy skinId retained for backward compatibility with older clients and stored records. */
  skinId: SkinIdSchema.default('default'),
  wallpaperId: WallpaperIdSchema.default('swhi-aurora'),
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
