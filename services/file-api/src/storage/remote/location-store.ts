import { randomBytes } from 'node:crypto';
import type {
  AdminNasLocation,
  StorageConnectionTestResult,
  TestAdminNasLocationInput,
  UpsertAdminNasLocationInput,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { RemoteLocationConfig } from '../../config/env.js';
import { StorageError } from '../adapter.js';
import {
  assertSafeResolvedStorageHost,
  assertSafeResolvedStorageUrl,
} from '../endpoint-guard.js';
import { withFileTransaction } from '../tree.js';
import type { RemoteStorageService } from './remote-service.js';
import { SmbConnector } from './smb-connector.js';
import { SynologyConnector } from './synology-connector.js';
import { normalizeRemotePath } from './types.js';

interface RemoteLocationRow {
  id: string;
  name: string;
  description: string;
  protocol: 'synology' | 'smb';
  enabled: boolean;
  sort_order: number;
  base_url: string | null;
  host: string | null;
  port: number | null;
  share_name: string | null;
  base_path: string;
  auth_mode: 'per_user' | 'guest';
  default_domain: string;
  updated_at: Date;
}

function rowToRuntimeConfig(row: RemoteLocationRow): RemoteLocationConfig | null {
  if (!row.enabled) return null;
  if (row.protocol === 'synology') {
    if (!row.base_url) return null;
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      protocol: 'synology',
      baseUrl: row.base_url,
      authMode: 'per_user',
      sortOrder: row.sort_order,
    };
  }
  if (!row.host || !row.share_name) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    protocol: 'smb',
    host: row.host,
    port: row.port ?? 445,
    share: row.share_name,
    basePath: row.base_path,
    authMode: row.auth_mode,
    defaultDomain: row.default_domain,
    sortOrder: row.sort_order,
  };
}

function sanitizeLocationId(rawId?: string): string {
  if (!rawId) {
    return `loc.nas.${randomBytes(4).toString('hex')}`;
  }
  const id = rawId.trim();
  if (!/^[a-zA-Z0-9._-]{2,80}$/.test(id) || id.startsWith('space.')) {
    throw new StorageError(
      'STORAGE_ERROR',
      'NAS 位置标识仅允许字母、数字、点、下划线或连字符，且不能以 space. 开头',
      400
    );
  }
  return id;
}

async function validateNasInput(input: UpsertAdminNasLocationInput): Promise<{
  baseUrl: string | null;
  host: string | null;
  port: number | null;
  shareName: string | null;
  basePath: string;
  authMode: 'per_user' | 'guest';
  defaultDomain: string;
}> {
  if (input.protocol === 'synology') {
    const baseUrl = await assertSafeResolvedStorageUrl(input.baseUrl, '群晖 DSM 地址');
    return {
      baseUrl,
      host: null,
      port: null,
      shareName: null,
      basePath: '',
      authMode: 'per_user',
      defaultDomain: '',
    };
  }
  const host = await assertSafeResolvedStorageHost(input.host, 'SMB 服务器地址');
  const shareName = input.share.trim().replace(/^[/\\]+|[/\\]+$/g, '');
  if (!shareName || /[/\\]/.test(shareName)) {
    throw new StorageError('STORAGE_ERROR', 'SMB 共享名不能为空且不能包含路径分隔符', 400);
  }
  const basePath = input.basePath ? normalizeRemotePath(input.basePath) : '';
  return {
    baseUrl: null,
    host,
    port: input.port ?? 445,
    shareName,
    basePath,
    authMode: input.authMode ?? 'per_user',
    defaultDomain: input.defaultDomain?.trim() || '',
  };
}

export async function bootstrapRemoteLocationsFromDb(
  pool: Pool,
  seedLocations: readonly RemoteLocationConfig[] | undefined,
  remoteStorage: RemoteStorageService
): Promise<void> {
  try {
    if (seedLocations && seedLocations.length > 0) {
      for (const loc of seedLocations) {
        if (loc.protocol === 'synology') {
          await pool.query(
            `INSERT INTO fs_remote_locations
               (id, name, description, protocol, enabled, sort_order, base_url, auth_mode)
             VALUES ($1, $2, $3, 'synology', true, $4, $5, 'per_user')
             ON CONFLICT (id) DO NOTHING`,
            [loc.id, loc.name, loc.description, loc.sortOrder, loc.baseUrl]
          );
        } else {
          await pool.query(
            `INSERT INTO fs_remote_locations
               (id, name, description, protocol, enabled, sort_order, host, port, share_name, base_path, auth_mode, default_domain)
             VALUES ($1, $2, $3, 'smb', true, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT (id) DO NOTHING`,
            [
              loc.id,
              loc.name,
              loc.description,
              loc.sortOrder,
              loc.host,
              loc.port,
              loc.share,
              loc.basePath,
              loc.authMode,
              loc.defaultDomain,
            ]
          );
        }
      }
    }
    await syncRemoteStorageFromDb(pool, remoteStorage);
  } catch {
    // Table may not exist in mocked offline OpenAPI/unit test pools
  }
}

