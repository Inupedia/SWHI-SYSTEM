import { randomUUID } from 'node:crypto';
import {
  FileAccessTierSchema,
  FileDepartmentSyncRecordSchema,
  FilePrincipalSyncRecordSchema,
  FileRefSchema,
  FileSensitivityLevelSchema,
  PinnedFileRefSchema,
  type FileAccessTier,
  type PinnedFileRef,
} from '@swhi/system-contracts';
import type { PlatformEventPublisher } from '@swhi/service-kit';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authorize } from '../auth/authorize.js';
import {
  actionsForMessageGrantTier,
  isExternalGrantTarget,
  strictestAccessTier,
  tierRequiresWatermark,
} from '../auth/constraints.js';
import {
  syncDepartmentsHierarchy,
  syncPrincipalMemberships,
} from '../auth/principals.js';
import { sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { notifyProjectSpaceChanged } from '../events/platform-sync-forwarder.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { ensureDepartmentFileSpace } from '../storage/department-spaces.js';
import { withFileTransaction } from '../storage/tree.js';
import { requireInternalActor } from './internal-bridge-helpers.js';
import { verifyCallerPrincipalSyncAllowed } from './provider-caller-policy.js';
import { requireProviderToken } from './providers.js';

const PrincipalUserAttrSyncSchema = z.object({
  userId: z.uuid(),
  login: z.string().trim().min(1).max(120),
  displayName: z.string().trim().max(120).optional(),
  employeeNo: z.string().trim().max(64).nullable().optional(),
  deptId: z.string().trim().max(128).nullable().optional(),
  clearanceLevel: FileSensitivityLevelSchema.optional(),
});

const InternalPrincipalSyncBodySchema = z.object({
  departments: z.array(FileDepartmentSyncRecordSchema).max(500).default([]),
  memberships: z.array(FilePrincipalSyncRecordSchema).max(1000).default([]),
  users: z.array(PrincipalUserAttrSyncSchema).max(500).default([]),
});

const EnsureDepartmentSpaceBodySchema = z.object({
  actorUserId: z.uuid(),
  actorLogin: z.string().trim().min(1).max(120),
  deptId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(160),
  parentId: z.string().trim().min(1).max(128).nullable().optional(),
  leaderUserIds: z.array(z.uuid()).max(32).optional(),
  memberUserIds: z.array(z.uuid()).max(500).optional(),
});

const InternalMessageGrantBodySchema = z
  .object({
    actorUserId: z.uuid(),
    actorLogin: z.string().trim().min(1).max(120).optional(),
    actorDisplayName: z.string().trim().min(1).max(120).optional(),
    actorRoles: z.array(z.string().trim().min(1).max(80)).max(16).optional(),
    conversationId: z.uuid(),
    conversationTitle: z.string().trim().max(160).nullable().optional(),
    conversationKind: z.string().trim().max(32).nullable().optional(),
    projectId: z.string().trim().max(128).nullable().optional(),
    messageId: z.uuid(),
    messageSeq: z.number().int().nonnegative(),
    accessTier: FileAccessTierSchema.optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    followLatest: z.boolean().default(false),
    members: z
      .array(
        z.object({
          userId: z.uuid(),
          visibleFromSeq: z.number().int().nonnegative().default(0),
        })
      )
      .max(500)
      .optional(),
    attachments: z.array(FileRefSchema).min(1).max(60),
  })
  .refine((b) => b.accessTier !== 'preview_only_timed' || Boolean(b.expiresAt), {
    message: 'expiresAt is required for preview_only_timed access tier',
    path: ['expiresAt'],
  });

export function registerInternalPermissionRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  eventPublisher?: PlatformEventPublisher
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const providerGuard = async (
    request: Parameters<typeof requireProviderToken>[0],
    reply: FastifyReply
  ) => {
    if (!requireProviderToken(request, reply, config)) return reply;
  };

  typedApp.post(
    '/api/v1/internal/principals/sync',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalPrincipalSyncBodySchema,
        response: {
          200: z.object({
            ok: z.literal(true),
            departmentsSynced: z.number().int().nonnegative(),
            membershipsSynced: z.number().int().nonnegative(),
            usersSynced: z.number().int().nonnegative(),
          }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      if (!verifyCallerPrincipalSyncAllowed(request, reply, config, request.body)) return;
      const { departments, memberships, users } = request.body;
      const summary = await withFileTransaction(pool, async (db) => {
        const departmentsSynced =
          departments.length > 0 ? await syncDepartmentsHierarchy(db, departments) : 0;

        let usersSynced = 0;
        const derivedDeptMemberships = [...memberships];
        for (const u of users) {
          await db.query(
            `INSERT INTO fs_platform_users
               (platform_user_id, user_login, display_name, employee_no, dept_id, clearance_level)
             VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'controlled'))
             ON CONFLICT (platform_user_id)
             DO UPDATE SET
               user_login = EXCLUDED.user_login,
               display_name = COALESCE(EXCLUDED.display_name, fs_platform_users.display_name),
               employee_no = COALESCE(EXCLUDED.employee_no, fs_platform_users.employee_no),
               dept_id = CASE WHEN $7 THEN EXCLUDED.dept_id ELSE fs_platform_users.dept_id END,
               clearance_level = COALESCE($6, fs_platform_users.clearance_level),
               updated_at = now()`,
            [
              u.userId,
              u.login,
              u.displayName ?? null,
              u.employeeNo ?? null,
              u.deptId ?? null,
              u.clearanceLevel ?? null,
              u.deptId !== undefined,
            ]
          );
          if (u.deptId !== undefined) {
            await db.query(
              `UPDATE fs_principal_members
               SET valid_to = COALESCE(valid_to, now()), updated_at = now()
               WHERE principal_type = 'dept' AND user_id = $1::uuid AND ($2::text IS NULL OR principal_id <> $2::text)`,
              [u.userId, u.deptId ?? null]
            );
            if (u.deptId) {
              derivedDeptMemberships.push({
                principalType: 'dept',
                principalId: u.deptId,
                userId: u.userId,
                visibleFromSeq: 0,
                active: true,
              });
            }
          }
          usersSynced += 1;
        }

        const membershipsSynced =
          derivedDeptMemberships.length > 0
            ? await syncPrincipalMemberships(db, derivedDeptMemberships)
            : 0;

        return { ok: true as const, departmentsSynced, membershipsSynced, usersSynced };
      });
      const affectedProjectIds = new Set<string>();
      for (const m of memberships) {
        if (m.principalType === 'project_role') {
          const projectId = m.principalId.split('#')[0];
          if (projectId) affectedProjectIds.add(projectId);
        }
      }
      for (const projectId of affectedProjectIds) {
        void notifyProjectSpaceChanged(pool, eventPublisher, {
          projectId,
          memberUserIds: memberships.map((m) => m.userId),
        });
      }
      return reply.code(200).send(summary);
    }
  );

  typedApp.post(
    '/api/v1/internal/department-spaces/ensure',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: EnsureDepartmentSpaceBodySchema,
        response: {
          200: z.object({
            deptId: z.string(),
            name: z.string(),
            parentId: z.string().nullable(),
            locationId: z.string(),
            rootNodeId: z.uuid(),
          }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config, ['platform'])) return reply;
      },
    },
    async (request, reply) => {
      const b = request.body;
      const actor = await requireInternalActor(pool, {
        userId: b.actorUserId,
        userLogin: b.actorLogin,
      });
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      const space = await withFileTransaction(pool, (db) =>
        ensureDepartmentFileSpace(db, {
          deptId: b.deptId,
          name: b.name,
          parentId: b.parentId,
          leaderUserIds: b.leaderUserIds,
          memberUserIds: b.memberUserIds,
          actor,
        })
      );
      return reply.code(200).send(space);
    }
  );

  typedApp.post(
    '/api/v1/internal/grants/message',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalMessageGrantBodySchema,
        response: {
          201: z.object({
            grantIds: z.array(z.uuid()),
            pinnedAttachments: z.array(PinnedFileRefSchema),
          }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config, ['system.message'])) return reply;
      },
    },
    async (request, reply) => {
      const b = request.body;
      const actor = await requireInternalActor(pool, {
        userId: b.actorUserId,
        userLogin: b.actorLogin,
        userDisplayName: b.actorDisplayName,
        userRoles: b.actorRoles,
      });
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);

      const outcome = await withFileTransaction(pool, async (db) => {
        if (b.members && b.members.length > 0) {
          await syncPrincipalMemberships(
            db,
            b.members.map((m) => ({
              principalType: 'conversation' as const,
              principalId: b.conversationId,
              userId: m.userId,
              visibleFromSeq: m.visibleFromSeq,
              active: true,
            }))
          );
        }

        const grantIds: string[] = [];
        const pinnedAttachments: PinnedFileRef[] = [];

        for (const att of b.attachments) {
          const requestedVersionId =
            att.revision.mode === 'pinned' ? att.revision.versionId : null;
          const decision = await authorize(db, actor, 'read', {
            resourceId: att.resourceId,
            versionId: requestedVersionId,
          });
          if (!decision.allowed || !decision.node) {
            return {
              error: {
                status: decision.reason === 'NOT_FOUND' ? (404 as const) : (403 as const),
                code: decision.reason ?? 'FORBIDDEN',
                message:
                  decision.deniedBy?.reason ??
                  'Sender lacks permission to access one or more attached files',
              },
            };
          }
          if (!decision.effectiveActions.has('share')) {
            return {
              error: {
                status: 403 as const,
                code: 'FORWARD_FORBIDDEN',
                message: '当前文件访问档位不允许转发或分享给会话成员',
              },
            };
          }

          const node = decision.node as typeof decision.node & {
            owning_project_id?: string | null;
            owning_dept_id?: string | null;
          };
          if (
            decision.policy.noExternalShare &&
            isExternalGrantTarget({
              locationCategory: node.location_category,
              resourceProjectId: node.owning_project_id,
              resourceDeptId: node.owning_dept_id,
              subjectType: 'conversation',
              subjectId: b.conversationId,
              targetConversationProjectId: b.projectId ?? null,
            })
          ) {
            return {
              error: {
                status: 403 as const,
                code: 'EXTERNAL_SHARE_BLOCKED',
                message: '该文件已标记为禁止外发，不允许发送到项目/部门范围外的会话',
              },
            };
          }

          let pinnedVersionId =
            requestedVersionId ?? decision.version?.id ?? node.current_version_id ?? null;
          if (!pinnedVersionId) {
            const verRes = await db.query<{ id: string }>(
              `SELECT id FROM fs_file_versions WHERE node_id = $1 ORDER BY version DESC LIMIT 1`,
              [node.id]
            );
            pinnedVersionId = verRes.rows[0]?.id ?? null;
          }
          if (!pinnedVersionId) {
            return {
              error: {
                status: 400 as const,
                code: 'NOT_A_VERSIONED_FILE',
                message: 'Only versioned files can be attached to messages',
              },
            };
          }

          const requestedTier: FileAccessTier = b.accessTier ?? 'download_watermarked';
          const effectiveTier: FileAccessTier = strictestAccessTier(
            strictestAccessTier(requestedTier, decision.effectiveTier),
            decision.policy.maxAccessTier
          );
          const grantedActions = actionsForMessageGrantTier(effectiveTier).filter((act) =>
            decision.effectiveActions.has(act)
          );
          if (grantedActions.length === 0) {
            return {
              error: {
                status: 403 as const,
                code: 'INSUFFICIENT_GRANT_ACTIONS',
                message: '发送人当前有效权限不足以生成附件阅读授权',
              },
            };
          }

          const grantVersionColumn = b.followLatest ? null : pinnedVersionId;
          const watermark = tierRequiresWatermark(effectiveTier) || decision.watermark;
          const grantExpiresAt =
            b.expiresAt ??
            (effectiveTier === 'preview_only_timed'
              ? new Date(Date.now() + 7 * 86_400_000).toISOString()
              : null);
          const granterLogin = actor.login || `user-${actor.id.slice(0, 8)}`;
          const grantMeta: Record<string, unknown> = {};
          if (b.conversationTitle?.trim()) grantMeta.conversationTitle = b.conversationTitle.trim();
          if (b.conversationKind?.trim()) grantMeta.conversationKind = b.conversationKind.trim();
          const inserted = await db.query<{ id: string }>(
            `INSERT INTO fs_grants (
               id, resource_id, version_id, subject_type, subject_id, actions,
               access_tier, watermark, source_type, source_id, source_seq, project_id,
               granted_by_user_id, granted_by_login, expires_at, metadata
             )
             VALUES ($1, $2, $3::uuid, 'conversation', $4, $5::text[], $6, $7, 'message', $8, $9, $10, $11::uuid, $12, $13::timestamptz, $14::jsonb)
             ON CONFLICT (
               resource_id,
               COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid),
               subject_type,
               subject_id,
               source_type,
               source_id
             ) WHERE revoked_at IS NULL
             DO UPDATE SET
               actions = EXCLUDED.actions,
               access_tier = EXCLUDED.access_tier,
               watermark = EXCLUDED.watermark,
               source_seq = EXCLUDED.source_seq,
               expires_at = EXCLUDED.expires_at,
               metadata = COALESCE(fs_grants.metadata, '{}'::jsonb) || EXCLUDED.metadata,
               granted_at = now()
             RETURNING id`,
            [
              randomUUID(),
              node.id,
              grantVersionColumn,
              b.conversationId,
              grantedActions,
              effectiveTier,
              watermark,
              b.messageId,
              b.messageSeq,
              b.projectId ?? null,
              actor.id,
              granterLogin,
              grantExpiresAt,
              JSON.stringify(grantMeta),
            ]
          );
          grantIds.push(inserted.rows[0]!.id);
          pinnedAttachments.push({
            v: 1,
            resourceId: node.id,
            revision: { mode: 'pinned', versionId: pinnedVersionId },
          });

          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
             VALUES ($1::uuid, $2, 'files.grant.message', 'file', $3, 'success', $4, $5::jsonb)`,
            [
              actor.id,
              granterLogin,
              node.id,
              request.id,
              JSON.stringify({
                conversationId: b.conversationId,
                messageId: b.messageId,
                messageSeq: b.messageSeq,
                versionId: grantVersionColumn,
                accessTier: effectiveTier,
                expiresAt: grantExpiresAt,
                actions: grantedActions,
              }),
            ]
          );
        }

        return { grantIds, pinnedAttachments };
      });

      if ('error' in outcome && outcome.error) {
        return sendError(
          reply,
          outcome.error.status,
          outcome.error.code,
          outcome.error.message,
          request.id
        );
      }
      return reply.code(201).send(outcome);
    }
  );
}
