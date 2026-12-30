import { StorageError } from './adapter.js';

export interface QuotaQueryable {
  query(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: Array<{ used_bytes?: string | number | null }> }>;
}

export interface StorageQuotaLimits {
  personalQuotaBytes?: number;
  spaceQuotaBytes?: number;
}

export interface CheckStorageQuotaInput {
  locationId: string;
  locationCategory: string;
  ownerUserId: string;
  incomingBytes: number;
  replaceNodeId?: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function formatQuotaBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }
  return `${bytes} B`;
}

export function resolveApplicableQuotaLimit(
  limits: StorageQuotaLimits | undefined,
  category: string
): { limitBytes: number; label: string } | null {
  if (!limits) return null;
  if (category === 'personal') {
    if (limits.personalQuotaBytes && limits.personalQuotaBytes > 0) {
      return { limitBytes: limits.personalQuotaBytes, label: '个人云盘空间' };
    }
    return null;
  }
  if (
    category === 'department' ||
    category === 'project' ||
    category === 'datahub' ||
    category === 'knowledge'
  ) {
    if (limits.spaceQuotaBytes && limits.spaceQuotaBytes > 0) {
      return { limitBytes: limits.spaceQuotaBytes, label: '共享空间' };
    }
    return null;
  }
  return null;
}

export async function assertStorageQuotaAvailable(
  db: QuotaQueryable,
  limits: StorageQuotaLimits | undefined,
  input: CheckStorageQuotaInput
): Promise<void> {
  if (!Number.isFinite(input.incomingBytes) || input.incomingBytes <= 0) return;
  const rule = resolveApplicableQuotaLimit(limits, input.locationCategory);
  if (!rule) return;

  const replaceUuid =
    input.replaceNodeId && UUID_RE.test(input.replaceNodeId) ? input.replaceNodeId : null;

  let usedBytes = 0;
  if (input.locationCategory === 'personal') {
    if (!UUID_RE.test(input.ownerUserId)) return;
    const res = await db.query(
      `SELECT COALESCE(SUM(size_bytes), 0)::text AS used_bytes
       FROM fs_nodes
       WHERE location_id = $1
         AND owner_user_id = $2::uuid
         AND kind = 'file'
         AND status IN ('active', 'trashed')
         AND ($3::uuid IS NULL OR id <> $3::uuid)`,
      [input.locationId, input.ownerUserId, replaceUuid]
    );
    usedBytes = Number(res.rows[0]?.used_bytes ?? 0);
  } else {
    const res = await db.query(
      `SELECT COALESCE(SUM(size_bytes), 0)::text AS used_bytes
       FROM fs_nodes
       WHERE location_id = $1
         AND kind = 'file'
         AND status IN ('active', 'trashed')
         AND ($2::uuid IS NULL OR id <> $2::uuid)`,
      [input.locationId, replaceUuid]
    );
    usedBytes = Number(res.rows[0]?.used_bytes ?? 0);
  }

  if (usedBytes + input.incomingBytes > rule.limitBytes) {
    throw new StorageError(
      'QUOTA_EXCEEDED',
      `${rule.label}配额不足（已用 ${formatQuotaBytes(usedBytes)} / 上限 ${formatQuotaBytes(rule.limitBytes)}），请清理回收站或大文件后重试`,
      413
    );
  }
}
