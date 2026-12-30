import {
  FileAccessExplanationSchema,
  FileAccessTierSchema,
  FileAclActionSchema,
  FileAclPrincipalTypeSchema,
  FileGrantSchema,
  FileGrantSourceTypeSchema,
  FileGrantSubjectTypeSchema,
  FileNodeSourcesResponseSchema,
  FileResourceSecurityPolicySchema,
  FileSensitivityLevelSchema,
  ManagedStorageBackendKindSchema,
  NodeStoragePolicySchema,
  UpdateNodeStoragePolicyInputSchema,
} from '@swhi/system-contracts';
import { z } from 'zod';

export const ShareDirectoryQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
});

export const ShareDirectoryUserSchema = z.object({
  id: z.string().min(1).max(128),
  login: z.string().min(1).max(80),
  displayName: z.string().min(1).max(120),
});

export const ShareDirectoryPrincipalOptionSchema = z.object({
  subjectType: FileGrantSubjectTypeSchema,
  subjectId: z.string().min(1).max(192),
  label: z.string().min(1).max(160),
});

export const ShareGrantSchema = z.object({
  id: z.uuid(),
  login: z.string().min(1).max(192),
  sharedBy: z.string().min(1).max(120),
  sharedByDisplayName: z.string().max(120).optional(),
  createdAt: z.string().datetime(),
  active: z.boolean(),
  subjectType: FileGrantSubjectTypeSchema.default('user'),
  subjectId: z.string().min(1).max(192).optional(),
  sourceType: FileGrantSourceTypeSchema.default('share'),
  sourceId: z.string().min(1).max(192).optional(),
  versionId: z.uuid().nullable().optional(),
  accessTier: FileAccessTierSchema.default('full'),
  watermark: z.boolean().default(false),
  expiresAt: z.string().datetime().nullable().optional(),
  canRevoke: z.boolean().default(true),
});

export const NodeSharesResponseSchema = z.object({
  recipients: z.array(ShareDirectoryUserSchema),
  principals: z.array(ShareDirectoryPrincipalOptionSchema).default([]),
  grants: z.array(ShareGrantSchema),
  allGrants: z.array(FileGrantSchema).default([]),
  policy: FileResourceSecurityPolicySchema.optional(),
  canManageAllGrants: z.boolean().default(false),
});

export const GrantNodeShareBodySchema = z
  .object({
    recipientId: z.uuid().optional(),
    subjectType: FileGrantSubjectTypeSchema.optional(),
    subjectId: z.string().trim().min(1).max(192).optional(),
    permission: z.literal('read').default('read'),
    accessTier: FileAccessTierSchema.default('full'),
    pinCurrentVersion: z.boolean().default(false),
    allowReshare: z.boolean().default(false),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .refine(
    (val) => Boolean(val.recipientId) || Boolean(val.subjectType && val.subjectId),
    {
      message: 'Either recipientId or (subjectType + subjectId) must be provided',
      path: ['subjectId'],
    }
  )
  .refine(
    (val) => val.accessTier !== 'preview_only_timed' || Boolean(val.expiresAt),
    {
      message: 'expiresAt is required for preview_only_timed access tier',
      path: ['expiresAt'],
    }
  );

export const NodeShareGrantParamsSchema = z.object({
  id: z.uuid(),
  grantId: z.uuid(),
});

export const PatchNodeShareGrantBodySchema = z
  .object({
    accessTier: FileAccessTierSchema,
    allowReshare: z.boolean().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .refine(
    (val) => val.accessTier !== 'preview_only_timed' || Boolean(val.expiresAt),
    {
      message: 'expiresAt is required for preview_only_timed access tier',
      path: ['expiresAt'],
    }
  );

export const NodeAclEntryInputSchema = z.object({
  principalType: FileAclPrincipalTypeSchema,
  principalId: z.string().trim().min(1).max(192),
  effect: z.enum(['allow', 'deny']),
  actions: z.array(FileAclActionSchema).min(1).max(16),
  inherit: z.boolean().default(true),
});

export const NodeAclEntrySchema = NodeAclEntryInputSchema.extend({
  id: z.uuid(),
  nodeId: z.uuid(),
  principalLabel: z.string().max(180).optional(),
  createdByUserId: z.uuid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const GetNodeAclResponseSchema = z.object({
  nodeId: z.uuid(),
  aclInherit: z.boolean(),
  effectiveActions: z.array(FileAclActionSchema),
  entries: z.array(NodeAclEntrySchema),
  policy: FileResourceSecurityPolicySchema.optional(),
  storagePolicy: NodeStoragePolicySchema.nullable().optional(),
});

export const PutNodeAclBodySchema = z.object({
  aclInherit: z.boolean().optional(),
  entries: z.array(NodeAclEntryInputSchema).max(100),
});

export const AccessExplainQuerySchema = z.object({
  versionId: z.uuid().optional(),
});

export const PutNodeSecurityPolicyBodySchema = z.object({
  sensitivityLevel: FileSensitivityLevelSchema.optional(),
  noExternalShare: z.boolean().optional(),
  maxAccessTier: FileAccessTierSchema.optional(),
});

export const NodeSecurityPolicyResponseSchema = z.object({
  nodeId: z.uuid(),
  policy: FileResourceSecurityPolicySchema,
});

export const ActiveBackendOptionSchema = z.object({
  id: z.uuid(),
  kind: ManagedStorageBackendKindSchema,
  label: z.string(),
  bucket: z.string().nullable(),
  isDefault: z.boolean(),
});

export const NodeStoragePolicyResponseSchema = z.object({
  nodeId: z.uuid(),
  canConfigureStorage: z.boolean(),
  storagePolicy: NodeStoragePolicySchema,
  availableBackends: z.array(ActiveBackendOptionSchema).default([]),
});

export {
  FileAccessExplanationSchema,
  FileNodeSourcesResponseSchema,
  UpdateNodeStoragePolicyInputSchema,
};
