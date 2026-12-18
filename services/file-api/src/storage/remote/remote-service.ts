import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  FileNodeSchema,
  type FileListResponse,
  type FileNode,
  type StorageLocation,
} from '@swhi/system-contracts';
import type { FileApiConfig, RemoteLocationConfig } from '../../config/env.js';
import type { AuthenticatedFileSession } from '../../auth/session.js';
import type { ByteRangeRequest, ReadStreamResult } from '../adapter.js';
import { StorageError } from '../adapter.js';
import { extractExtension, inferMimeType, inlineImageFormats } from '../mime.js';
import {
  RemoteCredentialsStore,
  type CredentialPersistence,
} from './credentials-store.js';
import { SmbConnector } from './smb-connector.js';
import { SynologyConnector } from './synology-connector.js';
import {
  RemoteAuthError,
  type RemoteCredentials,
  type RemoteEntry,
  type RemoteHealth,
  type RemoteStorageConnector,
} from './types.js';

interface ConfiguredRemote {
  config: RemoteLocationConfig;
  connector: RemoteStorageConnector;
}

export interface RemoteNodeRecord {
  id: string;
  location_id: string;
  owner_scope: string;
  parent_id: string | null;
  remote_path: string;
  kind: 'file' | 'folder';
  name: string;
  size_bytes: string;
  mime_type: string;
  extension: string;
  etag: string | null;
  updated_at: Date;
}

export interface RemoteListQuery {
  locationId: string;
  parentId?: string;
  focusId?: string;
  imageStep?: 'previous' | 'next';
  search?: string;
  sort?: 'name' | 'updated' | 'size' | 'relevance';
  foldersOnly?: boolean;
  page: number;
  pageSize: number;
}

const inlineImageFormatSet = new Set(inlineImageFormats);
const HEALTH_CACHE_TTL_MS = 5000;

export class RemoteStorageService {
  private readonly locations = new Map<string, ConfiguredRemote>();
  private readonly ordered: ConfiguredRemote[] = [];
  private readonly credentials: RemoteCredentialsStore;
  private readonly healthCache = new Map<string, { expires: number; health: RemoteHealth }>();
  private readonly customConnectors?: Map<string, RemoteStorageConnector>;

  constructor(
    private readonly pool: Pool,
    private readonly config: FileApiConfig,
    customConnectors?: Map<string, RemoteStorageConnector>
  ) {
    this.customConnectors = customConnectors;
    const masterSecret = config.nasCredentialsSecret || config.serviceSecret;
    this.credentials = new RemoteCredentialsStore(pool, masterSecret);
    this.reloadLocations(config.remoteLocations ?? []);
  }

