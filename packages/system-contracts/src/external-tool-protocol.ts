import { z } from 'zod';
import { BusinessResourceRefSchema } from './business-resource.js';
import { FileRefSchema } from './files-intent.js';

export const EXTERNAL_TOOL_PROTOCOL = 'swhi.external-tool';
export const EXTERNAL_TOOL_PROTOCOL_VERSION = 1 as const;

export const ExternalToolHostKindSchema = z.enum([
  'cad',
  'wps',
  'bim',
  'gis',
  'desktop_plugin',
]);
export type ExternalToolHostKind = z.infer<typeof ExternalToolHostKindSchema>;

export const ExternalToolCapabilitySchema = z.enum([
  'files:checkout',
  'files:checkin',
  'files:submit',
  'resources:resolve',
  'resources:open',
  'context:publish',
  'events:subscribe',
]);
export type ExternalToolCapability = z.infer<typeof ExternalToolCapabilitySchema>;

export const ExternalToolHandshakeRequestSchema = z.object({
  protocol: z.literal(EXTERNAL_TOOL_PROTOCOL).default(EXTERNAL_TOOL_PROTOCOL),
  version: z.literal(EXTERNAL_TOOL_PROTOCOL_VERSION).default(EXTERNAL_TOOL_PROTOCOL_VERSION),
  hostKind: ExternalToolHostKindSchema,
  pluginId: z.string().trim().min(2).max(80),
  pluginVersion: z.string().trim().min(1).max(40),
  hostAppVersion: z.string().trim().max(80).optional(),
  machineName: z.string().trim().max(120).optional(),
  requestedCapabilities: z.array(ExternalToolCapabilitySchema).min(1).max(20),
});
export type ExternalToolHandshakeRequest = z.infer<typeof ExternalToolHandshakeRequestSchema>;

export const ExternalToolHandshakeResponseSchema = z.object({
  protocol: z.literal(EXTERNAL_TOOL_PROTOCOL),
  version: z.literal(EXTERNAL_TOOL_PROTOCOL_VERSION),
  sessionId: z.string().uuid(),
  grantedCapabilities: z.array(ExternalToolCapabilitySchema),
  expiresAt: z.string().datetime(),
  endpoints: z.object({
    filesApiBaseUrl: z.string().url(),
    collaborationApiBaseUrl: z.string().url(),
  }),
});
export type ExternalToolHandshakeResponse = z.infer<typeof ExternalToolHandshakeResponseSchema>;

export const ExternalToolDocumentIntentSchema = z.discriminatedUnion('intent', [
  z.object({
    intent: z.literal('checkout'),
    fileRef: FileRefSchema,
    projectId: z.string().trim().min(1).max(128).optional(),
    reason: z.string().trim().max(240).optional(),
  }),
  z.object({
    intent: z.literal('checkin'),
    fileRef: FileRefSchema,
    lockToken: z.string().trim().min(1).max(160),
    comment: z.string().trim().max(500).optional(),
  }),
  z.object({
    intent: z.literal('submit'),
    fileRef: FileRefSchema,
    projectId: z.string().trim().min(1).max(128),
    discipline: z.string().trim().max(80).optional(),
    summary: z.string().trim().max(500).optional(),
  }),
  z.object({
    intent: z.literal('open_resource'),
    resource: BusinessResourceRefSchema,
  }),
  z.object({
    intent: z.literal('publish_context'),
    projectId: z.string().trim().min(1).max(128).optional(),
    activeResource: BusinessResourceRefSchema,
  }),
]);
export type ExternalToolDocumentIntent = z.infer<typeof ExternalToolDocumentIntentSchema>;
