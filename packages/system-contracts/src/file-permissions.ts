import { z } from 'zod';

export const FileAclActionSchema = z.enum([
  'browse',
  'preview',
  'download',
  'upload',
  'edit',
  'delete',
  'share',
  'submit',
  'archive',
  'manage',
]);
export type FileAclAction = z.infer<typeof FileAclActionSchema>;

export const FileAclPrincipalTypeSchema = z.enum([
  'user',
  'role',
  'org_role',
  'dept',
  'dept_lead',
  'project_role',
]);
export type FileAclPrincipalType = z.infer<typeof FileAclPrincipalTypeSchema>;

export const FileGrantSubjectTypeSchema = z.enum([
  'user',
  'role',
  'org_role',
  'dept',
  'dept_lead',
  'project_role',
  'conversation',
]);
export type FileGrantSubjectType = z.infer<typeof FileGrantSubjectTypeSchema>;

export const FileSensitivityLevelSchema = z.enum(['public', 'internal', 'controlled']);
export type FileSensitivityLevel = z.infer<typeof FileSensitivityLevelSchema>;

export const FileAccessTierSchema = z.enum([
  'full',
  'download_watermarked',
  'preview_only',
  'preview_only_timed',
]);
export type FileAccessTier = z.infer<typeof FileAccessTierSchema>;

export const FileGrantSourceTypeSchema = z.enum([
  'share',
  'message',
  'submission',
  'review',
  'delivery',
]);
export type FileGrantSourceType = z.infer<typeof FileGrantSourceTypeSchema>;

export const FileResourceSecurityPolicySchema = z.object({
  sensitivityLevel: FileSensitivityLevelSchema.default('internal'),
  noExternalShare: z.boolean().default(false),
  maxAccessTier: FileAccessTierSchema.default('full'),
});
export type FileResourceSecurityPolicy = z.infer<typeof FileResourceSecurityPolicySchema>;

export const FileGrantSchema = z.object({
  id: z.uuid(),
  resourceId: z.uuid(),
  versionId: z.uuid().nullable(),
  versionNumber: z.number().int().positive().nullable().optional(),
  subjectType: FileGrantSubjectTypeSchema,
  subjectId: z.string().min(1).max(192),
  subjectLabel: z.string().max(160).optional(),
  actions: z.array(FileAclActionSchema).min(1).max(16),
  accessTier: FileAccessTierSchema,
  watermark: z.boolean(),
  sourceType: FileGrantSourceTypeSchema,
  sourceId: z.string().min(1).max(192),
  sourceSeq: z.number().int().nonnegative().nullable().optional(),
  projectId: z.string().max(128).nullable().optional(),
  grantedByUserId: z.uuid(),
  grantedByLogin: z.string().min(1).max(120),
  grantedByDisplayName: z.string().max(120).optional(),
  grantedAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable(),
  revokedAt: z.string().datetime().nullable(),
  active: z.boolean(),
});
export type FileGrant = z.infer<typeof FileGrantSchema>;

export const FileAccessViaSchema = z.object({
  path: z.enum(['ownership', 'container', 'grant', 'retention']),
  summary: z.string().min(1).max(320),
  actions: z.array(FileAclActionSchema),
  sourceType: FileGrantSourceTypeSchema.optional(),
  sourceId: z.string().max(192).optional(),
  principal: z.string().max(220).optional(),
});
export type FileAccessVia = z.infer<typeof FileAccessViaSchema>;

export const FileAccessDeniedBySchema = z.object({
  constraint: z.enum([
    'clearance',
    'project_archived',
    'external_share_blocked',
    'access_tier',
    'no_grant_or_acl',
    'chat_space_non_browsable',
    'trashed',
  ]),
  reason: z.string().min(1).max(320),
});
export type FileAccessDeniedBy = z.infer<typeof FileAccessDeniedBySchema>;

export const FileAccessExplanationSchema = z.object({
  resourceId: z.uuid(),
  versionId: z.uuid().nullable(),
  allowed: z.boolean(),
  effectiveActions: z.array(FileAclActionSchema),
  effectiveTier: FileAccessTierSchema,
  watermark: z.boolean(),
  watermarkLabel: z.string().max(240).nullable(),
  policy: FileResourceSecurityPolicySchema,
  actorClearance: FileSensitivityLevelSchema,
  via: z.array(FileAccessViaSchema),
  deniedBy: FileAccessDeniedBySchema.nullable(),
});
export type FileAccessExplanation = z.infer<typeof FileAccessExplanationSchema>;

export const FilePrincipalSyncRecordSchema = z.object({
  principalType: z.enum(['dept', 'dept_lead', 'project_role', 'conversation', 'org_role']),
  principalId: z.string().trim().min(1).max(192),
  userId: z.uuid(),
  visibleFromSeq: z.number().int().nonnegative().default(0),
  visibleUntilSeq: z.number().int().nonnegative().nullable().optional(),
  active: z.boolean().default(true),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type FilePrincipalSyncRecord = z.infer<typeof FilePrincipalSyncRecordSchema>;

export const FileDepartmentSyncRecordSchema = z.object({
  deptId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(160),
  parentId: z.string().trim().min(1).max(128).nullable().optional(),
  leaderUserIds: z.array(z.uuid()).max(32).optional(),
});
export type FileDepartmentSyncRecord = z.infer<typeof FileDepartmentSyncRecordSchema>;