export async function syncRemoteStorageFromDb(
  pool: Pool,
  remoteStorage: RemoteStorageService
): Promise<void> {
  const res = await pool.query<RemoteLocationRow>(
    `SELECT * FROM fs_remote_locations WHERE enabled = true ORDER BY sort_order ASC, id ASC`
  );
  const activeConfigs = res.rows
    .map(rowToRuntimeConfig)
    .filter((item): item is RemoteLocationConfig => item !== null);
  remoteStorage.reloadLocations(activeConfigs);
}

async function probeLocationRow(row: RemoteLocationRow): Promise<'online' | 'degraded' | 'offline'> {
  if (!row.enabled) return 'offline';
  try {
    if (row.protocol === 'synology' && row.base_url) {
      const conn = new SynologyConnector({ baseUrl: row.base_url, timeoutMs: 2500 });
      const h = await conn.probe(undefined);
      return h.status;
    }
    if (row.protocol === 'smb' && row.host && row.share_name) {
      const conn = new SmbConnector({
        host: row.host,
        port: row.port ?? 445,
        share: row.share_name,
        basePath: row.base_path,
        authMode: row.auth_mode,
        defaultDomain: row.default_domain,
      });
      const h = await conn.probe(undefined);
      return h.status;
    }
  } catch {
    // ignore
  }
  return 'offline';
}

export async function listAdminRemoteLocations(pool: Pool): Promise<AdminNasLocation[]> {
  const [locRes, credRes] = await Promise.all([
    pool
      .query<RemoteLocationRow>(
        `SELECT * FROM fs_remote_locations ORDER BY sort_order ASC, created_at ASC, id ASC`
      )
      .catch(() => ({ rows: [] as RemoteLocationRow[] })),
    pool
      .query<{ location_id: string; users: string }>(
        `SELECT location_id, COUNT(*)::text AS users
         FROM fs_user_nas_credentials
         WHERE status = 'connected'
         GROUP BY location_id`
      )
      .catch(() => ({ rows: [] as Array<{ location_id: string; users: string }> })),
  ]);

  const userCounts = new Map(credRes.rows.map((r) => [r.location_id, Number(r.users ?? 0)]));
  return Promise.all(
    locRes.rows.map(async (row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      protocol: row.protocol,
      enabled: row.enabled,
      sortOrder: row.sort_order,
      baseUrl: row.base_url,
      host: row.host,
      port: row.port,
      share: row.share_name,
      basePath: row.base_path,
      authMode: row.auth_mode,
      defaultDomain: row.default_domain,
      status: await probeLocationRow(row),
      connectedUsers: userCounts.get(row.id) ?? 0,
      ...(row.updated_at instanceof Date ? { updatedAt: row.updated_at.toISOString() } : {}),
    }))
  );
}

export async function createAdminRemoteLocation(
  pool: Pool,
  remoteStorage: RemoteStorageService,
  input: UpsertAdminNasLocationInput,
  actorUserId?: string | null
): Promise<AdminNasLocation> {
  const id = sanitizeLocationId(input.id);
  const validated = await validateNasInput(input);

  const [existsRemote, existsBuiltin] = await Promise.all([
    pool.query('SELECT 1 FROM fs_remote_locations WHERE id = $1', [id]),
    pool.query('SELECT 1 FROM fs_locations WHERE id = $1', [id]),
  ]);
  if (existsRemote.rowCount || existsBuiltin.rowCount) {
    throw new StorageError('CONFLICT', `存储位置标识 "${id}" 已存在`, 409);
  }

  const {
    rows: [row],
  } = await pool.query<RemoteLocationRow>(
    `INSERT INTO fs_remote_locations (
       id, name, description, protocol, enabled, sort_order,
       base_url, host, port, share_name, base_path, auth_mode, default_domain,
       created_by_user_id, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::uuid, now())
     RETURNING *`,
    [
      id,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.protocol,
      input.enabled ?? true,
      input.sortOrder ?? 50,
      validated.baseUrl,
      validated.host,
      validated.port,
      validated.shareName,
      validated.basePath,
      validated.authMode,
      validated.defaultDomain,
      actorUserId ?? null,
    ]
  );

  await syncRemoteStorageFromDb(pool, remoteStorage);
  return {
    id: row!.id,
    name: row!.name,
    description: row!.description,
    protocol: row!.protocol,
    enabled: row!.enabled,
    sortOrder: row!.sort_order,
    baseUrl: row!.base_url,
    host: row!.host,
    port: row!.port,
    share: row!.share_name,
    basePath: row!.base_path,
    authMode: row!.auth_mode,
    defaultDomain: row!.default_domain,
    status: await probeLocationRow(row!),
    connectedUsers: 0,
    updatedAt: row!.updated_at.toISOString(),
  };
}

