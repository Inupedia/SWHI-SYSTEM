import { PlanNodeSchema } from '@swhi/production-domain';
import {
  ApiErrorEnvelopeSchema,
  TodoItemSchema,
  WidgetInstanceConfigSchema,
  WidgetMetricDataSchema,
  WidgetProgressDataSchema,
} from '@swhi/system-contracts';
import { z } from 'zod';

export {
  ApiErrorEnvelopeSchema,
  TodoItemSchema,
  WidgetInstanceConfigSchema,
  WidgetMetricDataSchema,
  WidgetProgressDataSchema,
};

export const HealthLiveResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('production-api'),
  timestamp: z.string().datetime(),
});

export const HealthDegradedResponseSchema = z.object({
  status: z.literal('degraded'),
  service: z.literal('production-api'),
});

export const BusinessUserSchema = z.object({
  id: z.string().uuid(),
  login: z.string().min(1).max(64),
  displayName: z.string().min(1).max(80),
  roles: z.array(z.string()),
});

export const RedeemTicketBodySchema = z.object({
  ticket: z.string().min(32).max(128),
});

export const AuthMeQuerySchema = z.object({
  forceVerify: z.enum(['0', '1', 'false', 'true']).optional(),
});

export const AuthSessionAuthenticatedResponseSchema = z.object({
  authenticated: z.literal(true),
  user: BusinessUserSchema,
  businessSessionId: z.string().uuid(),
  grantedCapabilities: z.array(z.string()),
  sessionExpiresAt: z.string().datetime(),
  csrfToken: z.string().min(16),
});

export const AuthSessionUnauthenticatedResponseSchema = z.object({
  authenticated: z.literal(false),
  user: z.null(),
});

export const AuthMeResponseSchema = z.discriminatedUnion('authenticated', [
  AuthSessionAuthenticatedResponseSchema,
  AuthSessionUnauthenticatedResponseSchema,
]);

export const LogoutResponseSchema = z.object({
  ok: z.literal(true),
});

export const ProjectStatusSchema = z.enum(['进行中', '已关闭']);

export const ProjectListQuerySchema = z.object({
  search: z.string().max(120).optional(),
  status: z.enum(['', '进行中', '已关闭']).optional(),
  type: z.string().max(40).optional(),
  region: z.string().max(40).optional(),
  basin: z.string().max(40).optional(),
  leadId: z.string().max(64).optional(),
  stage: z.string().max(40).optional(),
  sort: z.enum(['updated', 'name']).default('updated'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const ProjectTaskStatsSchema = z.object({
  active: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  ratio: z.number().int().min(0).max(100).nullable(),
  label: z.string(),
});

export const ProjectNextMilestoneSchema = z.object({
  title: z.string(),
  date: z.string(),
});

export const ProjectSummaryItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.string(),
  region: z.string(),
  basin: z.string(),
  owner: z.string(),
  contract: z.string(),
  leadId: z.string(),
  leadName: z.string(),
  status: ProjectStatusSchema,
  currentStageId: z.string(),
  currentStageName: z.string(),
  currentStageStart: z.string(),
  currentStageEnd: z.string(),
  currentStageRange: z.string(),
  description: z.string(),
  updatedAt: z.string().datetime(),
  taskStats: ProjectTaskStatsSchema,
  nextMilestone: ProjectNextMilestoneSchema.nullable(),
});

export const ProjectListResponseSchema = z.object({
  items: z.array(ProjectSummaryItemSchema),
  ids: z.array(z.string()),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
});

export const ProjectExportResponseSchema = z.object({
  items: z.array(ProjectSummaryItemSchema),
  total: z.number().int().nonnegative(),
});

export const ProjectDetailParamsSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
});

export const ProjectDetailRecordSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.string(),
  region: z.string(),
  basin: z.string(),
  owner_name: z.string(),
  contract_ref: z.string(),
  lead_id: z.string(),
  lead_name: z.string(),
  status: ProjectStatusSchema,
  current_stage_id: z.string(),
  description: z.string(),
  updated_at: z.string(),
});

export const ProjectStageRecordSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  name: z.string(),
  status: z.enum(['进行中', '未开始', '已关闭']),
  start_date: z.string(),
  end_date: z.string(),
  approved_hours: z.number().int(),
});

export const ProjectMilestoneRecordSchema = z.object({
  id: z.string(),
  stage_id: z.string(),
  title: z.string(),
  target_date: z.string(),
  done: z.boolean(),
});

export const TaskCompletionRateSchema = z.object({
  ratio: z.number().int().min(0).max(100).nullable(),
  label: z.string(),
});

export const ProjectDetailResponseSchema = z.object({
  project: ProjectDetailRecordSchema,
  stages: z.array(ProjectStageRecordSchema),
  milestones: z.array(ProjectMilestoneRecordSchema),
  taskCompletion: TaskCompletionRateSchema,
});

export const WorkbenchPendingTaskSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  stage_id: z.string(),
  project_name: z.string(),
  stage_name: z.string(),
  title: z.string(),
  state: z.string(),
  role_label: z.string(),
  due_date: z.string().nullable(),
});

export const WorkbenchUpcomingMilestoneSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  project_name: z.string(),
  title: z.string(),
  target_date: z.string(),
});

export const WorkbenchSummaryResponseSchema = z.object({
  user: BusinessUserSchema,
  counts: z.object({
    activeProjects: z.number().int().nonnegative(),
    openTasks: z.number().int().nonnegative(),
    overdueTasks: z.number().int().nonnegative(),
  }),
  pendingTasks: z.array(WorkbenchPendingTaskSchema),
  upcomingMilestones: z.array(WorkbenchUpcomingMilestoneSchema),
});

export const ValidatePlanBodySchema = z.object({
  nodes: z.array(PlanNodeSchema).max(500),
});

export const WbsValidationIssueSchema = z.object({
  code: z.string(),
  message: z.string(),
  targetId: z.string().optional(),
});

export const ValidatePlanResponseSchema = z.object({
  valid: z.boolean(),
  issues: z.array(WbsValidationIssueSchema),
});

export const ProviderWidgetSummaryBodySchema = z.object({
  appId: z.string().max(64).optional(),
  providerId: z.string().max(64).optional(),
  widgetId: z.string().max(128).optional(),
  userId: z.string().max(128).optional(),
  userLogin: z.string().max(64).optional(),
  userRoles: z.array(z.string().max(64)).optional(),
  config: WidgetInstanceConfigSchema.optional(),
});

export const ProviderTodosBodySchema = z.object({
  appId: z.string().max(64).optional(),
  providerId: z.string().max(64).optional(),
  userId: z.string().max(128).optional(),
  userLogin: z.string().max(64).optional(),
  userRoles: z.array(z.string().max(64)).optional(),
  status: z.enum(['open', 'all']).optional(),
});

export const ProviderTodosResponseSchema = z.array(TodoItemSchema);
