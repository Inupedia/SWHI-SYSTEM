import { z } from 'zod';
import { AppCapabilitySchema, AppIdSchema, InstanceIdSchema, SafeRelativeRouteSchema } from './app.js';
import { FontScaleSchema, SkinIdSchema } from './preferences.js';
import { ResourceRefSchema } from './resource.js';
import {
  AccentColorIdSchema,
  AppearanceSupportLevelSchema,
  CustomAccentHexSchema,
  ResolvedThemeTokensSchema,
  SurfaceMaterialSchema,
  THEME_TOKEN_VERSION,
  ThemeIdSchema,
  ThemePresetIdSchema,
} from './theme.js';

export const RPC_PROTOCOL = 'swhi.workspace' as const;
export const RPC_VERSION = 1 as const;
export const RPC_DEFAULT_TIMEOUT_MS = 10_000;
export const RPC_MAX_MESSAGE_BYTES = 64 * 1024; // 64 KiB

export const RpcErrorCodeSchema = z.enum([
  'UNAUTHORIZED',
  'CAPABILITY_DENIED',
  'INVALID_ARGUMENT',
  'UNSUPPORTED_VERSION',
  'NOT_SUPPORTED',
  'TIMEOUT',
  'DISCONNECTED',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL',
]);
export type RpcErrorCode = z.infer<typeof RpcErrorCodeSchema>;

export const RpcErrorBodySchema = z.object({
  code: RpcErrorCodeSchema,
  message: z.string().max(400),
});
export type RpcErrorBody = z.infer<typeof RpcErrorBodySchema>;

export const RpcMethodSchema = z.enum([
  'app.getBootInfo',
  'app.ready',
  'window.setTitle',
  'window.requestClose',
  'window.minimize',
  'window.focus',
  'window.setDirty',
  'theme.get',
  'notification.create',
  'context.publish',
  'session.getUserSummary',
  'session.getLaunchTicket',
  'session.getPermissions',
  'spotlight.setCommands',
  'spotlight.open',
  'spotlight.commandResult',
  'factory.refreshCatalog',
  'factory.openPreview',
  'resource.pick',
  'resource.saveAs',
  'resource.preview',
  'resource.open',
  'resource.reveal',
  'resource.addToShelf',
  /** Mediator-only: filesystem.workspace completes a Host Intent Session. */
  'resource.intent.resolve',
  'resource.intent.cancel',
]);
export type RpcMethod = z.infer<typeof RpcMethodSchema>;

export const RpcEventNameSchema = z.enum([
  'theme.changed',
  'navigation.openRoute',
  'window.closeRequested',
  'session.locked',
  'lifecycle.stateChanged',
  'spotlight.executeCommand',
  'spotlight.cancelCommand',
]);
export type RpcEventName = z.infer<typeof RpcEventNameSchema>;

export const RpcHandshakeInitSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.number().int().min(1),
  kind: z.literal('handshake:init'),
  nonce: z.string().min(16).max(128),
  sdkVersion: z.number().int().min(1),
  /** Optional document/connection identifier echoed from `handshake:ready` (omitted by legacy SDKs). */
  clientConnectionId: z.string().min(1).max(128).optional(),
});

export const RpcHandshakeAckSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('handshake:ack'),
  nonce: z.string().min(16).max(128),
  ok: z.boolean(),
  error: RpcErrorBodySchema.optional(),
  /** Optional flag indicating this SDK transport responds to Host liveness `ping` probes. */
  supportsLivenessPing: z.boolean().optional(),
});

export const RpcPingMessageSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('ping'),
  probeId: z.string().min(1).max(128),
});

export const RpcPongMessageSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('pong'),
  probeId: z.string().min(1).max(128),
});

export const RpcRequestEnvelopeSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('request'),
  requestId: z.string().min(1).max(128),
  method: RpcMethodSchema,
  payload: z.unknown().optional(),
});

export const RpcResponseOkEnvelopeSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('response'),
  requestId: z.string().min(1).max(128),
  ok: z.literal(true),
  result: z.unknown().optional(),
});

export const RpcResponseErrorEnvelopeSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('response'),
  requestId: z.string().min(1).max(128),
  ok: z.literal(false),
  error: RpcErrorBodySchema,
});

export const RpcEventEnvelopeSchema = z.object({
  protocol: z.literal(RPC_PROTOCOL),
  version: z.literal(RPC_VERSION),
  kind: z.literal('event'),
  event: RpcEventNameSchema,
  payload: z.unknown().optional(),
});

