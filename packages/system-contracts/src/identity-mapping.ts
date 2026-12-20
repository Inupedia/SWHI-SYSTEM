import { z } from 'zod';
import type { BusinessResourceRef } from './business-resource.js';

/**
 * Canonical authentication/identity realm.
 * - `local`: SWHI native account stored in Platform API.
 * - `enterprise:<slug>`: Upstream enterprise directory (e.g. `enterprise:ruoyi`).
 */
export const IdentityRealmSchema = z
  .string()
  .trim()
  .regex(/^(local|enterprise:[a-z0-9_-]{1,32})$/, 'Invalid identity realm');
export type IdentityRealm = z.infer<typeof IdentityRealmSchema>;

/**
 * Canonical cross-service user identity mapping.
 * Downstream ACLs, ownership, and audit records MUST key on `userId` (SWHI UUID)
 * or stable `login`, never on mutable `externalLogin`.
 */
export const UserIdentityRefSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().min(2).max(64),
  displayName: z.string().trim().min(1).max(80),
  authRealm: IdentityRealmSchema.default('local'),
  externalSubject: z.string().trim().min(1).max(128).optional(),
  externalLogin: z.string().trim().min(1).max(64).optional(),
  departmentId: z.string().trim().min(1).max(128).optional(),
});
export type UserIdentityRef = z.infer<typeof UserIdentityRefSchema>;

/**
 * Canonical cross-service organization/department identity mapping.
 */
export const DepartmentIdentityRefSchema = z.object({
  departmentId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(160),
  code: z.string().trim().min(1).max(80).optional(),
  parentId: z.string().trim().min(1).max(128).nullable().optional(),
  authRealm: IdentityRealmSchema.default('local'),
  externalDeptId: z.string().trim().min(1).max(128).optional(),
});
export type DepartmentIdentityRef = z.infer<typeof DepartmentIdentityRefSchema>;

export const ProjectIdentitySourceSchema = z.enum(['swhi', 'enterprise:ruoyi']);
export type ProjectIdentitySource = z.infer<typeof ProjectIdentitySourceSchema>;

/**
 * Canonical cross-service project identity mapping shared across
 * Production Management, Files Project Spaces, Message, and Collaboration.
 */
export const ProjectIdentityRefSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  projectName: z.string().trim().min(1).max(240),
  projectCode: z.string().trim().max(128).optional(),
  source: ProjectIdentitySourceSchema.default('swhi'),
  externalProjectId: z.string().trim().min(1).max(128).optional(),
  fileSpaceLocationId: z.string().trim().min(1).max(128).optional(),
  fileSpaceRootNodeId: z.string().uuid().optional(),
});
export type ProjectIdentityRef = z.infer<typeof ProjectIdentityRefSchema>;

export function userIdentityToResourceRef(user: UserIdentityRef): BusinessResourceRef {
  return {
    v: 1,
    type: 'user',
    id: user.userId,
    provider: 'system.platform',
    label: user.displayName,
  };
}

export function departmentIdentityToResourceRef(dept: DepartmentIdentityRef): BusinessResourceRef {
  return {
    v: 1,
    type: 'department',
    id: dept.departmentId,
    provider: 'system.platform',
    label: dept.name,
  };
}

export function projectIdentityToResourceRef(project: ProjectIdentityRef): BusinessResourceRef {
  return {
    v: 1,
    type: 'project',
    id: project.projectId,
    provider: 'production.management',
    projectId: project.projectId,
    label: project.projectName,
  };
}
