import { z } from 'zod';
import { AppIdSchema, InstanceIdSchema, SafeRelativeRouteSchema } from './app.js';

export const WindowIdSchema = z.string().min(4).max(128);
export type WindowId = z.infer<typeof WindowIdSchema>;

export const WindowModeSchema = z.enum(['normal', 'maximized', 'minimized']);
export type WindowMode = z.infer<typeof WindowModeSchema>;

export const WindowSnapZoneSchema = z.enum([
  'left',
  'right',
  'top',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]);
export type WindowSnapZone = z.infer<typeof WindowSnapZoneSchema>;

export const WindowStatusSchema = z.enum(['loading', 'ready', 'failed']);
export type WindowStatus = z.infer<typeof WindowStatusSchema>;

export const AppRuntimeStateSchema = z.enum(['active', 'idle', 'unloaded']);
export type AppRuntimeState = z.infer<typeof AppRuntimeStateSchema>;

export const WindowBoundsSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
});
export type WindowBounds = z.infer<typeof WindowBoundsSchema>;

export const WorkAreaSchema = z.object({
  x: z.number().finite().default(0),
  y: z.number().finite().default(28),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  tileGap: z.number().int().min(0).max(24).optional(),
});
export type WorkArea = z.infer<typeof WorkAreaSchema>;

export const WindowInstanceSchema = z.object({
  id: WindowIdSchema,
  instanceId: InstanceIdSchema,
  appId: AppIdSchema,
  title: z.string().max(120),
  mode: WindowModeSchema,
  snapZone: WindowSnapZoneSchema.optional(),
  bounds: WindowBoundsSchema,
  restoreBounds: WindowBoundsSchema.optional(),
  restoreMode: z.enum(['normal', 'maximized']).optional(),
  minWidth: z.number().int().min(200),
  minHeight: z.number().int().min(160),
  resizable: z.boolean().default(true),
  maximizable: z.boolean().default(true),
  zIndex: z.number().int().min(1),
  status: WindowStatusSchema,
  runtimeState: AppRuntimeStateSchema.default('active'),
  dirty: z.boolean().default(false),
  route: SafeRelativeRouteSchema.default('/'),
  /** Monotonic per-window mount version incremented on retry/resume from unloaded for single-GET remounts. */
  mountVersion: z.number().int().min(0).optional(),
  errorMessage: z.string().optional(),
});
export type WindowInstance = z.infer<typeof WindowInstanceSchema>;

export const WindowRestoreEntrySchema = z.object({
  appId: AppIdSchema,
  route: SafeRelativeRouteSchema.default('/'),
  bounds: WindowBoundsSchema,
  mode: z.enum(['normal', 'maximized']).default('normal'),
  snapZone: WindowSnapZoneSchema.optional(),
  restoreBounds: WindowBoundsSchema.optional(),
});
export type WindowRestoreEntry = z.infer<typeof WindowRestoreEntrySchema>;