export const RpcMessageSchema = z.discriminatedUnion('kind', [
  RpcHandshakeInitSchema,
  RpcHandshakeAckSchema,
  RpcRequestEnvelopeSchema,
  RpcEventEnvelopeSchema,
]);

export const RpcPortMessageSchema = z.union([
  RpcRequestEnvelopeSchema,
  RpcResponseOkEnvelopeSchema,
  RpcResponseErrorEnvelopeSchema,
  RpcEventEnvelopeSchema,
]);

export type RpcHandshakeInit = z.infer<typeof RpcHandshakeInitSchema>;
export type RpcHandshakeAck = z.infer<typeof RpcHandshakeAckSchema>;
export type RpcRequestEnvelope = z.infer<typeof RpcRequestEnvelopeSchema>;
export type RpcResponseOkEnvelope = z.infer<typeof RpcResponseOkEnvelopeSchema>;
export type RpcResponseErrorEnvelope = z.infer<typeof RpcResponseErrorEnvelopeSchema>;
export type RpcEventEnvelope = z.infer<typeof RpcEventEnvelopeSchema>;
export type RpcPortMessage = z.infer<typeof RpcPortMessageSchema>;

// Typed method payloads
export const BootInfoSchema = z.object({
  appId: AppIdSchema,
  instanceId: InstanceIdSchema,
  sdkProtocolVersion: z.literal(RPC_VERSION),
  capabilities: z.array(AppCapabilitySchema),
  initialRoute: SafeRelativeRouteSchema,
  theme: z.enum(['light', 'dark']),
  reducedMotion: z.boolean(),
  locale: z.string().default('zh-CN'),
});
export type BootInfo = z.infer<typeof BootInfoSchema>;

export const SetTitlePayloadSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

export const SetDirtyPayloadSchema = z.object({
  dirty: z.boolean(),
  reason: z.string().trim().max(120).optional(),
});

export const SdkNotificationPayloadSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(280),
  route: SafeRelativeRouteSchema.optional(),
});

export const SdkThemePayloadSchema = z.object({
  /** Theme protocol token schema version (backward-compatible default: 1). */
  tokenVersion: z.number().int().min(1).default(THEME_TOKEN_VERSION),
  /** Monotonic host-resolved snapshot revision for deduplication & resume sync. */
  revision: z.number().int().min(1).default(1),
  /** Effective color mode resolved by Host. */
  resolvedTheme: z.enum(['light', 'dark']),
  /** Active decoupled theme package ID. */
  themeId: ThemeIdSchema.default('default'),
  /** Active theme preset ID, if any. */
  presetId: ThemePresetIdSchema.nullable().optional(),
  /** Independent accent selection ('theme' follows themeId). */
  accentColor: AccentColorIdSchema.default('theme'),
  /** Optional custom 6-digit hex accent color. */
  customAccentHex: CustomAccentHexSchema.nullable().optional(),
  /** Independent surface material mode. */
  material: SurfaceMaterialSchema.default('liquid-glass'),
  reducedMotion: z.boolean(),
  reducedTransparency: z.boolean().default(false),
  highContrast: z.boolean().default(false),
  fontScale: FontScaleSchema.default('default'),
  /** Legacy skinId kept for backward compatibility with existing apps. */
  skinId: SkinIdSchema.default('default'),
  /** Host-resolved semantic & shell `--swhi-*` tokens filtered for this app's appearance support level. */
  tokens: ResolvedThemeTokensSchema.optional(),
  /** Effective appearance support level applied by Host for this app. */
  supportLevel: AppearanceSupportLevelSchema.default('full'),
  /** Optional allow-listed legacy CSS custom properties for backward compatibility. */
  skinTokens: z.record(z.string().min(2).max(48), z.string().min(1).max(120)).optional(),
});
export type SdkThemeState = z.infer<typeof SdkThemePayloadSchema>;

export const SdkUserSummarySchema = z.object({
  id: z.string().uuid(),
  displayName: z.string().min(1).max(80),
  login: z.string().min(2).max(64),
  enterpriseLogin: z.string().min(1).max(64).optional(),
});
export type SdkUserSummary = z.infer<typeof SdkUserSummarySchema>;

export const SdkPermissionsSchema = z.array(z.string().trim().min(1).max(100));
export type SdkPermissions = z.infer<typeof SdkPermissionsSchema>;

export const NavigationOpenRouteEventSchema = z.object({
  route: SafeRelativeRouteSchema,
});

