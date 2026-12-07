import { z } from 'zod';

export const PlanVersionStatusSchema = z.enum([
  '草稿',
  '评审中',
  '待审批',
  '批准待发布',
  '已发布',
  '退回',
]);
export type PlanVersionStatus = z.infer<typeof PlanVersionStatusSchema>;

export const PlanDependencySchema = z.object({
  predecessorId: z.string().min(1),
  type: z.literal('FS'),
  handoffDate: z.string().min(1),
});
export type PlanDependency = z.infer<typeof PlanDependencySchema>;

export const PlanNodeSchema = z.object({
  id: z.string().min(1),
  stageId: z.string().min(1),
  parentId: z.string().nullable(),
  order: z.number().int().nonnegative(),
  title: z.string().min(1),
  discipline: z.string().min(1),
  ownerId: z.string().min(1),
  ownerName: z.string().min(1),
  isMilestone: z.boolean(),
  isWorkPackageRoot: z.boolean(),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  baselineStartDate: z.string().nullable(),
  baselineEndDate: z.string().nullable(),
  deliverable: z.string(),
  dependencies: z.array(PlanDependencySchema).default([]),
});
export type PlanNode = z.infer<typeof PlanNodeSchema>;

export const PlanVersionSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  stageId: z.string().min(1),
  versionLabel: z.string().min(1),
  status: PlanVersionStatusSchema,
  designSchemeSummary: z.string(),
  reviewScope: z.string(),
  riskAssessment: z.string(),
  signInSheetStatus: z.enum(['未上传', '已上传归档']),
  publishedAt: z.string().nullable(),
  nodes: z.array(PlanNodeSchema),
});
export type PlanVersion = z.infer<typeof PlanVersionSchema>;
