import { z } from 'zod';

export const ProjectStageTypeSchema = z.enum([
  '项目建议书',
  '可行性研究',
  '初步设计',
  '施工图设计',
  '专项设计',
]);
export type ProjectStageType = z.infer<typeof ProjectStageTypeSchema>;

export const ProjectHealthSchema = z.enum(['正常推进', '需关注', '进度预警', '已关闭']);
export type ProjectHealth = z.infer<typeof ProjectHealthSchema>;

export const ProjectMilestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  targetDate: z.string().min(1),
  discipline: z.string().min(1),
  status: z.enum(['已完成', '进行中', '待开始', '逾期预警']),
  baselineVersion: z.string().min(1),
});
export type ProjectMilestone = z.infer<typeof ProjectMilestoneSchema>;

export const ProjectStageSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  stageType: ProjectStageTypeSchema,
  stageName: z.string().min(1),
  status: z.enum(['策划中', '执行中', '交付中', '已关闭']),
  plannedStart: z.string().min(1),
  plannedEnd: z.string().min(1),
  baselineLocked: z.boolean(),
  publishedPlanVersion: z.string().nullable(),
  approvedHours: z.number().nonnegative(),
  reportedPhysicalProgress: z.number().min(0).max(100).nullable(),
  disciplines: z.array(z.string()),
  milestones: z.array(ProjectMilestoneSchema),
});
export type ProjectStage = z.infer<typeof ProjectStageSchema>;

export const ProjectRecordSchema = z.object({
  id: z.string().min(1),
  projectCode: z.string().min(1),
  name: z.string().min(1),
  projectType: z.string().min(1),
  region: z.string().min(1),
  basin: z.string().min(1),
  chiefDesignerId: z.string().min(1),
  chiefDesignerName: z.string().min(1),
  deputyChiefName: z.string().nullable(),
  contractRef: z.string().min(1),
  customerName: z.string().min(1),
  sourceSystem: z.string().min(1),
  health: ProjectHealthSchema,
  favorite: z.boolean(),
  recentAccessedAt: z.string().nullable(),
  updatedAt: z.string().min(1),
  engineeringTraits: z.string(),
  activeLeafTaskCount: z.number().int().nonnegative(),
  completedLeafTaskCount: z.number().int().nonnegative(),
  terminatedLeafTaskCount: z.number().int().nonnegative(),
  nearestMilestone: z.object({ title: z.string(), targetDate: z.string() }).nullable(),
  stages: z.array(ProjectStageSchema).min(1),
});
export type ProjectRecord = z.infer<typeof ProjectRecordSchema>;