export {
  SetSpotlightCommandsPayloadSchema,
  SpotlightCommandItemSchema,
  SpotlightDraftCommandItemSchema,
  SpotlightNavigateCommandItemSchema,
  SpotlightRegisteredCommandItemSchema,
  type SetSpotlightCommandsPayload,
  type SpotlightCommandItem,
  type SpotlightCommandItemInput,
  type SpotlightDraftCommandItem,
  type SpotlightDraftCommandItemInput,
  type SpotlightNavigateCommandItem,
  type SpotlightNavigateCommandItemInput,
  type SpotlightRegisteredCommandItem,
} from './spotlight.js';

/**
 * Host-only actions exposed to the first-party `factory.workspace` app. The Host
 * re-checks the requesting app id and live grant before invoking any handler.
 */
export const FactoryPreviewOpenPayloadSchema = z
  .object({
    previewId: z.string().uuid(),
  })
  .strict();
export type FactoryPreviewOpenPayload = z.infer<typeof FactoryPreviewOpenPayloadSchema>;

export const SdkLaunchTicketSchema = z.object({
  ticket: z.string().min(32).max(128),
  appId: AppIdSchema,
  audienceOrigin: z.string().min(1).max(256),
  expiresAt: z.string().datetime(),
});
export type SdkLaunchTicket = z.infer<typeof SdkLaunchTicketSchema>;

export const LifecycleStateChangedEventSchema = z.object({
  state: z.enum(['active', 'idle']),
});
export type LifecycleStateChangedEvent = z.infer<typeof LifecycleStateChangedEventSchema>;

/** Short-lived Host Intent Session for non-singleton resource.* calls. */
export const ResourceIntentSessionSchema = z.object({
  intentSessionId: z.string().min(8).max(128),
  requestId: z.string().min(1).max(128),
  requestingAppId: AppIdSchema,
  expiresAt: z.string().datetime().optional(),
});
export type ResourceIntentSession = z.infer<typeof ResourceIntentSessionSchema>;

export const ResourcePickPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    multiple: z.boolean().default(false),
    accept: z.array(z.string().min(1).max(80)).max(32).optional(),
    startLocationId: z.string().min(1).max(80).optional(),
    allowLocalUpload: z.boolean().default(true),
  })
  .strict();
export type ResourcePickPayload = z.infer<typeof ResourcePickPayloadSchema>;

export const ResourcePickResultSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    requestId: z.string().min(1).max(128),
    resources: z.array(ResourceRefSchema).max(100),
  })
  .strict();
export type ResourcePickResult = z.infer<typeof ResourcePickResultSchema>;

export const ResourceSaveAsPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    suggestedName: z.string().trim().min(1).max(255),
    mimeType: z.string().max(160).optional(),
    startLocationId: z.string().min(1).max(80).optional(),
  })
  .strict();
export type ResourceSaveAsPayload = z.infer<typeof ResourceSaveAsPayloadSchema>;

export const ResourcePreviewPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    resource: ResourceRefSchema,
  })
  .strict();
export type ResourcePreviewPayload = z.infer<typeof ResourcePreviewPayloadSchema>;

export const ResourceOpenPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    resource: ResourceRefSchema,
  })
  .strict();
export type ResourceOpenPayload = z.infer<typeof ResourceOpenPayloadSchema>;

export const ResourceRevealPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    resource: ResourceRefSchema,
  })
  .strict();
export type ResourceRevealPayload = z.infer<typeof ResourceRevealPayloadSchema>;

export const ResourceAddToShelfPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    resources: z.array(ResourceRefSchema).min(1).max(100),
  })
  .strict();
export type ResourceAddToShelfPayload = z.infer<typeof ResourceAddToShelfPayloadSchema>;

/** filesystem.workspace → Host: complete a pending resource.pick Intent Session. */
export const ResourceIntentResolvePayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    requestId: z.string().min(1).max(128),
    resources: z.array(ResourceRefSchema).max(100),
  })
  .strict();
export type ResourceIntentResolvePayload = z.infer<typeof ResourceIntentResolvePayloadSchema>;

/** filesystem.workspace → Host: cancel a pending Intent Session (user dismiss / lock). */
export const ResourceIntentCancelPayloadSchema = z
  .object({
    intentSessionId: z.string().min(8).max(128),
    requestId: z.string().min(1).max(128),
    reason: z.string().trim().max(120).optional(),
  })
  .strict();
export type ResourceIntentCancelPayload = z.infer<typeof ResourceIntentCancelPayloadSchema>;
