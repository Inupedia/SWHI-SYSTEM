import type { PlatformEventPublisher } from '@swhi/service-kit';
import type { Pool } from 'pg';
import type { FileEventBus, NodeChangedEvent } from './node-events.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dedupUuids(candidates: readonly (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const id of candidates) {
    if (typeof id === 'string' && UUID_RE.test(id.trim())) {
      out.add(id.trim());
    }
  }
  return Array.from(out).slice(0, 500);
}

async function resolveNodeEventRecipients(
  pool: Pool,
  event: NodeChangedEvent
): Promise<string[]> {
  const recipients: Array<string | null | undefined> = [event.visibility?.ownerUserId];

  try {
    if (UUID_RE.test(event.nodeId)) {
      const grantsRes = await pool.query<{ uid: string }>(
        `SELECT DISTINCT subject_id AS uid
         FROM fs_grants
         WHERE node_id = $1::uuid
           AND subject_type = 'user'
           AND revoked_at IS NULL
           AND (expires_at IS NULL OR expires_at > now())
         LIMIT 200`,
        [event.nodeId]
      );
      for (const r of grantsRes.rows) recipients.push(r.uid);
    }

    if (event.locationId.startsWith('project:')) {
      const projectId = event.locationId.slice('project:'.length);
      if (projectId) {
        const membersRes = await pool.query<{ user_id: string }>(
          `SELECT DISTINCT user_id::text AS user_id
           FROM fs_principal_members
           WHERE active = true
             AND valid_to IS NULL
             AND ((principal_type = 'project' AND principal_id = $1)
                  OR (principal_type = 'project_role' AND principal_id LIKE $2))
           LIMIT 300`,
          [projectId, `${projectId}#%`]
        );
        for (const r of membersRes.rows) recipients.push(r.user_id);
      }
    } else if (event.locationId.startsWith('dept:')) {
      const deptId = event.locationId.slice('dept:'.length);
      if (deptId) {
        const membersRes = await pool.query<{ user_id: string }>(
          `SELECT DISTINCT user_id::text AS user_id
           FROM fs_principal_members
           WHERE active = true
             AND valid_to IS NULL
             AND principal_type = 'dept'
             AND principal_id = $1
           LIMIT 300`,
          [deptId]
        );
        for (const r of membersRes.rows) recipients.push(r.user_id);
      }
    }
  } catch {
    // Fallback to direct ownerUserId on transient lookup errors
  }

  return dedupUuids(recipients);
}

export function attachFileEventPlatformForwarder(
  pool: Pool,
  eventBus: FileEventBus,
  publisher: PlatformEventPublisher
): () => void {
  return eventBus.subscribe((event) => {
    void resolveNodeEventRecipients(pool, event)
      .then((userIds) => {
        if (userIds.length === 0) return;
        publisher.publishFireAndForget({
          topic: 'files.node.changed',
          scope: { kind: 'users', userIds },
          resourceId: event.nodeId,
        });
      })
      .catch(() => {});
  });
}

export async function notifyProjectSpaceChanged(
  pool: Pool,
  publisher: PlatformEventPublisher | undefined,
  params: {
    projectId: string;
    actorUserId?: string | null;
    memberUserIds?: readonly string[] | null;
  }
): Promise<void> {
  if (!publisher) return;
  const collected: Array<string | null | undefined> = [
    params.actorUserId,
    ...(params.memberUserIds ?? []),
  ];
  try {
    const membersRes = await pool.query<{ user_id: string }>(
      `SELECT DISTINCT user_id::text AS user_id
       FROM fs_principal_members
       WHERE active = true
         AND valid_to IS NULL
         AND ((principal_type = 'project' AND principal_id = $1)
              OR (principal_type = 'project_role' AND principal_id LIKE $2))
       LIMIT 300`,
      [params.projectId, `${params.projectId}#%`]
    );
    for (const r of membersRes.rows) collected.push(r.user_id);
  } catch {
    // Best-effort DB lookup
  }

  const userIds = dedupUuids(collected);
  if (userIds.length === 0) return;
  publisher.publishFireAndForget({
    topic: 'files.space.changed',
    scope: { kind: 'users', userIds },
    projectId: params.projectId,
  });
}
