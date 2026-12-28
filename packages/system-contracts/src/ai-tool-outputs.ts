import { z } from 'zod';
import { AppAiToolIdSchema, AppAiToolKindSchema } from './ai-tool-primitives.js';
import { AppIdSchema, SafeRelativeRouteSchema } from './app.js';
import { FileRefSchema } from './files-intent.js';

/**
 * Standardized Host / Client UI actions returned by cross-app AI tools so
 * Spotlight (⌘K), Message Agent, and AI Workbench can trigger Quick Look preview,
 * file directory reveal, app deep-link navigation, or live client-side tool callbacks.
 */
export const AiClientActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('files.preview'),
    fileRef: FileRefSchema,
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('files.reveal'),
    fileRef: FileRefSchema,
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('files.open_directory'),
    locationId: z.string().trim().min(1).max(64),
    folderId: z.string().uuid().nullable().optional(),
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('app.open'),
    appId: AppIdSchema,
    route: SafeRelativeRouteSchema.optional(),
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('client.tool'),
    appId: AppIdSchema,
    toolId: AppAiToolIdSchema,
    args: z.record(z.string().max(64), z.unknown()),
    title: z.string().trim().max(120).optional(),
  }),
]);
export type AiClientAction = z.infer<typeof AiClientActionSchema>;

export const AiToolFileListItemSchema = z.object({
  nodeId: z.string().uuid(),
  name: z.string().trim().min(1).max(255),
  kind: z.enum(['file', 'folder']),
  extension: z.string().max(32).optional(),
  sizeBytes: z.number().int().min(0),
  updatedAt: z.string().max(64).optional(),
  virtualPath: z.string().max(512).optional(),
  locationId: z.string().min(1).max(64),
  locationName: z.string().max(120).optional(),
  fileRef: FileRefSchema.optional(),
});
export type AiToolFileListItem = z.infer<typeof AiToolFileListItemSchema>;

export const AiToolStatsMetricSchema = z.object({
  label: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(80),
  hint: z.string().trim().max(120).optional(),
  tone: z.enum(['neutral', 'brand', 'success', 'warning', 'danger']).optional(),
});
export type AiToolStatsMetric = z.infer<typeof AiToolStatsMetricSchema>;

export const AiToolStatsBreakdownItemSchema = z.object({
  label: z.string().trim().min(1).max(60),
  count: z.number().int().min(0),
  sizeBytes: z.number().int().min(0).optional(),
  sizeLabel: z.string().max(40).optional(),
  percent: z.number().min(0).max(100),
});
export type AiToolStatsBreakdownItem = z.infer<typeof AiToolStatsBreakdownItemSchema>;

export const AiToolMutationChangeItemSchema = z.object({
  action: z.string().trim().min(1).max(40),
  sourceLabel: z.string().trim().min(1).max(240),
  targetLabel: z.string().trim().max(240).optional(),
  detail: z.string().trim().max(240).optional(),
});
export type AiToolMutationChangeItem = z.infer<typeof AiToolMutationChangeItemSchema>;

export const AiToolResourceListItemSchema = z.object({
  id: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(200).optional(),
  badge: z.string().trim().max(48).optional(),
  statusTone: z.enum(['neutral', 'brand', 'success', 'warning', 'danger']).optional(),
  appId: AppIdSchema,
  route: SafeRelativeRouteSchema.optional(),
  fileRef: FileRefSchema.optional(),
});
export type AiToolResourceListItem = z.infer<typeof AiToolResourceListItemSchema>;

