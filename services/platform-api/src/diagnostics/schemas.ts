import { z } from 'zod';

export const DiagnosticsUserSchema = z.object({
  id: z.string().min(1),
  login: z.string().min(1),
  enterpriseLogin: z.string().optional(),
  displayName: z.string().min(1),
  roles: z.array(z.string()),
  isPlatformAdmin: z.boolean(),
});

export const DiagnosticsRedeemTicketBodySchema = z.object({
  ticket: z.string().min(16).max(256),
});

export const DiagnosticsSessionAuthenticatedSchema = z.object({
  authenticated: z.literal(true),
  csrfToken: z.string().min(16),
  expiresAt: z.string(),
  user: DiagnosticsUserSchema,
  grantedCapabilities: z.array(z.string()),
  grantedPermissions: z.array(z.string()),
});

export const DiagnosticsAuthMeResponseSchema = z.union([
  DiagnosticsSessionAuthenticatedSchema,
  z.object({
    authenticated: z.literal(false),
    locked: z.boolean(),
  }),
]);

export const DiagnosticsUpstreamSummarySchema = z.object({
  configured: z.boolean(),
  pmBaseUrl: z.string().nullable(),
  systemBaseUrl: z.string().nullable(),
  resourceBaseUrl: z.string().nullable(),
  appIdConfigured: z.boolean(),
  clientIdConfigured: z.boolean(),
  requestTimeoutMs: z.number().int().nullable(),
  streamTimeoutMs: z.number().int().nullable(),
});

export const DiagnosticsGrantSummarySchema = z.object({
  appId: z.string(),
  appName: z.string(),
  enabled: z.boolean(),
  trustMode: z.string(),
  origin: z.string().nullable(),
  allowedCapabilities: z.array(z.string()),
  grantedPermissions: z.array(z.string()),
});

export const DiagnosticsProbeCatalogItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  domain: z.enum(['pm', 'system', 'resource']),
  method: z.enum(['GET', 'POST']),
  extPath: z.string(),
  upstreamPath: z.string(),
  description: z.string(),
  defaultBody: z.record(z.string(), z.unknown()).nullable(),
});

export const DiagnosticsOverviewResponseSchema = z.object({
  checkedAt: z.string(),
  user: DiagnosticsUserSchema,
  authMode: z.enum(['local', 'enterprise']),
  authRealm: z.string(),
  enterprise: z.object({
    configured: z.boolean(),
    baseUrl: z.string().nullable(),
    tenantId: z.string().nullable(),
    appIdConfigured: z.boolean(),
    hasUpstreamToken: z.boolean(),
    tokenDecryptable: z.boolean(),
    sessionExpiresAt: z.string(),
  }),
  productionDiagnostics: z.object({
    reachable: z.boolean(),
    configured: z.boolean(),
    totalBufferedTraces: z.number().int().nonnegative(),
    enterprise: DiagnosticsUpstreamSummarySchema.nullable(),
    errorMessage: z.string().nullable(),
  }),
  grants: z.array(DiagnosticsGrantSummarySchema),
  probeCatalog: z.array(DiagnosticsProbeCatalogItemSchema),
});

export const DiagnosticsCheckStageSchema = z.object({
  id: z.enum([
    'platform_session',
    'upstream_token_bridge',
    'enterprise_identity_api',
    'upstream_openapi_docs',
    'production_bff_hello',
    'production_bff_calendar',
  ]),
  label: z.string(),
  layer: z.enum([
    'platform',
    'bridge',
    'enterprise_identity',
    'upstream_docs',
    'production_bff',
  ]),
  status: z.enum(['pass', 'warn', 'fail', 'skip']),
  durationMs: z.number().int().nonnegative(),
  httpStatus: z.number().int().nullable(),
  upstreamCode: z.number().int().nullable(),
  errorCode: z.string().nullable(),
  requestId: z.string().nullable(),
  summary: z.string(),
  hint: z.string().nullable(),
  forwardedHeaderNames: z.array(z.string()),
});

export const DiagnosticsConnectivityResponseSchema = z.object({
  checkedAt: z.string(),
  overallStatus: z.enum(['healthy', 'degraded', 'broken']),
  diagnosis: z.string(),
  stages: z.array(DiagnosticsCheckStageSchema),
});

export const DiagnosticsTraceItemSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  requestId: z.string(),
  actorLogin: z.string(),
  domain: z.enum(['pm', 'system', 'resource', 'unknown']),
  method: z.string(),
  extPath: z.string(),
  upstreamPath: z.string().nullable(),
  forwardedHeaderNames: z.array(z.string()),
  appIdConfigured: z.boolean(),
  clientIdConfigured: z.boolean(),
  requestBodyBytes: z.number().int().nonnegative(),
  upstreamStatus: z.number().int().nullable(),
  upstreamCode: z.number().int().nullable(),
  statusCode: z.number().int(),
  errorCode: z.string().nullable(),
  upstreamMessage: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  outcome: z.enum(['success', 'client_error', 'upstream_error', 'timeout', 'auth_error']),
  source: z.enum(['proxy', 'probe']),
});

export const DiagnosticsTracesQuerySchema = z.object({
  scope: z.enum(['self', 'all']).default('self'),
  domain: z.enum(['pm', 'system', 'resource']).optional(),
  outcome: z
    .enum(['success', 'client_error', 'upstream_error', 'timeout', 'auth_error'])
    .optional(),
  search: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const DiagnosticsTracesResponseSchema = z.object({
  effectiveScope: z.enum(['self', 'all']),
  canViewAll: z.boolean(),
  totalBuffered: z.number().int().nonnegative(),
  upstreamConfigured: z.boolean(),
  traces: z.array(DiagnosticsTraceItemSchema),
});

export const DiagnosticsProbeRunBodySchema = z.object({
  method: z.enum(['GET', 'POST']),
  extPath: z.string().min(1).max(400),
  body: z.record(z.string(), z.unknown()).optional(),
});

export const DiagnosticsProbeRunResponseSchema = z.object({
  requestId: z.string(),
  ok: z.boolean(),
  domain: z.enum(['pm', 'system', 'resource', 'unknown']),
  method: z.string(),
  extPath: z.string(),
  upstreamPath: z.string().nullable(),
  forwardedHeaderNames: z.array(z.string()),
  appIdConfigured: z.boolean(),
  clientIdConfigured: z.boolean(),
  upstreamStatus: z.number().int().nullable(),
  upstreamCode: z.number().int().nullable(),
  statusCode: z.number().int(),
  errorCode: z.string().nullable(),
  upstreamMessage: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  responsePreview: z.string().nullable(),
});
