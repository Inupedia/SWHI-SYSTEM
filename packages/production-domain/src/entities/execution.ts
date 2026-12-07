import { z } from 'zod';

export const TaskExecutionStatusSchema = z.enum([
  '已派发',
  '待开始',
  '设计中',
  '待校核',
  '校核中',
  '校核修改中',
  '待审查',
  '审查中',
  '审查修改中',
  '已完成',
  '已终止',
]);
export type TaskExecutionStatus = z.infer<typeof TaskExecutionStatusSchema>;

export const DeliverableFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  fileType: z.enum(['图纸', '计算书', '设计说明', '校审表']),
  fileVersion: z.string().min(1),
  pageCount: z.number().int().min(1),
  updatedAt: z.string().min(1),
  summary: z.string(),
  sections: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      content: z.string(),
      markers: z.array(
        z.object({
          id: z.string().min(1),
          code: z.string().min(1),
          xPct: z.number().min(0).max(100),
          yPct: z.number().min(0).max(100),
          opinionId: z.string().min(1),
        })
      ),
    })
  ),
});
export type DeliverableFile = z.infer<typeof DeliverableFileSchema>;

export const ReviewOpinionSchema = z.object({
  id: z.string().min(1),
  stage: z.enum(['校核', '审查']),
  severity: z.enum(['原则性', '一般', '建议']),
  location: z.string().min(1),
  authorName: z.string().min(1),
  createdAt: z.string().min(1),
  content: z.string().min(1),
  reply: z.string().nullable(),
  status: z.enum(['待修改', '已回复待审查', '已复核关闭']),
});
export type ReviewOpinion = z.infer<typeof ReviewOpinionSchema>;

export const QualityCheckItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  checked: z.boolean(),
});
export type QualityCheckItem = z.infer<typeof QualityCheckItemSchema>;

export const ReviewTaskDetailSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  projectName: z.string().min(1),
  stageName: z.string().min(1),
  discipline: z.string().min(1),
  title: z.string().min(1),
  status: TaskExecutionStatusSchema,
  submissionBatch: z.string().min(1),
  revisionRound: z.number().int().min(0),
  designerName: z.string().min(1),
  checkerName: z.string().min(1),
  reviewerName: z.string().min(1),
  deadline: z.string().min(1),
  form023Checklist: z.array(QualityCheckItemSchema),
  files: z.array(DeliverableFileSchema),
  opinions: z.array(ReviewOpinionSchema),
});
export type ReviewTaskDetail = z.infer<typeof ReviewTaskDetailSchema>;
