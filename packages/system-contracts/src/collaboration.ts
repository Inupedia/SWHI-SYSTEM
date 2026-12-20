import { z } from 'zod';
import {
  BusinessResourceRefSchema,
  BusinessResourceSearchQuerySchema,
  BusinessResourceSearchResultSchema,
  ResolvedBusinessResourceSchema,
} from './business-resource.js';

export const ResourceRelationTypeSchema = z.enum([
  'mentions',
  'derived_from',
  'attaches',
  'tracks',
  'references',
  'blocks',
]);
export type ResourceRelationType = z.infer<typeof ResourceRelationTypeSchema>;

export const ResourceRelationSchema = z.object({
  id: z.string().uuid(),
  source: BusinessResourceRefSchema,
  relationType: ResourceRelationTypeSchema,
  target: BusinessResourceRefSchema,
  projectId: z.string().trim().min(1).max(128).nullable().optional(),
  createdByUserId: z.string().uuid(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string().datetime(),
});
export type ResourceRelation = z.infer<typeof ResourceRelationSchema>;

export const CreateResourceRelationInputSchema = z.object({
  source: BusinessResourceRefSchema,
  relationType: ResourceRelationTypeSchema,
  target: BusinessResourceRefSchema,
  projectId: z.string().trim().min(1).max(128).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type CreateResourceRelationInput = z.infer<typeof CreateResourceRelationInputSchema>;

export const CollaborationTaskStatusSchema = z.enum([
  'open',
  'in_progress',
  'done',
  'cancelled',
]);
export type CollaborationTaskStatus = z.infer<typeof CollaborationTaskStatusSchema>;

export const CollaborationTaskPrioritySchema = z.enum([
  'low',
  'normal',
  'high',
  'urgent',
]);
export type CollaborationTaskPriority = z.infer<typeof CollaborationTaskPrioritySchema>;

export const CollaborationTaskSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).default(''),
  status: CollaborationTaskStatusSchema,
  priority: CollaborationTaskPrioritySchema,
  projectId: z.string().trim().min(1).max(128).nullable().optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  assigneeDisplayName: z.string().trim().max(120).nullable().optional(),
  creatorUserId: z.string().uuid(),
  dueAt: z.string().datetime().nullable().optional(),
  sourceRef: BusinessResourceRefSchema.nullable().optional(),
  linkedResources: z.array(BusinessResourceRefSchema).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type CollaborationTask = z.infer<typeof CollaborationTaskSchema>;

export const CreateCollaborationTaskInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional(),
  priority: CollaborationTaskPrioritySchema.default('normal'),
  projectId: z.string().trim().min(1).max(128).optional(),
  assigneeUserId: z.string().uuid().optional(),
  dueAt: z.string().datetime().optional(),
  sourceRef: BusinessResourceRefSchema.optional(),
  linkedResources: z.array(BusinessResourceRefSchema).max(30).optional(),
});
export type CreateCollaborationTaskInput = z.infer<typeof CreateCollaborationTaskInputSchema>;

export const UpdateCollaborationTaskInputSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(4000).optional(),
  status: CollaborationTaskStatusSchema.optional(),
  priority: CollaborationTaskPrioritySchema.optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
});
export type UpdateCollaborationTaskInput = z.infer<typeof UpdateCollaborationTaskInputSchema>;

export const ResolveBusinessResourcesInputSchema = z.object({
  refs: z.array(BusinessResourceRefSchema).max(100),
});
export type ResolveBusinessResourcesInput = z.infer<typeof ResolveBusinessResourcesInputSchema>;

export const ResolveBusinessResourcesResponseSchema = z.object({
  items: z.array(ResolvedBusinessResourceSchema),
});
export type ResolveBusinessResourcesResponse = z.infer<typeof ResolveBusinessResourcesResponseSchema>;

export const CollaborationSearchResourcesInputSchema = BusinessResourceSearchQuerySchema;
export const CollaborationSearchResourcesResponseSchema = BusinessResourceSearchResultSchema;

export const ResourceRelationsListResponseSchema = z.object({
  items: z.array(ResourceRelationSchema),
});
export const ResourceRelationItemResponseSchema = z.object({
  item: ResourceRelationSchema,
});
export const CollaborationTasksListResponseSchema = z.object({
  items: z.array(CollaborationTaskSchema),
});
export const CollaborationTaskItemResponseSchema = z.object({
  item: CollaborationTaskSchema,
});