export async function updateAdminRemoteLocation(
  pool: Pool,
  remoteStorage: RemoteStorageService,
  locationId: string,
  input: UpsertAdminNasLocationInput
): Promise<AdminNasLocation | null> {
  const validated = await validateNasInput(input);
  const {
    rows: [row],
  } = await pool.query<RemoteLocationRow>(
    `UPDATE fs_remote_locations
     SET name = $2,
         description = $3,
         protocol = $4,
         enabled = $5,
         sort_order = $6,
         base_url = $7,
         host = $8,
         port = $9,
         share_name = $10,
         base_path = $11,
         auth_mode = $12,
         default_domain = $13,
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      locationId,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.protocol,
      input.enabled ?? true,
      input.sortOrder ?? 50,
      validated.baseUrl,
      validated.host,
      validated.port,
      validated.shareName,
      validated.basePath,
      validated.authMode,
      validated.defaultDomain,
    ]
  );
  if (!row) return null;

  await syncRemoteStorageFromDb(pool, remoteStorage);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    protocol: row.protocol,
    enabled: row.enabled,
    sortOrder: row.sort_order,
    baseUrl: row.base_url,
    host: row.host,
    port: row.port,
    share: row.share_name,
    basePath: row.base_path,
    authMode: row.auth_mode,
    defaultDomain: row.default_domain,
    status: await probeLocationRow(row),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function deleteAdminRemoteLocation(
  pool: Pool,
  remoteStorage: RemoteStorageService,
  locationId: string
): Promise<boolean> {
  const deleted = await withFileTransaction(pool, async (db) => {
    const res = await db.query('DELETE FROM fs_remote_locations WHERE id = $1', [locationId]);
    if (!res.rowCount) return false;
    await db.query('DELETE FROM fs_user_nas_credentials WHERE location_id = $1', [locationId]);
    await db.query('DELETE FROM fs_remote_node_refs WHERE location_id = $1', [locationId]);
    return true;
  });
  if (!deleted) return false;
  await syncRemoteStorageFromDb(pool, remoteStorage);
  return true;
}

export async function testAdminRemoteLocation(
  input: TestAdminNasLocationInput
): Promise<StorageConnectionTestResult> {
  const validated = await validateNasInput(input.location);
  const creds = input.credentials
    ? {
        username: input.credentials.username.trim(),
        password: input.credentials.password,
        ...(input.credentials.domain ? { domain: input.credentials.domain.trim() } : {}),
      }
    : undefined;

  if (input.location.protocol === 'synology' && validated.baseUrl) {
    const conn = new SynologyConnector({ baseUrl: validated.baseUrl, timeoutMs: 6000 });
    if (creds) {
      try {
        const res = await conn.verifyCredentials(creds);
        return {
          ok: res.ok,
          status: res.ok ? 'online' : res.code === 'AUTH_FAILED' ? 'degraded' : 'offline',
          message: res.ok
            ? `群晖 DSM (${validated.baseUrl}) 登录与共享卷校验通过`
            : res.message || '群晖 DSM 账号或连通性验证未通过',
          ...(res.capacityBytes !== undefined ? { capacityBytes: res.capacityBytes } : {}),
          ...(res.availableBytes !== undefined ? { availableBytes: res.availableBytes } : {}),
        };
      } finally {
        await conn.disconnectSession(creds).catch(() => {});
      }
    }
    const h = await conn.probe(undefined);
    return {
      ok: h.status === 'online',
      status: h.status,
      message:
        h.status === 'online'
          ? `群晖 DSM FileStation (${validated.baseUrl}) 在线可达（员工将在文件中心使用各自账号登录）`
          : `无法连接群晖 DSM (${validated.baseUrl})，请检查 IP 与端口（默认 5000）`,
    };
  }

  const smb = new SmbConnector({
    host: validated.host!,
    port: validated.port ?? 445,
    share: validated.shareName!,
    basePath: validated.basePath,
    authMode: validated.authMode,
    defaultDomain: validated.defaultDomain,
  });
  if (creds) {
    const res = await smb.verifyCredentials(creds);
    return {
      ok: res.ok,
      status: res.ok ? 'online' : res.code === 'AUTH_FAILED' ? 'degraded' : 'offline',
      message: res.ok
        ? `SMB 共享 \\\\${validated.host}\\${validated.shareName} 认证与目录读取通过`
        : res.message || 'SMB 共享认证或网络校验未通过',
    };
  }
  const h = await smb.probe(undefined);
  return {
    ok: h.status === 'online',
    status: h.status,
    message:
      h.status === 'online'
        ? `SMB 服务器 ${validated.host}:${validated.port ?? 445} 端口在线可达`
        : `无法连接 SMB 服务器 ${validated.host}:${validated.port ?? 445}`,
  };
}
