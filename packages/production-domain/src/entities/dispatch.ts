import { z } from 'zod';

export const DispatchStatusSchema = z.enum([
  '编制中',
  '待负荷核对',
  '需协调',
  '核对可安排',
  '已派发',
  '已确认',
  '待重核',
]);
export type DispatchStatus = z.infer<typeof DispatchStatusSchema>;

export const TaskRoleKindSchema = z.enum(['设计主办', '校核主办', '审查主办', '协作人']);
export type TaskRoleKind = z.infer<typeof TaskRoleKindSchema>;

export const TaskRoleAssignmentSchema = z.object({
  role: TaskRoleKindSchema,
  personId: z.string().min(1),
  personName: z.string().min(1),
  qualificationRef: z.string().nullable(),
  plannedDays: z.number().positive(),
  assigneeConfirmed: z.boolean(),
});
export type TaskRoleAssignment = z.infer<typeof TaskRoleAssignmentSchema>;

export const WorkPackageSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  stageId: z.string().min(1),
  sourcePlanNodeId: z.string().min(1),
  code: z.string().min(1),
  title: z.string().min(1),
  discipline: z.string().min(1),
  leadId: z.string().min(1),
  leadName: z.string().min(1),
  plannedStart: z.string().min(1),
  plannedEnd: z.string().min(1),
});
export type WorkPackage = z.infer<typeof WorkPackageSchema>;

export const DispatchTaskSchema = z.object({
  id: z.string().min(1),
  workPackageId: z.string().min(1),
  parentId: z.string().nullable(),
  order: z.number().int().nonnegative(),
  title: z.string().min(1),
  deliverable: z.string().min(1),
  priority: z.enum(['普通', '紧急']),
  plannedStart: z.string().min(1),
  plannedEnd: z.string().min(1),
  deadline: z.string().min(1),
  estimatedDays: z.number().nonnegative(),
  status: DispatchStatusSchema,
  arrangementRevision: z.number().int().min(1),
  checkedArrangementRevision: z.number().int().min(1).nullable(),
  allowDualPrimaryException: z.boolean().default(false),
  assignments: z.array(TaskRoleAssignmentSchema),
});
export type DispatchTask = z.infer<typeof DispatchTaskSchema>;