export const AiToolRichOutputSchema = z.discriminatedUnion('renderer', [
  z.object({
    renderer: z.literal('file-list'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(320).optional(),
    totalCount: z.number().int().min(0),
    items: z.array(AiToolFileListItemSchema).max(30),
    omittedPrivateCount: z.number().int().min(0).optional(),
  }),
  z.object({
    renderer: z.literal('stats'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(320).optional(),
    metrics: z.array(AiToolStatsMetricSchema).min(1).max(8),
    breakdown: z.array(AiToolStatsBreakdownItemSchema).max(12).optional(),
    topFiles: z.array(AiToolFileListItemSchema).max(8).optional(),
    scopeLabel: z.string().trim().max(160).optional(),
    completeness: z.enum(['exact', 'sampled']).optional(),
    sampledCount: z.number().int().min(0).optional(),
    totalCount: z.number().int().min(0).optional(),
    asOf: z.string().max(64).optional(),
    note: z.string().trim().max(240).optional(),
  }),
  z.object({
    renderer: z.literal('mutation-plan'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().min(1).max(400),
    appId: AppIdSchema,
    toolId: AppAiToolIdSchema,
    confirmLabel: z.string().trim().min(1).max(40).default('确认执行'),
    riskTone: z.enum(['neutral', 'warning', 'danger']).default('warning'),
    totalAffected: z.number().int().min(0),
    changes: z.array(AiToolMutationChangeItemSchema).max(40),
    commitPayload: z.record(z.string().max(64), z.unknown()).optional(),
    planToken: z.string().max(16_384).optional(),
    expiresAt: z.string().datetime().optional(),
  }),
  z.object({
    renderer: z.literal('resource-list'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(320).optional(),
    totalCount: z.number().int().min(0),
    items: z.array(AiToolResourceListItemSchema).max(30),
    omittedPrivateCount: z.number().int().min(0).optional(),
  }),
  z.object({
    renderer: z.literal('markdown'),
    title: z.string().trim().max(120).optional(),
    markdown: z.string().max(12_000),
  }),
]);
export type AiToolRichOutput = z.infer<typeof AiToolRichOutputSchema>;

export const AiPlanExecutionStatusSchema = z.enum([
  'pending_confirmation',
  'executing',
  'succeeded',
  'partially_succeeded',
  'failed',
  'unverified',
]);
export type AiPlanExecutionStatus = z.infer<typeof AiPlanExecutionStatusSchema>;

export const AiPlanExecutionRecordSchema = z.object({
  status: AiPlanExecutionStatusSchema,
  summary: z.string().trim().max(600).optional(),
  updatedAt: z.string().max(64).optional(),
});
export type AiPlanExecutionRecord = z.infer<typeof AiPlanExecutionRecordSchema>;

export const AiAgentToolStepSchema = z.object({
  callId: z.string().min(1).max(128),
  toolId: AppAiToolIdSchema,
  title: z.string().trim().min(1).max(80),
  appId: z.union([AppIdSchema, z.literal('system')]),
  appName: z.string().trim().min(1).max(80),
  kind: AppAiToolKindSchema,
  status: z.enum(['running', 'completed', 'awaiting_confirmation', 'error']),
  summary: z.string().trim().max(600).optional(),
});
export type AiAgentToolStep = z.infer<typeof AiAgentToolStepSchema>;

export const AiEvidenceCoverageSchema = z.object({
  unit: z.enum(['chars', 'sections', 'rows']).default('chars'),
  extracted: z.number().int().min(0),
  deliveredToModel: z.number().int().min(0),
  total: z.number().int().min(0),
  complete: z.boolean(),
  totalSections: z.number().int().min(0).optional(),
  deliveredSections: z.number().int().min(0).optional(),
  charOffset: z.number().int().min(0).default(0),
  nextCharOffset: z.number().int().min(0).nullable().optional(),
  truncationReason: z.string().trim().max(320).optional(),
});
export type AiEvidenceCoverage = z.infer<typeof AiEvidenceCoverageSchema>;

export const AiToolEvidenceItemSchema = z.object({
  evidenceId: z.string().trim().min(1).max(128),
  sourceType: z.enum(['file_document', 'spreadsheet', 'business_record']).default('file_document'),
  sourceId: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(200),
  versionId: z.string().trim().max(128).nullable().optional(),
  versionLabel: z.string().trim().max(80).optional(),
  sectionLabel: z.string().trim().max(200).optional(),
  sheetName: z.string().trim().max(120).optional(),
  cellRange: z.string().trim().max(80).optional(),
  content: z.string().max(32_000),
  coverage: AiEvidenceCoverageSchema,
});
export type AiToolEvidenceItem = z.infer<typeof AiToolEvidenceItemSchema>;

export const AiEvidenceReceiptSchema = AiToolEvidenceItemSchema.omit({ content: true });
export type AiEvidenceReceipt = z.infer<typeof AiEvidenceReceiptSchema>;

export const AiRuntimeBudgetSchema = z.object({
  maxModelCalls: z.number().int().min(1).max(64).default(6),
  maxToolCalls: z.number().int().min(0).max(16).default(12),
  maxMutationPlans: z.number().int().min(0).max(4).default(3),
  maxInputTokens: z.number().int().min(0).default(0),
  maxOutputTokens: z.number().int().min(16).default(4096),
  maxTotalTokens: z.number().int().min(0).default(0),
  maxEvidenceBytes: z.number().int().min(1024).default(48_000),
  deadlineMs: z.number().int().min(1000).default(120_000),
});
export type AiRuntimeBudget = z.infer<typeof AiRuntimeBudgetSchema>;
