import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { checkNodeAccess, type FileQueries } from './auth/scope.js';
import { HYDRAULIC_PROJECT_SPACE_TEMPLATE } from './storage/project-spaces.js';
import { confirmSubmissionHold } from './storage/retention.js';
import { buildStorageAdminOverview } from './storage/admin-overview.js';
import type { FileApiConfig } from './config/env.js';
import type { FileRouteAdapters } from './storage/registry.js';

const NODE_ID = '11111111-1111-4111-8111-111111111111';
const VER_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const HOLD_LATEST = '44444444-4444-4444-8444-444444444444';

describe('ProjectFileSpace template, hold confirmation precision, and storage admin overview', () => {
  it('defines all 9 standard hydraulic engineering project space categories', () => {
    const discovered = new Set<string>();
    const walk = (items: typeof HYDRAULIC_PROJECT_SPACE_TEMPLATE) => {
      for (const item of items) {
        if (item.category) discovered.add(item.category);
        if (item.children) walk(item.children);
      }
    };
    walk(HYDRAULIC_PROJECT_SPACE_TEMPLATE);
    expect([...discovered].sort()).toEqual([
      'approval',
      'archive',
      'basic_data',
      'contract',
      'delivery',
      'design',
      'planning',
      'review',
      'submission',
    ]);
  });

  it('confirms only the single most-recent pending hold when holdId is omitted (no batch sweep)', async () => {
    const executedSql: string[] = [];
    const mockDb = {
      query: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        if (sql.includes('SELECT retention_state FROM fs_file_versions')) {
          return { rows: [{ retention_state: 'pending_submission' }] };
        }
        if (sql.includes('UPDATE fs_submission_holds')) {
          return { rows: [{ id: HOLD_LATEST }] };
        }
        return { rows: [] };
      }),
    } as unknown as PoolClient;

    const res = await confirmSubmissionHold(mockDb, {
      nodeId: NODE_ID,
      versionId: VER_ID,
      actorUserId: ACTOR_ID,
      holdId: null,
    });

    expect(res.retentionState).toBe('pinned_submission');
    expect(res.confirmedHoldIds).toEqual([HOLD_LATEST]);
    const holdUpdateSql = executedSql.find((s) => s.includes('UPDATE fs_submission_holds')) ?? '';
    expect(holdUpdateSql).toContain('ORDER BY created_at DESC');
    expect(holdUpdateSql).toContain('LIMIT 1');
  });

  it('aggregates managed backend mode, location health, project spaces, and retention counts for Storage Admin', async () => {
    const executedOverviewSql: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        executedOverviewSql.push(sql);
        if (sql.includes('FROM fs_locations')) {
          return {
            rows: [
              {
                id: 'space.project',
                name: '项目空间',
                category: 'project',
                mode: 'managed',
                adapter_kind: 'managed_posix',
                read_only: false,
                enabled: true,
              },
            ],
          };
        }
        if (sql.includes('FROM fs_nodes')) {
          return {
            rows: [
              {
                location_id: 'space.project',
                active_files: '12',
                active_bytes: '1048576',
                trashed_files: '2',
              },
            ],
          };
        }
        if (sql.includes('FROM fs_file_versions')) {
          return {
            rows: [
              { retention_state: 'standard', total: '8' },
              { retention_state: 'pinned_submission', total: '4' },
            ],
          };
        }
        if (sql.includes('FROM fs_remote_locations') || sql.includes('FROM fs_user_nas_credentials')) {
          return { rows: [] };
        }
        return {
          rows: [{ project_spaces: '3', resource_links: '5', active_locks: '1' }],
        };
      }),
    } as unknown as Pool;

    const fakeAdapters = {
      managed: {
        health: async () => ({
          status: 'online' as const,
          backing: 's3' as const,
        }),
      },
      externalNas: {
        health: async () => ({ status: 'online' as const, backing: 'mount' as const }),
      },
    } as unknown as FileRouteAdapters;

    const fakeConfig = {
      managedBackend: 's3',
      s3: {
        endpoint: 'http://s3.internal.local:9000',
        bucket: 'swhi-files',
        region: 'us-east-1',
        accessKeyId: 'ak',
        secretAccessKey: 'sk',
        forcePathStyle: true,
      },
      maxUploadBytes: 5 * 1024 * 1024 * 1024,
    } as FileApiConfig;

    const overview = await buildStorageAdminOverview(mockPool, fakeConfig, fakeAdapters);
    expect(overview.serviceAvailable).toBe(true);
    expect(overview.managedBackend).toBe('s3');
    expect(overview.s3EndpointHost).toBe('s3.internal.local:9000');
    expect(overview.s3Bucket).toBe('swhi-files');
    expect(overview.totalActiveFiles).toBe(12);
    expect(overview.projectSpaceCount).toBe(3);
    expect(overview.retentionCounts.pinnedSubmission).toBe(4);
    expect(overview.locations[0]?.status).toBe('online');

    const lockCountSql = executedOverviewSql.find((s) => s.includes('fs_edit_locks')) ?? '';
    const migrationPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../migrations/0014_engineering_collab_lifecycle.sql'
    );
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    const editLocksDdl =
      migrationSql.match(/CREATE TABLE IF NOT EXISTS fs_edit_locks \(([\s\S]*?)\);/)?.[1] ?? '';
    expect(editLocksDdl).toContain('expires_at');
    expect(editLocksDdl).not.toContain('status');
    expect(lockCountSql).toContain('expires_at > now()');
    expect(lockCountSql).not.toMatch(/\bstatus\s*=/i);
  });

  it('casts UUID-typed $2 parameter to ::text when comparing against TEXT column fs_node_acls.principal_id in checkNodeAccess (prevents PG 42883 text = uuid 500)', async () => {
    const capturedQueries: string[] = [];
    const strictPgMock = {
      query: vi.fn(async (sql: string) => {
        capturedQueries.push(sql);
        // Simulate PostgreSQL 16 parameter type inference: any $N cast as $N::uuid is typed as uuid
        // across the entire prepared statement and cannot be compared uncast against TEXT columns.
        const uuidTypedParams = new Set(
          [...sql.matchAll(/\$(\d+)::uuid\b/g)].map((m) => m[1]!)
        );
        for (const paramNum of uuidTypedParams) {
          const uncastTextComparison = new RegExp(
            `\\b(?:principal_id|owner_login|user_login|location_id|project_id|target_id)\\s*=\\s*\\$${paramNum}(?!::text\\b)\\b`
          );
          if (uncastTextComparison.test(sql)) {
            const err = Object.assign(new Error('operator does not exist: text = uuid'), {
              code: '42883',
            });
            throw err;
          }
        }
        return { rows: [] };
      }),
    } as unknown as FileQueries;

    const res = await checkNodeAccess(
      strictPgMock,
      { id: ACTOR_ID, login: 'engineer', roles: ['employee'] },
      NODE_ID,
      'read'
    );
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('NOT_FOUND');
    expect(capturedQueries[0]).toContain('a.principal_id = $2::text');
  });
});
