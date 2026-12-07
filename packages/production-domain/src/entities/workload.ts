import { z } from 'zod';

export const WindowRelationSchema = z.enum([
  '时间重叠',
  '截止日落入时间窗',
  '不重叠',
  '时间范围未记录',
]);
export type WindowRelation = z.infer<typeof WindowRelationSchema>;

export const CrossProjectAllocationSchema = z.object({
  id: z.string().min(1),
  projectCode: z.string().min(1),
  projectName: z.string().min(1),
  stageName: z.string().min(1),
  taskTitle: z.string().min(1),
  role: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  plannedDays: z.number().positive(),
  windowRelation: WindowRelationSchema,
  state: z.enum(['已派发执行中', '拟派待核对']),
});
export type CrossProjectAllocation = z.infer<typeof CrossProjectAllocationSchema>;

export const ManualWorkloadVerdictSchema = z.object({
  verdict: z.enum(['待核对', '可安排', '需协调']),
  availableDays: z.number().nonnegative().nullable(),
  source: z.string(),
  asOfDate: z.string(),
  assignmentScopeComplete: z.boolean(),
  coordinationNote: z.string(),
  checkedBy: z.string().nullable(),
  checkedAt: z.string().nullable(),
});
export type ManualWorkloadVerdict = z.infer<typeof ManualWorkloadVerdictSchema>;

export const PersonWorkloadRecordSchema = z.object({
  personId: z.string().min(1),
  personName: z.string().min(1),
  discipline: z.string().min(1),
  qualificationRef: z.string().min(1),
  externalAttendanceStatus: z.enum(['未取得', '已同步']),
  proposedTaskId: z.string().min(1),
  proposedTaskTitle: z.string().min(1),
  proposedProjectName: z.string().min(1),
  proposedDays: z.number().positive(),
  proposedStart: z.string().min(1),
  proposedEnd: z.string().min(1),
  allocations: z.array(CrossProjectAllocationSchema),
  manualCheck: ManualWorkloadVerdictSchema,
});
export type PersonWorkloadRecord = z.infer<typeof PersonWorkloadRecordSchema>;