  reloadLocations(configs: readonly RemoteLocationConfig[]): void {
    this.locations.clear();
    this.ordered.length = 0;
    this.healthCache.clear();
    const configured = [...configs].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const loc of configured) {
      const connector = this.customConnectors?.get(loc.id) ?? this.createConnector(loc);
      const entry: ConfiguredRemote = { config: loc, connector };
      this.locations.set(loc.id, entry);
      this.ordered.push(entry);
    }
  }

  private createConnector(loc: RemoteLocationConfig): RemoteStorageConnector {
    if (loc.protocol === 'smb') {
      return new SmbConnector({
        host: loc.host,
        port: loc.port,
        share: loc.share,
        basePath: loc.basePath,
        authMode: loc.authMode,
        defaultDomain: loc.defaultDomain,
      });
    }
    return new SynologyConnector({ baseUrl: loc.baseUrl });
  }

  hasLocation(locationId: string): boolean {
    return this.locations.has(locationId);
  }

  getLocationConfig(locationId: string): RemoteLocationConfig | undefined {
    return this.locations.get(locationId)?.config;
  }

  clearSession(sessionId: string): void {
    this.credentials.clearSession(sessionId);
  }

  private ownerScope(entry: ConfiguredRemote, session: AuthenticatedFileSession): string {
    return entry.connector.authMode === 'none' ? '__shared__' : session.user.id;
  }

  private healthCacheKey(locationId: string, scope: string, sessionId: string): string {
    return `${locationId}:${scope}:${sessionId}`;
  }

  private invalidateHealth(locationId: string, scope: string, sessionId: string): void {
    this.healthCache.delete(this.healthCacheKey(locationId, scope, sessionId));
  }

  private async resolveCredentialsFor(
    entry: ConfiguredRemote,
    session: AuthenticatedFileSession
  ): Promise<RemoteCredentials | undefined> {
    if (entry.connector.authMode === 'none') return undefined;
    const resolved = await this.credentials.resolve(session.user.id, session.id, entry.config.id);
    if (!resolved) {
      throw new RemoteAuthError('NAS_CREDENTIALS_REQUIRED', `请先输入您的 ${entry.config.name} 账号以连接访问`);
    }
    return resolved.credentials;
  }

  private async cachedProbe(
    entry: ConfiguredRemote,
    session: AuthenticatedFileSession,
    credentials: RemoteCredentials | undefined,
    force = false
  ): Promise<RemoteHealth> {
    const scope = this.ownerScope(entry, session);
    const key = this.healthCacheKey(entry.config.id, scope, session.id);
    const cached = this.healthCache.get(key);
    if (!force && cached && cached.expires > Date.now()) return cached.health;

    const health = await entry.connector.probe(credentials);
    if (entry.connector.authMode === 'per_user' && credentials) {
      if (health.connectionStatus === 'auth_failed') {
        await this.credentials.markStatus(session.user.id, session.id, entry.config.id, 'auth_failed');
      } else if (health.connectionStatus === 'connected') {
        await this.credentials.markStatus(session.user.id, session.id, entry.config.id, 'connected');
      }
    }
    this.healthCache.set(key, { expires: Date.now() + HEALTH_CACHE_TTL_MS, health });
    return health;
  }

  async listStorageLocations(session: AuthenticatedFileSession): Promise<StorageLocation[]> {
    return Promise.all(
      this.ordered.map(async (entry): Promise<StorageLocation> => {
        const { config: loc, connector } = entry;
        const summary =
          connector.authMode === 'per_user'
            ? await this.credentials.summary(session.user.id, session.id, loc.id)
            : null;
        const resolved =
          connector.authMode === 'per_user' && summary
            ? await this.credentials.resolve(session.user.id, session.id, loc.id)
            : null;

        const health = await this.cachedProbe(entry, session, resolved?.credentials);

        return {
          id: loc.id,
          name: loc.name,
          category: 'location',
          mode: 'external_ro',
          readOnly: true,
          canCreate: false,
          status: health.status,
          backing: connector.protocol,
          authMode: connector.authMode,
          connectionStatus: health.connectionStatus,
          connectedAccount: summary?.username ?? null,
          credentialPersistence: summary?.persistence,
          capacityBytes: health.capacityBytes,
          availableBytes: health.availableBytes,
          description: loc.description || (connector.protocol === 'synology' ? '群晖 NAS（按个人账号只读）' : 'SMB 共享（只读）'),
        };
      })
    );
  }

  async connect(
    locationId: string,
    session: AuthenticatedFileSession,
    input: { username: string; password: string; domain?: string; persistence: CredentialPersistence },
    requestId: string
  ): Promise<{ ok: true; location: StorageLocation } | { ok: false; statusCode: number; code: string; message: string }> {
    const entry = this.locations.get(locationId);
    if (!entry) {
      return { ok: false, statusCode: 404, code: 'LOCATION_NOT_FOUND', message: '未找到该远程存储位置' };
    }
    if (entry.connector.authMode !== 'per_user') {
      return { ok: false, statusCode: 400, code: 'NO_CREDENTIALS_NEEDED', message: '该位置为免密共享，无需绑定个人账号' };
    }

    const creds: RemoteCredentials = {
      username: input.username.trim(),
      password: input.password,
      domain: input.domain?.trim() ?? '',
    };
    const verified = await entry.connector.verifyCredentials(creds);
    if (!verified.ok) {
      await this.pool.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.nas.connect', 'location', $3, 'denied', $4, $5::jsonb)`,
        [session.user.id, session.user.login, locationId, requestId, JSON.stringify({ code: verified.code, username: creds.username })]
      );
      return {
        ok: false,
        statusCode: verified.code === 'AUTH_FAILED' ? 401 : 503,
        code: verified.code === 'AUTH_FAILED' ? 'NAS_AUTH_FAILED' : 'MOUNT_UNAVAILABLE',
        message: verified.message ?? '无法验证 NAS 账号，请核对后重试',
      };
    }

    // If switching accounts, clear old cached refs for this user+location
    const prev = await this.credentials.resolve(session.user.id, session.id, locationId);
    if (prev && prev.username !== creds.username) {
      await entry.connector.disconnectSession?.(prev.credentials).catch(() => {});
      await this.pool.query(
        'DELETE FROM fs_remote_node_refs WHERE location_id = $1 AND owner_scope = $2',
        [locationId, session.user.id]
      );
    }

    await this.credentials.save(session.user, session.id, locationId, creds, input.persistence);
    this.invalidateHealth(locationId, this.ownerScope(entry, session), session.id);

    await this.pool.query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1, $2, 'files.nas.connect', 'location', $3, 'success', $4, $5::jsonb)`,
      [session.user.id, session.user.login, locationId, requestId, JSON.stringify({ persistence: input.persistence, username: creds.username })]
    );

    const locations = await this.listStorageLocations(session);
    const updated = locations.find((item) => item.id === locationId)!;
    return { ok: true, location: updated };
  }

  async disconnect(
    locationId: string,
    session: AuthenticatedFileSession,
    requestId: string
  ): Promise<boolean> {
    const entry = this.locations.get(locationId);
    if (!entry) return false;
    const prev = await this.credentials.resolve(session.user.id, session.id, locationId);
    if (prev) {
      await entry.connector.disconnectSession?.(prev.credentials).catch(() => {});
    }
    await this.credentials.remove(session.user.id, session.id, locationId);
    await this.pool.query(
      'DELETE FROM fs_remote_node_refs WHERE location_id = $1 AND owner_scope = $2',
      [locationId, session.user.id]
    );
    this.invalidateHealth(locationId, this.ownerScope(entry, session), session.id);

    await this.pool.query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
       VALUES ($1, $2, 'files.nas.disconnect', 'location', $3, 'success', $4)`,
      [session.user.id, session.user.login, locationId, requestId]
    );
    return true;
  }

  async testConnection(
    locationId: string,
    session: AuthenticatedFileSession
  ): Promise<StorageLocation | null> {
    const entry = this.locations.get(locationId);
    if (!entry) return null;
    this.invalidateHealth(locationId, this.ownerScope(entry, session), session.id);
    const locations = await this.listStorageLocations(session);
    return locations.find((item) => item.id === locationId) ?? null;
  }

  private mapRemoteNode(row: RemoteNodeRecord, ownerLabel: string): FileNode {
    const sizeBytes = Number(row.size_bytes ?? 0);
    const virtualPath = `/${row.remote_path}`;
    const isFile = row.kind === 'file';
    const updatedIso = row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString();
    return FileNodeSchema.parse({
      id: row.id,
      resourceRef: {
        resourceId: `swhi:remote:${row.id}`,
        kind: row.kind,
        appId: this.config.appId,
        locationId: row.location_id,
        name: row.name,
        mimeType: row.mime_type,
        sizeBytes,
        etag: row.etag ?? undefined,
        version: 1,
        route: `/location/${encodeURIComponent(row.location_id)}?node=${row.id}`,
      },
      locationId: row.location_id,
      parentId: row.parent_id,
      kind: row.kind,
      name: row.name,
      virtualPath,
      mimeType: row.mime_type,
      extension: row.extension,
      sizeBytes,
      sha256: null,
      etag: row.etag,
      version: 1,
      ownerLogin: ownerLabel,
      isFavorite: false,
      tags: [],
      capabilities: isFile ? ['open', 'preview', 'download'] : ['open'],
      canBrowseLocation: true,
      readOnly: true,
      status: 'active',
      createdAt: updatedIso,
      updatedAt: updatedIso,
      trashedAt: null,
    });
  }

  async findNodeById(
    nodeId: string,
    session: AuthenticatedFileSession
  ): Promise<{ record: RemoteNodeRecord; node: FileNode; entry: ConfiguredRemote } | null> {
    const { rows } = await this.pool.query<RemoteNodeRecord>(
      `SELECT id, location_id, owner_scope, parent_id, remote_path, kind, name,
              size_bytes, mime_type, extension, etag, updated_at
       FROM fs_remote_node_refs
       WHERE id = $1 AND (owner_scope = '__shared__' OR owner_scope = $2)`,
      [nodeId, session.user.id]
    );
    const record = rows[0];
    if (!record) return null;
    const entry = this.locations.get(record.location_id);
    if (!entry) return null;
    if (entry.connector.authMode === 'per_user' && record.owner_scope !== session.user.id) return null;

    const ownerLabel = entry.connector.authMode === 'none' ? 'shared' : session.user.login;
    return { record, node: this.mapRemoteNode(record, ownerLabel), entry };
  }

  private async upsertChildren(
    locationId: string,
    ownerScope: string,
    parentId: string | null,
    entries: RemoteEntry[]
  ): Promise<RemoteNodeRecord[]> {
    const livePaths = entries.map((item) => item.remotePath);

    // Prune stale cached children under this parent when a remote NAS file/folder was deleted or renamed (FS-31).
    if (livePaths.length === 0) {
      await this.pool.query(
        `DELETE FROM fs_remote_node_refs
         WHERE location_id = $1 AND owner_scope = $2 AND parent_id IS NOT DISTINCT FROM $3::uuid`,
        [locationId, ownerScope, parentId]
      );
      return [];
    }

    await this.pool.query(
      `DELETE FROM fs_remote_node_refs
       WHERE location_id = $1
         AND owner_scope = $2
         AND parent_id IS NOT DISTINCT FROM $3::uuid
         AND NOT (remote_path = ANY($4::text[]))`,
      [locationId, ownerScope, parentId, livePaths]
    );

    const ids: string[] = [];
    const paths: string[] = [];
    const kinds: string[] = [];
    const names: string[] = [];
    const sizes: number[] = [];
    const mimes: string[] = [];
    const exts: string[] = [];
    const etags: (string | null)[] = [];
    const updatedAts: string[] = [];

    for (const item of entries) {
      ids.push(randomUUID());
      paths.push(item.remotePath);
      kinds.push(item.kind);
      names.push(item.name);
      sizes.push(item.sizeBytes);
      mimes.push(item.kind === 'file' ? inferMimeType(item.name) : 'inode/directory');
      exts.push(item.kind === 'file' ? extractExtension(item.name) : '');
      etags.push(item.etag);
      updatedAts.push(item.updatedAt.toISOString());
    }

    const { rows } = await this.pool.query<RemoteNodeRecord>(
      `INSERT INTO fs_remote_node_refs (
         id, location_id, owner_scope, parent_id, remote_path, kind, name,
         size_bytes, mime_type, extension, etag, updated_at
       )
       SELECT
         u.id, $1, $2, $3::uuid, u.remote_path, u.kind, u.name,
         u.size_bytes, u.mime_type, u.extension, u.etag, u.updated_at
       FROM unnest(
         $4::uuid[], $5::text[], $6::text[], $7::text[],
         $8::bigint[], $9::text[], $10::text[], $11::text[], $12::timestamptz[]
       ) AS u(id, remote_path, kind, name, size_bytes, mime_type, extension, etag, updated_at)
       ON CONFLICT (location_id, owner_scope, remote_path) DO UPDATE SET
         parent_id = EXCLUDED.parent_id,
         kind = EXCLUDED.kind,
         name = EXCLUDED.name,
         size_bytes = EXCLUDED.size_bytes,
         mime_type = EXCLUDED.mime_type,
         extension = EXCLUDED.extension,
         etag = EXCLUDED.etag,
         updated_at = EXCLUDED.updated_at
       RETURNING id, location_id, owner_scope, parent_id, remote_path, kind, name,
                 size_bytes, mime_type, extension, etag, updated_at`,
      [locationId, ownerScope, parentId, ids, paths, kinds, names, sizes, mimes, exts, etags, updatedAts]
    );
    return rows;
  }

  private async buildBreadcrumbs(
    entry: ConfiguredRemote,
    parentId: string | null,
    ownerScope: string
  ): Promise<Array<{ id: string | null; name: string }>> {
    const crumbs: Array<{ id: string | null; name: string }> = [{ id: null, name: entry.config.name }];
    if (!parentId) return crumbs;
    const { rows } = await this.pool.query<{ id: string; name: string; depth: number }>(
      `WITH RECURSIVE trail AS (
         SELECT id, parent_id, name, 0 AS depth
         FROM fs_remote_node_refs
         WHERE id = $1 AND location_id = $2 AND owner_scope = $3
         UNION ALL
         SELECT r.id, r.parent_id, r.name, t.depth + 1
         FROM fs_remote_node_refs r
         JOIN trail t ON r.id = t.parent_id
         WHERE t.depth < 32
       )
       SELECT id, name, depth FROM trail ORDER BY depth DESC`,
      [parentId, entry.config.id, ownerScope]
    );
    for (const row of rows) crumbs.push({ id: row.id, name: row.name });
    return crumbs;
  }

  async listDirectory(
    query: RemoteListQuery,
    session: AuthenticatedFileSession
  ): Promise<FileListResponse> {
    const entry = this.locations.get(query.locationId);
    if (!entry) throw new StorageError('NOT_FOUND', 'Remote storage location not found', 404);

    const scope = this.ownerScope(entry, session);
    const creds = await this.resolveCredentialsFor(entry, session);

    let remotePath = '';
    const parentId = query.parentId ?? null;
    if (parentId) {
      const { rows } = await this.pool.query<RemoteNodeRecord>(
        `SELECT id, location_id, owner_scope, parent_id, remote_path, kind, name,
                size_bytes, mime_type, extension, etag, updated_at
         FROM fs_remote_node_refs
         WHERE id = $1 AND location_id = $2 AND owner_scope = $3`,
        [parentId, entry.config.id, scope]
      );
      const parent = rows[0];
      if (!parent || parent.kind !== 'folder') {
        throw new StorageError('NOT_FOUND', 'Remote parent folder not found', 404);
      }
      remotePath = parent.remote_path;
    }

    let rawEntries: RemoteEntry[];
    try {
      rawEntries = await entry.connector.listDirectory(remotePath, creds);
    } catch (err) {
      if (err instanceof RemoteAuthError && entry.connector.authMode === 'per_user') {
        await this.credentials.markStatus(session.user.id, session.id, entry.config.id, 'auth_failed');
        this.invalidateHealth(entry.config.id, scope, session.id);
      }
      throw err;
    }

    const records = await this.upsertChildren(entry.config.id, scope, parentId, rawEntries);
    const ownerLabel = entry.connector.authMode === 'none' ? 'shared' : session.user.login;
    let nodes = records.map((row) => this.mapRemoteNode(row, ownerLabel));

    if (query.foldersOnly) {
      nodes = nodes.filter((n) => n.kind === 'folder');
    }
    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      nodes = nodes.filter(
        (n) => n.name.toLowerCase().includes(needle) || n.virtualPath.toLowerCase().includes(needle)
      );
    }

    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      if (query.sort === 'updated') return b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name);
      if (query.sort === 'size') return b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });

    const total = nodes.length;
    let page = query.page;
    let adjacentImageId: string | null | undefined;

    if (query.focusId) {
      const idx = nodes.findIndex((item) => item.id === query.focusId);
      if (query.imageStep && idx >= 0) {
        const step = query.imageStep === 'next' ? 1 : -1;
        let foundIndex = -1;
        for (let i = idx + step; i >= 0 && i < nodes.length; i += step) {
          const cand = nodes[i]!;
          const mime = cand.mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
          if (cand.kind === 'file' && inlineImageFormatSet.has(`${cand.extension}:${mime}`)) {
            foundIndex = i;
            break;
          }
        }
        adjacentImageId = foundIndex >= 0 ? nodes[foundIndex]!.id : null;
        if (foundIndex >= 0) page = Math.floor(foundIndex / query.pageSize) + 1;
      } else if (idx >= 0) {
        page = Math.floor(idx / query.pageSize) + 1;
      }
    }

    const start = (page - 1) * query.pageSize;
    const paged = nodes.slice(start, start + query.pageSize);
    const breadcrumbs = await this.buildBreadcrumbs(entry, parentId, scope);

    return {
      items: paged,
      breadcrumbs,
      total,
      canCreate: false,
      page,
      pageSize: query.pageSize,
      ...(adjacentImageId !== undefined ? { adjacentImageId } : {}),
    };
  }

  async openReadStreamById(
    nodeId: string,
    session: AuthenticatedFileSession,
    range?: ByteRangeRequest,
    signal?: AbortSignal
  ): Promise<{ record: RemoteNodeRecord; result: ReadStreamResult }> {
    const found = await this.findNodeById(nodeId, session);
    if (!found) throw new StorageError('NOT_FOUND', 'Remote file not found', 404);
    if (found.record.kind !== 'file') throw new StorageError('NOT_FOUND', 'Requested resource is not a file', 400);

    const creds = await this.resolveCredentialsFor(found.entry, session);
    try {
      const result = await found.entry.connector.openReadStream(found.record.remote_path, range, creds, signal);
      return { record: found.record, result };
    } catch (err) {
      if (err instanceof RemoteAuthError && found.entry.connector.authMode === 'per_user') {
        await this.credentials.markStatus(session.user.id, session.id, found.entry.config.id, 'auth_failed');
        this.invalidateHealth(found.entry.config.id, this.ownerScope(found.entry, session), session.id);
      }
      throw err;
    }
  }

  async statById(
    nodeId: string,
    session: AuthenticatedFileSession
  ): Promise<{ record: RemoteNodeRecord; sizeBytes: number } | null> {
    const found = await this.findNodeById(nodeId, session);
    if (!found || found.record.kind !== 'file') return null;
    const creds = await this.resolveCredentialsFor(found.entry, session);
    const st = await found.entry.connector.stat(found.record.remote_path, creds);
    if (!st.exists || st.kind !== 'file') {
      // Remote file was deleted or renamed outside SWHI; prune stale ref so subsequent lookups see honest missing state
      await this.pool
        .query('DELETE FROM fs_remote_node_refs WHERE id = $1', [found.record.id])
        .catch(() => {});
      return null;
    }
    const updatedRecord: RemoteNodeRecord = {
      ...found.record,
      size_bytes: String(st.sizeBytes),
      etag: st.etag ?? found.record.etag,
      updated_at: st.updatedAt,
    };
    if (
      String(st.sizeBytes) !== String(found.record.size_bytes) ||
      (st.etag && st.etag !== found.record.etag)
    ) {
      await this.pool
        .query(
          `UPDATE fs_remote_node_refs
           SET size_bytes = $2, etag = $3, updated_at = $4
           WHERE id = $1`,
          [found.record.id, st.sizeBytes, updatedRecord.etag, st.updatedAt]
        )
        .catch(() => {});
    }
    return { record: updatedRecord, sizeBytes: st.sizeBytes };
  }
}
