import { z } from 'zod';
import { AiCallerIdSchema } from './ai-models.js';
import { AppAiToolIdSchema } from './ai-tool-primitives.js';

export const AiGovernanceScopeSchema = z.enum(['org', 'personal']);
export type AiGovernanceScope = z.infer<typeof AiGovernanceScopeSchema>;

export const AiPublishStatusSchema = z.enum(['draft', 'pending_review', 'published']);
export type AiPublishStatus = z.infer<typeof AiPublishStatusSchema>;

export const AiSkillSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{1,63}$/);

export const AiSkillReferenceFileSchema = z.object({
  path: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/)
    .refine((p) => !p.includes('..'), 'Reference path must not contain ".."'),
  content: z.string().max(64_000),
});
export type AiSkillReferenceFile = z.infer<typeof AiSkillReferenceFileSchema>;

export const AiSkillDefinitionSchema = z.object({
  id: z.string().uuid(),
  slug: AiSkillSlugSchema,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(240),
  scope: AiGovernanceScopeSchema.default('org'),
  ownerUserId: z.string().max(64).nullable().default(null),
  ownerLogin: z.string().max(120).nullable().default(null),
  publishStatus: AiPublishStatusSchema.default('published'),
  declaredTools: z.array(AppAiToolIdSchema).max(48).default([]),
  instructionsMarkdown: z.string().trim().min(1).max(64_000),
  references: z.array(AiSkillReferenceFileSchema).max(16).default([]),
  currentVersion: z.number().int().min(1).default(1),
  contentSha256: z.string().max(64).default(''),
  enabled: z.boolean().default(true),
  builtIn: z.boolean().default(false),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AiSkillDefinition = z.infer<typeof AiSkillDefinitionSchema>;

export const AiSkillSummarySchema = AiSkillDefinitionSchema.omit({
  instructionsMarkdown: true,
  references: true,
}).extend({
  referencePaths: z.array(z.string().max(120)).max(16).default([]),
});
export type AiSkillSummary = z.infer<typeof AiSkillSummarySchema>;

export const AiSkillsListResponseSchema = z.object({
  items: z.array(AiSkillSummarySchema),
});
export type AiSkillsListResponse = z.infer<typeof AiSkillsListResponseSchema>;

export const AiUpsertSkillSchema = z
  .object({
    slug: AiSkillSlugSchema,
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(240),
    declaredTools: z.array(AppAiToolIdSchema).max(48).default([]),
    instructionsMarkdown: z.string().trim().min(1).max(64_000),
    references: z.array(AiSkillReferenceFileSchema).max(16).default([]),
    enabled: z.boolean().default(true),
    publishStatus: AiPublishStatusSchema.optional(),
  })
  .strict();
export type AiUpsertSkill = z.infer<typeof AiUpsertSkillSchema>;

export const AiImportSkillMarkdownSchema = z
  .object({
    skillMarkdown: z.string().trim().min(10).max(96_000),
    slugOverride: AiSkillSlugSchema.optional(),
    nameOverride: z.string().trim().min(1).max(80).optional(),
    references: z.array(AiSkillReferenceFileSchema).max(16).default([]),
    enabled: z.boolean().default(true),
  })
  .strict();
export type AiImportSkillMarkdown = z.infer<typeof AiImportSkillMarkdownSchema>;

export const AiExportSkillMarkdownResponseSchema = z.object({
  slug: AiSkillSlugSchema,
  filename: z.string().min(1).max(120),
  skillMarkdown: z.string(),
  references: z.array(AiSkillReferenceFileSchema),
  version: z.number().int().min(1),
  contentSha256: z.string(),
});
export type AiExportSkillMarkdownResponse = z.infer<typeof AiExportSkillMarkdownResponseSchema>;

export const AiVersionSnapshotItemSchema = z.object({
  version: z.number().int().min(1),
  contentSha256: z.string().max(64),
  summary: z.string().max(240),
  createdByLogin: z.string().max(120).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AiVersionSnapshotItem = z.infer<typeof AiVersionSnapshotItemSchema>;

export const AiRollbackVersionRequestSchema = z
  .object({
    targetVersion: z.number().int().min(1),
  })
  .strict();
export type AiRollbackVersionRequest = z.infer<typeof AiRollbackVersionRequestSchema>;

export const AiPromotionDecisionRequestSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    note: z.string().trim().max(240).optional(),
  })
  .strict();
export type AiPromotionDecisionRequest = z.infer<typeof AiPromotionDecisionRequestSchema>;

export const AiBlockedSkillToolItemSchema = z.object({
  toolId: AppAiToolIdSchema,
  declaredBySkills: z.array(AiSkillSlugSchema),
  reason: z.string().max(240),
});
export type AiBlockedSkillToolItem = z.infer<typeof AiBlockedSkillToolItemSchema>;

export const AiEffectivePermissionPreviewRequestSchema = z
  .object({
    scope: AiGovernanceScopeSchema.default('org'),
    publishStatus: AiPublishStatusSchema.default('published'),
    allowedAppIds: z.array(AiCallerIdSchema).max(16).default([]),
    toolPolicy: z.enum(['all_authorized', 'allowlist', 'none']).default('all_authorized'),
    allowedToolIds: z.array(AppAiToolIdSchema).max(48).default([]),
    skillSlugs: z.array(AiSkillSlugSchema).max(24).default([]),
    audienceMode: z.enum(['private', 'shared']).default('private'),
    parentAllowedToolIds: z.array(AppAiToolIdSchema).max(48).optional(),
  })
  .strict();
export type AiEffectivePermissionPreviewRequest = z.infer<
  typeof AiEffectivePermissionPreviewRequestSchema
>;

export const AiEffectivePermissionPreviewResponseSchema = z.object({
  effectiveAppIds: z.array(AiCallerIdSchema),
  disabledRequestedAppIds: z.array(AiCallerIdSchema),
  authorizationCeilingToolIds: z.array(AppAiToolIdSchema),
  baseActiveToolIds: z.array(AppAiToolIdSchema),
  skillActivatedToolIds: z.array(AppAiToolIdSchema),
  blockedSkillTools: z.array(AiBlockedSkillToolItemSchema),
  personalSkillSlugs: z.array(AiSkillSlugSchema),
  groupChatEligible: z.boolean(),
  groupChatIneligibleReason: z.string().max(240).nullable(),
});
export type AiEffectivePermissionPreviewResponse = z.infer<
  typeof AiEffectivePermissionPreviewResponseSchema
>;

export const AiAgentDraftTrialInputSchema = z
  .object({
    slug: AiSkillSlugSchema.optional(),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(240).default(''),
    category: z.enum(['general', 'engineering', 'project', 'document']).default('engineering'),
    role: z.enum(['chat', 'reasoning', 'vision', 'structured']).default('chat'),
    scope: AiGovernanceScopeSchema.default('personal'),
    publishStatus: AiPublishStatusSchema.default('draft'),
    systemPrompt: z.string().trim().min(1).max(16_000),
    allowedAppIds: z.array(AiCallerIdSchema).max(16).default(['ai.workspace']),
    toolPolicy: z.enum(['all_authorized', 'allowlist', 'none']).default('allowlist'),
    allowedToolIds: z.array(AppAiToolIdSchema).max(48).default([]),
    skillSlugs: z.array(AiSkillSlugSchema).max(24).default([]),
  })
  .strict();
export type AiAgentDraftTrialInput = z.infer<typeof AiAgentDraftTrialInputSchema>;

export const AiAgentDraftTrialDiagnosticsSchema = z.object({
  versionTag: z.string().min(1).max(80),
  savedVersion: z.number().int().min(1).nullable(),
  isUnsavedDraft: z.boolean(),
  contentSha256: z.string().min(8).max(64),
  model: z.string().min(1).max(160),
  role: z.enum(['chat', 'reasoning', 'vision', 'structured']),
  mountedSkills: z.array(
    z.object({
      slug: AiSkillSlugSchema,
      name: z.string().max(80),
      version: z.number().int().min(1),
    })
  ),
  activatedSkillSlugs: z.array(AiSkillSlugSchema),
  authorizationCeilingToolIds: z.array(AppAiToolIdSchema),
  calledToolIds: z.array(z.string().max(120)),
  blockedSkillTools: z.array(AiBlockedSkillToolItemSchema),
});
export type AiAgentDraftTrialDiagnostics = z.infer<typeof AiAgentDraftTrialDiagnosticsSchema>;
