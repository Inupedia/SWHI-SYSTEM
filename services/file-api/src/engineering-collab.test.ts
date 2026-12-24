import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FileAclAction } from '@swhi/system-contracts';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import {
  baselineActionsForPermission,
  computeEffectiveAclActions,
  type AncestorAclNode,
  type NodeAclRule,
} from './auth/acl-evaluator.js';
import {
  ACL_ROLE_PRESETS,
  nodeActions,
  type ScopedFileNode,
} from './auth/scope.js';
import { fileCsrfToken, sha256Hex } from './auth/session.js';
import { evaluateTrashedVersionPolicy } from './auth/version-access.js';
import type { FileApiConfig } from './config/env.js';
import {
  PostgresOutboxEventBus,
  mapOutboxRecord,
  outboxRowToNodeChangedEvent,
  type OutboxRecordRow,
} from './events/outbox.js';
import { matchesIfMatch } from './http/idempotency.js';
import { ManagedPosixStorageAdapter } from './storage/adapter.js';
import {
  propagateUpstreamVersionChange,
  type DependencyRelationType,
  type DependencyReviewStatus,
} from './storage/dependencies.js';
import { clampEditLockTtl, evaluateEditLockMutationPolicy } from './storage/edit-locks.js';
import type { FileRouteAdapters } from './storage/registry.js';
import { deriveRetentionState, type VersionRetentionState } from './storage/retention.js';

const ORIGIN = 'http://127.0.0.1:3083';
const SESSION_COOKIE_NAME = 'swhi_files_session';
const PROVIDER_TOKEN = 'p'.repeat(40);

const GEO_USER = {
  id: '10000000-0000-4000-8000-000000000001',
  login: 'geologist',
  displayName: '地质工程师张工',
  roles: ['employee', 'discipline:geology'],
  token: 'g'.repeat(40),
};
const HYD_USER = {
  id: '10000000-0000-4000-8000-000000000002',
  login: 'hydraulic',
  displayName: '水工工程师李工',
  roles: ['employee', 'discipline:hydraulic'],
  token: 'h'.repeat(40),
};
const OUTSIDER = {
  id: '10000000-0000-4000-8000-000000000003',
  login: 'charlie',
  displayName: '外部访客',
  roles: ['employee'],
  token: 'c'.repeat(40),
};
const ADMIN_USER = {
  id: '10000000-0000-4000-8000-000000000004',
  login: 'admin',
  displayName: '项目负责人王总',
  roles: ['admin', 'project:lead'],
  token: 'a'.repeat(40),
};

const USERS_BY_TOKEN_HASH = new Map(
  [GEO_USER, HYD_USER, OUTSIDER, ADMIN_USER].map((u) => [sha256Hex(u.token), u])
);
const USERS_BY_ID = new Map([GEO_USER, HYD_USER, OUTSIDER, ADMIN_USER].map((u) => [u.id, u]));

function authHeaders(user: typeof GEO_USER, extra: Record<string, string> = {}) {
  return {
    origin: ORIGIN,
    cookie: `${SESSION_COOKIE_NAME}=${user.token}`,
    'x-csrf-token': fileCsrfToken(user.token, makeConfig('/tmp')),
    ...extra,
  };
}

function makeConfig(managedRoot: string): FileApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3003,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_collab_test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'files.workspace',
    serviceSecret: 's'.repeat(40),
    appId: 'files.workspace',
    audienceOrigin: ORIGIN,
    providerToken: PROVIDER_TOKEN,
    sessionCookieName: SESSION_COOKIE_NAME,
    trustedOrigins: [ORIGIN],
    managedStorageRoot: managedRoot,
    externalNasRoot: path.join(managedRoot, 'external'),
    externalNasRequireMount: false,
    externalMounts: {},
    remoteLocations: [],
    maxUploadBytes: 10 * 1024 * 1024,
  };
}

function makeActivePlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async () => null),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    })),
  };
}

// ---------------------------------------------------------------------------
// 1. Pure Policy Unit Tests (P0-1, P0-3, P1-2, P1-3, P1-4)
// ---------------------------------------------------------------------------

describe('P1-2 Directory ACL & Inheritance Evaluation Matrix', () => {
  const root: AncestorAclNode = { id: 'root', depth: 2, aclInherit: true };
  const disciplineDir: AncestorAclNode = { id: 'dir-geo', depth: 1, aclInherit: true };
  const fileNode: AncestorAclNode = { id: 'file-dwg', depth: 0, aclInherit: true };

  it('inherits space baseline when no explicit ACL rules exist (backwards-compatible)', () => {
    const actions = computeEffectiveAclActions({
      spaceBaseline: baselineActionsForPermission('write', false),
      ancestors: [fileNode, disciplineDir, root],
      rules: [],
      isPersonalOwner: false,
      isSpaceAdmin: false,
      locationReadOnly: false,
      directlyShared: false,
    });
    expect(actions.has('browse')).toBe(true);
    expect(actions.has('edit')).toBe(true);
    expect(actions.has('submit')).toBe(true);
    expect(actions.has('manage')).toBe(false);
  });

  it('enforces deny > allow precedence at the same directory depth', () => {
    const rules: NodeAclRule[] = [
      {
        nodeId: 'dir-geo',
        principalType: 'role',
        principalId: 'discipline:geology',
        effect: 'allow',
        actions: [...ACL_ROLE_PRESETS.submitter],
        inherit: true,
      },
      {
        nodeId: 'dir-geo',
        principalType: 'user',
        principalId: GEO_USER.id,
        effect: 'deny',
        actions: ['delete', 'submit'],
        inherit: true,
      },
    ];
    const actions = computeEffectiveAclActions({
      spaceBaseline: baselineActionsForPermission('write', false),
      ancestors: [fileNode, disciplineDir, root],
      rules,
      isPersonalOwner: false,
      isSpaceAdmin: false,
      locationReadOnly: false,
      directlyShared: false,
    });
    expect(actions.has('edit')).toBe(true);
    expect(actions.has('submit')).toBe(false);
    expect(actions.has('delete')).toBe(false);
  });

  it('clears ancestor permissions at aclInherit=false boundary for external contractor subfolder', () => {
    const contractorSubdir: AncestorAclNode = { id: 'dir-ext', depth: 1, aclInherit: false };
    const rules: NodeAclRule[] = [
      {
        nodeId: 'dir-ext',
        principalType: 'user',
        principalId: OUTSIDER.id,
        effect: 'allow',
        actions: ['browse', 'preview', 'download'],
        inherit: true,
      },
    ];

    // Regular member loses inherited write baseline once entering aclInherit=false boundary without explicit rule
    const regularMemberActions = computeEffectiveAclActions({
      spaceBaseline: baselineActionsForPermission('write', false),
      ancestors: [fileNode, contractorSubdir, root],
      rules: [],
      isPersonalOwner: false,
      isSpaceAdmin: false,
      locationReadOnly: false,
      directlyShared: false,
    });
    expect([...regularMemberActions]).toEqual([]);

    // External contractor explicitly granted read-only inside that isolated folder gets exact actions
    const contractorActions = computeEffectiveAclActions({
      spaceBaseline: [],
      ancestors: [fileNode, contractorSubdir, root],
      rules,
      isPersonalOwner: false,
      isSpaceAdmin: false,
      locationReadOnly: false,
      directlyShared: false,
    });
    expect([...contractorActions].sort()).toEqual(['browse', 'download', 'preview']);

    // Space admin always retains manage so isolated folders can never be orphaned
    const adminActions = computeEffectiveAclActions({
      spaceBaseline: baselineActionsForPermission('admin', false),
      ancestors: [fileNode, contractorSubdir, root],
      rules: [],
      isPersonalOwner: false,
      isSpaceAdmin: true,
      locationReadOnly: false,
      directlyShared: false,
    });
    expect(adminActions.has('manage')).toBe(true);
  });

  it('strips all mutating actions on read-only mounts and maps engineering NodeActions accurately', () => {
    const roActions = computeEffectiveAclActions({
      spaceBaseline: baselineActionsForPermission('admin', false),
      ancestors: [fileNode],
      rules: [],
      isPersonalOwner: false,
      isSpaceAdmin: true,
      locationReadOnly: true,
      directlyShared: false,
    });
    expect(roActions.has('browse')).toBe(true);
    expect(roActions.has('download')).toBe(true);
    expect(roActions.has('edit')).toBe(false);
    expect(roActions.has('submit')).toBe(false);
    expect(roActions.has('manage')).toBe(false);

    const sampleNode = {
      id: 'n1',
      location_id: 'space.project',
      parent_id: null,
      kind: 'file' as const,
      name: 'tunnel.dwg',
      virtual_path: '/tunnel.dwg',
      normalized_name: 'tunnel.dwg',
      extension: 'dwg',
      mime_type: 'application/acad',
      size_bytes: '1024',
      storage_key: 'k',
      sha256: null,
      etag: '"e1"',
      external_fingerprint: null,
      external_identity: null,
      version: 3,
      status: 'active' as const,
      acl_inherit: true,
      owner_user_id: GEO_USER.id,
      owner_login: GEO_USER.login,
      owner_display_name: GEO_USER.displayName,
      created_at: new Date(),
      updated_at: new Date(),
      trashed_at: null,
      purge_started_at: null,
      location_category: 'project',
      location_read_only: false,
      location_adapter_kind: 'managed_posix',
      membership: 'write' as const,
      directly_shared: false,
      hidden_by_parent: false,
    };

    const submitterCap = nodeActions(
      sampleNode,
      GEO_USER,
      new Set<FileAclAction>(['browse', 'preview', 'download', 'edit', 'submit', 'manage'])
    );
    expect(submitterCap).toContain('checkout');
    expect(submitterCap).toContain('submit');
    expect(submitterCap).toContain('manageAcl');
    expect(submitterCap).not.toContain('delete');
  });
});

describe('P0-1 Formal Submission Trash-Resilience Policy Matrix', () => {
  const cases: Array<{
    name: string;
    input: Parameters<typeof evaluateTrashedVersionPolicy>[0];
    expected: ReturnType<typeof evaluateTrashedVersionPolicy>;
  }> = [
    {
      name: 'trashed file + pinned_submission + live space read -> allowed via retention',
      input: {
        nodeStatus: 'trashed',
        hiddenByParent: false,
        purgeStarted: false,
        retentionState: 'pinned_submission',
        hasLiveNodeReadAccess: true,
        hasAuthorizedSubmissionLink: false,
      },
      expected: { allowed: true, accessibleViaRetention: true },
    },
    {
      name: 'ancestor-folder trashed + archived + submission link authorization -> allowed via retention',
      input: {
        nodeStatus: 'active',
        hiddenByParent: true,
        purgeStarted: false,
        retentionState: 'archived',
        hasLiveNodeReadAccess: false,
        hasAuthorizedSubmissionLink: true,
      },
      expected: { allowed: true, accessibleViaRetention: true },
    },
    {
      name: 'trashed file + pinned_submission + UNAUTHORIZED user -> FORBIDDEN (never bypasses auth)',
      input: {
        nodeStatus: 'trashed',
        hiddenByParent: false,
        purgeStarted: false,
        retentionState: 'pinned_submission',
        hasLiveNodeReadAccess: false,
        hasAuthorizedSubmissionLink: false,
      },
      expected: { allowed: false, reason: 'FORBIDDEN', accessibleViaRetention: false },
    },
    {
      name: 'trashed file + standard version + authorized user -> NOT_FOUND',
      input: {
        nodeStatus: 'trashed',
        hiddenByParent: false,
        purgeStarted: false,
        retentionState: 'standard',
        hasLiveNodeReadAccess: true,
        hasAuthorizedSubmissionLink: false,
      },
      expected: { allowed: false, reason: 'NOT_FOUND', accessibleViaRetention: false },
    },
    {
      name: 'trashed file + unconfirmed pending_submission + authorized user -> NOT_FOUND',
      input: {
        nodeStatus: 'trashed',
        hiddenByParent: false,
        purgeStarted: false,
        retentionState: 'pending_submission',
        hasLiveNodeReadAccess: true,
        hasAuthorizedSubmissionLink: false,
      },
      expected: { allowed: false, reason: 'NOT_FOUND', accessibleViaRetention: false },
    },
    {
      name: 'purge started + pinned_submission -> NOT_FOUND',
      input: {
        nodeStatus: 'trashed',
        hiddenByParent: false,
        purgeStarted: true,
        retentionState: 'pinned_submission',
        hasLiveNodeReadAccess: true,
        hasAuthorizedSubmissionLink: true,
      },
      expected: { allowed: false, reason: 'NOT_FOUND', accessibleViaRetention: false },
    },
  ];

  for (const tc of cases) {
    it(tc.name, () => {
      expect(evaluateTrashedVersionPolicy(tc.input)).toEqual(tc.expected);
    });
  }
});

describe('P0-3 Retention Lifecycle State Machine & P1-3 Edit Lock Policy', () => {
  it('transitions standard -> pending_submission -> pinned_submission -> standard on withdrawal while keeping archived immutable', () => {
    expect(
      deriveRetentionState({
        currentState: 'standard',
        activeSubmissionLinkCount: 0,
        activePendingHoldCount: 1,
      })
    ).toBe('pending_submission');

    expect(
      deriveRetentionState({
        currentState: 'pending_submission',
        activeSubmissionLinkCount: 1,
        activePendingHoldCount: 0,
      })
    ).toBe('pinned_submission');

    // Without preservePinnedWithoutLinks (explicit withdrawal releaseRetention=1), downgrades to standard
    expect(
      deriveRetentionState({
        currentState: 'pinned_submission',
        activeSubmissionLinkCount: 0,
        activePendingHoldCount: 0,
        preservePinnedWithoutLinks: false,
      })
    ).toBe('standard');

    // With preservePinnedWithoutLinks (normal unlink without withdrawal), preserves pinned_submission
    expect(
      deriveRetentionState({
        currentState: 'pinned_submission',
        activeSubmissionLinkCount: 0,
        activePendingHoldCount: 0,
        preservePinnedWithoutLinks: true,
      })
    ).toBe('pinned_submission');

    // Archived never downgrades
    expect(
      deriveRetentionState({
        currentState: 'archived',
        activeSubmissionLinkCount: 0,
        activePendingHoldCount: 0,
        preservePinnedWithoutLinks: false,
      })
    ).toBe('archived');
  });

  it('enforces exclusive CAD edit-lock ownership, lock token, and strict If-Match when locked', () => {
    const now = new Date('2026-12-18T10:00:00.000Z');
    const activeLock = {
      holderUserId: GEO_USER.id,
      holderLogin: GEO_USER.login,
      lockToken: 'lock-secret-1',
      clientApp: 'autocad',
      expiresAt: new Date('2026-12-18T11:00:00.000Z'),
    };

    // Another user blocked with EDIT_LOCKED
    expect(
      evaluateEditLockMutationPolicy({
        lock: activeLock,
        actorUserId: HYD_USER.id,
        currentEtag: '"etag-v3"',
        now,
      })
    ).toMatchObject({ allowed: false, code: 'EDIT_LOCKED' });

    // Lock holder missing token -> EDIT_LOCK_TOKEN_REQUIRED
    expect(
      evaluateEditLockMutationPolicy({
        lock: activeLock,
        actorUserId: GEO_USER.id,
        currentEtag: '"etag-v3"',
        now,
      })
    ).toMatchObject({ allowed: false, code: 'EDIT_LOCK_TOKEN_REQUIRED' });

    // Lock holder with token but missing If-Match -> CONFLICT (P1-3 strict precondition!)
    expect(
      evaluateEditLockMutationPolicy({
        lock: activeLock,
        actorUserId: GEO_USER.id,
        providedLockToken: 'lock-secret-1',
        providedIfMatch: undefined,
        currentEtag: '"etag-v3"',
        now,
      })
    ).toMatchObject({ allowed: false, code: 'CONFLICT' });

    // matchesIfMatch with required: true rejects undefined header
    expect(matchesIfMatch(undefined, '"etag-v3"', { required: true })).toBe(false);
    expect(matchesIfMatch('"etag-v3"', '"etag-v3"', { required: true })).toBe(true);

    // Lock holder with valid token + matching ETag -> allowed
    expect(
      evaluateEditLockMutationPolicy({
        lock: activeLock,
        actorUserId: GEO_USER.id,
        providedLockToken: 'lock-secret-1',
        providedIfMatch: '"etag-v3"',
        currentEtag: '"etag-v3"',
        now,
      })
    ).toEqual({ allowed: true });

    // Expired lock auto-passes
    expect(
      evaluateEditLockMutationPolicy({
        lock: { ...activeLock, expiresAt: new Date('2026-12-18T09:59:59.000Z') },
        actorUserId: HYD_USER.id,
        currentEtag: '"etag-v3"',
        now,
      })
    ).toEqual({ allowed: true });

    expect(clampEditLockTtl(10)).toBe(60);
    expect(clampEditLockTtl(999_999)).toBe(86_400);
    expect(clampEditLockTtl(undefined)).toBe(1800);
  });

  it('maps Transactional Outbox records and dispatches committed rows to live SSE listeners', () => {
    const row: OutboxRecordRow = {
      seq: '42',
      event_id: '20000000-0000-4000-8000-000000000042',
      event_type: 'dependency.upstream_changed',
      location_id: 'space.project',
      parent_id: null,
      node_id: '30000000-0000-4000-8000-000000000001',
      version_id: '40000000-0000-4000-8000-000000000004',
      action: 'dependency.upstream_changed',
      actor_user_id: GEO_USER.id,
      visibility: { locationCategory: 'project', ownerUserId: GEO_USER.id, ownerLogin: GEO_USER.login },
      payload: { newVersion: 4, impactedCount: 1 },
      created_at: new Date('2026-12-18T10:05:00.000Z'),
      dispatched_at: null,
    };

    const dto = mapOutboxRecord(row);
    expect(dto.seq).toBe(42);
    expect(dto.eventType).toBe('dependency.upstream_changed');
    expect(outboxRowToNodeChangedEvent(row)).toMatchObject({
      seq: 42,
      action: 'dependency.upstream_changed',
      nodeId: row.node_id,
    });

    const stubPool = { query: vi.fn(async () => ({ rows: [], rowCount: 0 })) } as unknown as Pool;
    const bus = new PostgresOutboxEventBus(stubPool);
    const received: number[] = [];
    const unsubscribe = bus.subscribe((evt) => {
      if (typeof evt.seq === 'number') received.push(evt.seq);
    });
    bus.dispatchCommittedRows([row]);
    unsubscribe();
    expect(received).toEqual([42]);
  });
});

// ---------------------------------------------------------------------------
// 2. End-to-End Fastify Route Suite: Section 7 Hydraulic Engineering Workflow
//    (Stateful in-memory PG test double + real ManagedPosixStorageAdapter; zero Docker!)
// ---------------------------------------------------------------------------

interface MockNode {
  id: string;
  location_id: string;
  parent_id: string | null;
  kind: 'file' | 'folder';
  name: string;
  normalized_name: string;
  extension: string | null;
  mime_type: string;
  size_bytes: string;
  storage_key: string | null;
  sha256: string | null;
  etag: string | null;
  version: number;
  status: 'active' | 'trashed' | 'missing';
  acl_inherit: boolean;
  owner_user_id: string;
  owner_login: string;
  owner_display_name: string;
  created_at: Date;
  updated_at: Date;
  trashed_at: Date | null;
  purge_started_at: Date | null;
}

interface MockVersion {
  id: string;
  node_id: string;
  version: number;
  storage_key: string;
  size_bytes: string;
  sha256: string | null;
  etag: string | null;
  mime_type: string;
  retention_state: VersionRetentionState;
  created_by_user_id: string;
  created_at: Date;
}

interface MockHold {
  id: string;
  node_id: string;
  version_id: string;
  actor_user_id: string;
  intent_session_id: string | null;
  status: 'pending' | 'confirmed' | 'released' | 'expired';
  expires_at: Date;
  confirmed_link_id: string | null;
  created_at: Date;
  updated_at: Date;
}

interface MockLink {
  id: string;
  node_id: string;
  version_id: string | null;
  target_type: string;
  target_id: string;
  project_id: string | null;
  purpose: 'reference' | 'submission' | 'attachment';
  created_by_user_id: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

interface MockGrant {
  id: string;
  resource_id: string;
  version_id: string | null;
  subject_type: 'user' | 'role';
  subject_id: string;
  actions: Array<'preview' | 'download'>;
  access_tier: 'full';
  watermark: boolean;
  source_type: 'submission' | 'review' | 'delivery';
  source_id: string;
  project_id: string | null;
  granted_by_user_id: string;
  granted_by_login: string;
  revoked_at: Date | null;
}

interface MockEditLock {
  node_id: string;
  lock_token: string;
  holder_user_id: string;
  holder_login: string;
  holder_display_name: string;
  client_app: string;
  client_host: string | null;
  base_version_id: string | null;
  base_etag: string | null;
  reason: string;
  acquired_at: Date;
  renewed_at: Date;
  expires_at: Date;
}

interface MockDependency {
  id: string;
  upstream_node_id: string;
  upstream_version_id: string;
  downstream_node_id: string;
  downstream_version_id: string | null;
  relation_type: DependencyRelationType;
  downstream_discipline: string | null;
  owner_user_id: string;
  owner_login: string;
  project_id: string | null;
  review_required: boolean;
  review_status: DependencyReviewStatus;
  note: string;
  created_at: Date;
  updated_at: Date;
}

function createStatefulMockPool() {
  const now = new Date();
  const locations = new Map<string, { id: string; category: string; read_only: boolean; adapter_kind: string; enabled: boolean }>([
    ['space.project', { id: 'space.project', category: 'project', read_only: false, adapter_kind: 'managed_posix', enabled: true }],
  ]);

  const memberships = new Map<string, 'read' | 'write' | 'admin'>([
    [`space.project:${GEO_USER.id}`, 'write'],
    [`space.project:${HYD_USER.id}`, 'write'],
    [`space.project:${ADMIN_USER.id}`, 'admin'],
  ]);

  const nodes = new Map<string, MockNode>();
  const versions = new Map<string, MockVersion>();
  const holds = new Map<string, MockHold>();
  const links = new Map<string, MockLink>();
  const grants = new Map<string, MockGrant>();
  const editLocks = new Map<string, MockEditLock>();
  const dependencies = new Map<string, MockDependency>();
  const outbox: OutboxRecordRow[] = [];
  const cursors = new Map<string, number>();
  let outboxSeq = 0;

  function isHiddenByParent(parentId: string | null): boolean {
    let curr = parentId;
    while (curr) {
      const parent = nodes.get(curr);
      if (!parent) return false;
      if (parent.status !== 'active') return true;
      curr = parent.parent_id;
    }
    return false;
  }

  function toScopedNode(
    node: MockNode,
    userId: string,
    userLogin = '',
    roles: string[] = []
  ): ScopedFileNode & { matched_grants: unknown[] } {
    const loc = locations.get(node.location_id)!;
    const membership = memberships.get(`${node.location_id}:${userId}`) ?? null;
    const currentVer = [...versions.values()]
      .filter((v) => v.node_id === node.id)
      .sort((a, b) => Number(b.version === node.version) - Number(a.version === node.version) || b.version - a.version)[0];
    const matchedGrants = [...grants.values()]
      .filter(
        (g) =>
          g.resource_id === node.id &&
          g.revoked_at === null &&
          ((g.subject_type === 'user' && (g.subject_id === userId || (userLogin && g.subject_id === userLogin))) ||
            (g.subject_type === 'role' && roles.includes(g.subject_id)))
      )
      .map((g) => ({
        id: g.id,
        versionId: g.version_id,
        subjectType: g.subject_type,
        subjectId: g.subject_id,
        actions: g.actions,
        accessTier: g.access_tier,
        watermark: g.watermark,
        sourceType: g.source_type,
        sourceId: g.source_id,
        sourceSeq: null,
        projectId: g.project_id,
        grantedByLogin: g.granted_by_login,
      }));
    return {
      ...node,
      extension: node.extension ?? '',
      virtual_path: `/${node.name}`,
      external_fingerprint: null,
      external_identity: null,
      location_category: loc.category,
      location_read_only: loc.read_only,
      location_adapter_kind: loc.adapter_kind,
      membership,
      directly_shared: matchedGrants.length > 0,
      hidden_by_parent: isHiddenByParent(node.parent_id),
      current_version_id: currentVer?.id ?? null,
      matched_grants: matchedGrants,
    };
  }

  function ok<T extends QueryResultRow>(rows: T[]): QueryResult<T> {
    return { rows, rowCount: rows.length, command: 'SELECT', oid: 0, fields: [] } as unknown as QueryResult<T>;
  }

  async function runQuery(rawSql: string, params: unknown[] = []): Promise<QueryResult<QueryResultRow>> {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock')) {
      return ok([]);
    }

    // Session authentication
    if (sql.includes('FROM fs_business_sessions') && sql.includes('token_hash = $1')) {
      const user = USERS_BY_TOKEN_HASH.get(String(params[0]));
      if (!user) return ok([]);
      return ok([
        {
          id: `sess-${user.login}`,
          platform_business_session_id: `pbs-${user.login}`,
          user_id: user.id,
          user_login: user.login,
          user_display_name: user.displayName,
          user_roles: user.roles,
          granted_capabilities: ['window:title'],
          expires_at: new Date(Date.now() + 3_600_000),
        },
      ]);
    }

    // Provider actor lookup
    if (sql.includes('FROM fs_business_sessions') && sql.includes('user_id = $1')) {
      const user = USERS_BY_ID.get(String(params[0]));
      if (!user) return ok([]);
      return ok([
        {
          user_id: user.id,
          user_login: user.login,
          user_display_name: user.displayName,
          user_roles: user.roles,
        },
      ]);
    }

    // Location lock helper
    if (sql === 'SELECT location_id FROM fs_nodes WHERE id = $1') {
      const n = nodes.get(String(params[0]));
      return ok(n ? [{ location_id: n.location_id }] : []);
    }

    // checkNodeAccess / loadAuthorizeNodeRow query
    if (sql.includes('FROM fs_nodes n') && sql.includes('JOIN fs_locations l ON l.id = n.location_id') && sql.includes('WHERE n.id = $1')) {
      const n = nodes.get(String(params[0]));
      if (!n) return ok([]);
      const userId = params[1] ? String(params[1]) : '';
      const userLogin = params[2] ? String(params[2]) : '';
      const roles = Array.isArray(params[3]) ? (params[3] as string[]) : [];
      return ok([toScopedNode(n, userId, userLogin, roles)]);
    }

    // Ancestor chain for ACL evaluation
    if (sql.includes('WITH RECURSIVE chain AS') && sql.includes('acl_inherit')) {
      const result: Array<{ id: string; depth: number; acl_inherit: boolean }> = [];
      let curr = nodes.get(String(params[0]));
      let depth = 0;
      while (curr) {
        result.push({ id: curr.id, depth, acl_inherit: curr.acl_inherit });
        curr = curr.parent_id ? nodes.get(curr.parent_id) : undefined;
        depth += 1;
      }
      return ok(result);
    }

    // fs_node_acls query (no explicit overrides in baseline flow)
    if (sql.includes('FROM fs_node_acls')) {
      return ok([]);
    }

    // Audit inserts
    if (sql.startsWith('INSERT INTO fs_audit_events')) {
      return ok([]);
    }

    // Remote ref fallback check
    if (sql.includes('FROM fs_remote_node_refs')) {
      return ok([]);
    }

    // Current version query
    if (sql.includes('FROM fs_file_versions') && sql.includes('ORDER BY (version = $2) DESC')) {
      const nodeId = String(params[0]);
      const targetVersion = Number(params[1]);
      const matches = [...versions.values()]
        .filter((v) => v.node_id === nodeId)
        .sort((a, b) => Number(b.version === targetVersion) - Number(a.version === targetVersion) || b.version - a.version);
      return ok(matches.slice(0, 1));
    }

    // Specific version lookup (node_id + id OR id + node_id)
    if (sql.includes('FROM fs_file_versions') && sql.includes('WHERE node_id = $1 AND id = $2')) {
      const v = versions.get(String(params[1]));
      return ok(v && v.node_id === String(params[0]) ? [v] : []);
    }
    if (sql.includes('FROM fs_file_versions') && sql.includes('WHERE id = $1 AND node_id = $2')) {
      const v = versions.get(String(params[0]));
      return ok(v && v.node_id === String(params[1]) ? [v] : []);
    }
    if (sql.includes('SELECT retention_state FROM fs_file_versions WHERE id = $1')) {
      const v = versions.get(String(params[0]));
      return ok(v ? [{ retention_state: v.retention_state }] : []);
    }

    // Update retention_state
    if (sql.startsWith("UPDATE fs_file_versions SET retention_state = 'pending_submission' WHERE id = $1")) {
      const v = versions.get(String(params[0]));
      if (v) v.retention_state = 'pending_submission';
      return ok([]);
    }
    if (sql.startsWith("UPDATE fs_file_versions SET retention_state = 'pinned_submission' WHERE id = $1")) {
      const v = versions.get(String(params[0]));
      if (v) v.retention_state = 'pinned_submission';
      return ok([]);
    }
    if (sql.startsWith('UPDATE fs_file_versions SET retention_state = $2 WHERE id = $1')) {
      const v = versions.get(String(params[0]));
      if (v) v.retention_state = params[1] as VersionRetentionState;
      return ok([]);
    }

    // Submission holds
    if (sql.startsWith('INSERT INTO fs_submission_holds')) {
      const hold: MockHold = {
        id: crypto.randomUUID(),
        node_id: String(params[0]),
        version_id: String(params[1]),
        actor_user_id: String(params[2]),
        intent_session_id: (params[3] as string | null) ?? null,
        status: 'pending',
        expires_at: new Date(Date.now() + Number(params[4]) * 60_000),
        confirmed_link_id: null,
        created_at: new Date(),
        updated_at: new Date(),
      };
      holds.set(hold.id, hold);
      return ok([hold]);
    }
    if (sql.startsWith('SELECT * FROM fs_submission_holds WHERE id = $1')) {
      const h = holds.get(String(params[0]));
      return ok(h ? [h] : []);
    }
    if (sql.startsWith("UPDATE fs_submission_holds SET status = 'released'")) {
      const h = holds.get(String(params[0]));
      if (h) {
        h.status = 'released';
        h.updated_at = new Date();
      }
      return ok(h ? [h] : []);
    }
    if (sql.startsWith("UPDATE fs_submission_holds SET status = 'confirmed'")) {
      const confirmed: Array<{ id: string }> = [];
      for (const h of holds.values()) {
        const matchesSpecific = sql.includes('WHERE id = $2')
          ? h.id === String(params[1]) && h.version_id === String(params[2])
          : h.version_id === String(params[1]);
        if (matchesSpecific && h.status === 'pending') {
          h.status = 'confirmed';
          h.confirmed_link_id = (params[0] as string | null) ?? null;
          h.updated_at = new Date();
          confirmed.push({ id: h.id });
        }
      }
      return ok(confirmed);
    }

    // Retention counts for recomputeVersionRetentionState
    if (sql.includes('AS submission_links') && sql.includes('AS pending_holds')) {
      const versionId = String(params[0]);
      const submissionLinks = [...links.values()].filter(
        (l) => l.version_id === versionId && l.purpose === 'submission'
      ).length;
      const pendingHolds = [...holds.values()].filter(
        (h) => h.version_id === versionId && h.status === 'pending' && h.expires_at.getTime() > Date.now()
      ).length;
      return ok([{ submission_links: String(submissionLinks), pending_holds: String(pendingHolds) }]);
    }

    // Unified fs_grants inserts & revocations for submission links
    if (sql.startsWith('INSERT INTO fs_grants')) {
      const subjectType = sql.includes("VALUES ($1, $2::uuid, 'role'") ? 'role' : 'user';
      const grant: MockGrant = {
        id: crypto.randomUUID(),
        resource_id: String(params[0]),
        version_id: (params[1] as string | null) ?? null,
        subject_type: subjectType,
        subject_id: String(params[2]),
        actions: ['preview', 'download'],
        access_tier: 'full',
        watermark: false,
        source_type: params[3] as MockGrant['source_type'],
        source_id: String(params[4]),
        project_id: (params[5] as string | null) ?? null,
        granted_by_user_id: String(params[6]),
        granted_by_login: String(params[7] ?? 'system'),
        revoked_at: null,
      };
      grants.set(grant.id, grant);
      return ok([grant]);
    }
    if (sql.startsWith('UPDATE fs_grants')) {
      const sourceId = String(params[0]);
      for (const g of grants.values()) {
        if (g.source_id === sourceId && g.revoked_at === null) {
          g.revoked_at = new Date();
        }
      }
      return ok([]);
    }

    // Resource links CRUD
    if (sql.includes('FROM fs_resource_links') && sql.includes('target_type = $3')) {
      const found = [...links.values()].find(
        (l) =>
          l.node_id === String(params[0]) &&
          l.version_id === (params[1] ?? null) &&
          l.target_type === String(params[2]) &&
          l.target_id === String(params[3])
      );
      return ok(found ? [found] : []);
    }
    if (sql.startsWith('INSERT INTO fs_resource_links')) {
      const link: MockLink = {
        id: crypto.randomUUID(),
        node_id: String(params[0]),
        version_id: (params[1] as string | null) ?? null,
        target_type: String(params[2]),
        target_id: String(params[3]),
        project_id: (params[4] as string | null) ?? null,
        purpose: params[5] as MockLink['purpose'],
        created_by_user_id: String(params[6]),
        metadata: JSON.parse(String(params[7] ?? '{}')),
        created_at: new Date(),
      };
      links.set(link.id, link);
      return ok([link]);
    }
    if (sql.startsWith('SELECT * FROM fs_resource_links WHERE id = $1')) {
      const l = links.get(String(params[0]));
      return ok(l ? [l] : []);
    }
    if (sql.startsWith('DELETE FROM fs_resource_links WHERE id = $1')) {
      links.delete(String(params[0]));
      return ok([]);
    }

    // Node meta for hold release
    if (sql.includes('SELECT n.location_id, n.parent_id, n.owner_user_id, n.owner_login, l.category AS location_category')) {
      const n = nodes.get(String(params[0]));
      if (!n) return ok([]);
      const loc = locations.get(n.location_id)!;
      return ok([
        {
          location_id: n.location_id,
          parent_id: n.parent_id,
          owner_user_id: n.owner_user_id,
          owner_login: n.owner_login,
          location_category: loc.category,
        },
      ]);
    }

    // Subtree retention protection (trash permanent purge)
    if (sql.includes('SELECT id FROM subtree') && !sql.includes('AS protected')) {
      return ok([{ id: String(params[0]) }]);
    }
    if (sql.includes('AS protected') && sql.includes('fs_file_versions')) {
      const rootId = String(params[0]);
      const hasProtectedVersions = [...versions.values()].some(
        (v) =>
          v.node_id === rootId &&
          (v.retention_state === 'pinned_submission' || v.retention_state === 'archived')
      );
      const hasPendingHolds = [...holds.values()].some(
        (h) => h.node_id === rootId && h.status === 'pending' && h.expires_at.getTime() > Date.now()
      );
      const hasResourceLinks = [...links.values()].some((l) => l.node_id === rootId);
      const hasDeps = [...dependencies.values()].some((d) => d.upstream_node_id === rootId);
      return ok([{ protected: hasProtectedVersions || hasPendingHolds || hasResourceLinks || hasDeps }]);
    }

    // Edit locks CRUD
    if (sql.startsWith('SELECT') && sql.includes('FROM fs_edit_locks') && sql.includes('WHERE node_id = $1')) {
      const lock = editLocks.get(String(params[0]));
      if (!lock) return ok([]);
      if (sql.includes('expires_at > now()') && lock.expires_at.getTime() <= Date.now()) {
        return ok([]);
      }
      return ok([lock]);
    }
    if (sql.startsWith('INSERT INTO fs_edit_locks')) {
      const lock: MockEditLock = {
        node_id: String(params[0]),
        lock_token: crypto.randomUUID(),
        holder_user_id: String(params[1]),
        holder_login: String(params[2]),
        holder_display_name: String(params[3]),
        client_app: String(params[4]),
        client_host: (params[5] as string | null) ?? null,
        base_version_id: (params[6] as string | null) ?? null,
        base_etag: (params[7] as string | null) ?? null,
        reason: String(params[8] ?? ''),
        acquired_at: new Date(),
        renewed_at: new Date(),
        expires_at: new Date(Date.now() + Number(params[9]) * 1000),
      };
      editLocks.set(lock.node_id, lock);
      return ok([lock]);
    }
    if (sql.startsWith('UPDATE fs_edit_locks SET')) {
      const lock = editLocks.get(String(params[0]));
      if (!lock) return ok([]);
      if (sql.includes('client_app = $2')) {
        lock.client_app = String(params[1]);
        if (params[2]) lock.client_host = String(params[2]);
        if (params[3]) lock.reason = String(params[3]);
        lock.expires_at = new Date(Date.now() + Number(params[4]) * 1000);
        lock.renewed_at = new Date();
      } else {
        lock.expires_at = new Date(Date.now() + Number(params[1]) * 1000);
        lock.renewed_at = new Date();
      }
      return ok([lock]);
    }
    if (sql.startsWith('DELETE FROM fs_edit_locks WHERE node_id = $1')) {
      editLocks.delete(String(params[0]));
      return ok([]);
    }

    // Version dependencies CRUD + impact
    if (sql.includes('FROM fs_version_dependencies WHERE upstream_version_id = $1 AND downstream_node_id = $2')) {
      const found = [...dependencies.values()].find(
        (d) =>
          d.upstream_version_id === String(params[0]) &&
          d.downstream_node_id === String(params[1]) &&
          d.relation_type === String(params[2])
      );
      return ok(found ? [found] : []);
    }
    if (sql.startsWith('INSERT INTO fs_version_dependencies')) {
      const dep: MockDependency = {
        id: crypto.randomUUID(),
        upstream_node_id: String(params[0]),
        upstream_version_id: String(params[1]),
        downstream_node_id: String(params[2]),
        downstream_version_id: (params[3] as string | null) ?? null,
        relation_type: params[4] as DependencyRelationType,
        downstream_discipline: (params[5] as string | null) ?? null,
        owner_user_id: String(params[6]),
        owner_login: String(params[7]),
        project_id: (params[8] as string | null) ?? null,
        review_required: Boolean(params[9]),
        review_status: 'current',
        note: String(params[10] ?? ''),
        created_at: new Date(),
        updated_at: new Date(),
      };
      dependencies.set(dep.id, dep);
      return ok([dep]);
    }
    if (sql.startsWith('UPDATE fs_version_dependencies SET review_status = CASE WHEN review_required')) {
      const upstreamNodeId = String(params[0]);
      const newVersionId = String(params[1]);
      const updated: MockDependency[] = [];
      for (const dep of dependencies.values()) {
        if (
          dep.upstream_node_id === upstreamNodeId &&
          dep.upstream_version_id !== newVersionId &&
          dep.review_status === 'current'
        ) {
          if (dep.review_required) dep.review_status = 'review_needed';
          dep.updated_at = new Date();
          updated.push(dep);
        }
      }
      return ok(updated);
    }
    if (sql.includes('SELECT id, name, version FROM fs_nodes WHERE id = $1')) {
      const n = nodes.get(String(params[0]));
      return ok(n ? [{ id: n.id, name: n.name, version: n.version }] : []);
    }
    if (sql.includes('SELECT id FROM fs_file_versions WHERE node_id = $1 ORDER BY (version = $2) DESC')) {
      const nodeId = String(params[0]);
      const targetVer = Number(params[1]);
      const match = [...versions.values()]
        .filter((v) => v.node_id === nodeId)
        .sort((a, b) => Number(b.version === targetVer) - Number(a.version === targetVer) || b.version - a.version)[0];
      return ok(match ? [{ id: match.id }] : []);
    }
    if (sql.includes('FROM fs_version_dependencies d JOIN fs_file_versions uv ON uv.id = d.upstream_version_id')) {
      const upstreamNodeId = String(params[0]);
      const rows = [...dependencies.values()]
        .filter((d) => d.upstream_node_id === upstreamNodeId)
        .map((d) => {
          const uv = versions.get(d.upstream_version_id)!;
          const dn = nodes.get(d.downstream_node_id)!;
          return {
            ...d,
            upstream_version_number: uv.version,
            upstream_retention_state: uv.retention_state,
            downstream_name: dn.name,
            downstream_location_id: dn.location_id,
            downstream_status: dn.status,
          };
        });
      return ok(rows);
    }
    if (sql.startsWith('SELECT * FROM fs_version_dependencies WHERE id = $1')) {
      const d = dependencies.get(String(params[0]));
      return ok(d ? [d] : []);
    }
    if (sql.startsWith('UPDATE fs_version_dependencies SET review_status = $2')) {
      const d = dependencies.get(String(params[0]));
      if (!d) return ok([]);
      d.review_status = params[1] as DependencyReviewStatus;
      if (params[2]) d.upstream_version_id = String(params[2]);
      if (params[3]) d.downstream_version_id = String(params[3]);
      if (params[4] !== null && params[4] !== undefined) d.note = String(params[4]);
      d.updated_at = new Date();
      return ok([d]);
    }

    // Outbox table & consumer cursors (P1-4)
    if (sql.startsWith('INSERT INTO fs_event_outbox')) {
      outboxSeq += 1;
      const rec: OutboxRecordRow = {
        seq: String(outboxSeq),
        event_id: crypto.randomUUID(),
        event_type: params[0] as OutboxRecordRow['event_type'],
        location_id: String(params[1]),
        parent_id: (params[2] as string | null) ?? null,
        node_id: (params[3] as string | null) ?? null,
        version_id: (params[4] as string | null) ?? null,
        action: String(params[5]),
        actor_user_id: (params[6] as string | null) ?? null,
        visibility: JSON.parse(String(params[7] ?? '{}')),
        payload: JSON.parse(String(params[8] ?? '{}')),
        created_at: new Date(),
        dispatched_at: null,
      };
      outbox.push(rec);
      return ok([rec]);
    }
    if (sql.includes('FROM fs_event_consumer_cursors WHERE consumer_id = $1')) {
      const seq = cursors.get(String(params[0]));
      return ok(seq !== undefined ? [{ last_seq: String(seq) }] : []);
    }
    if (sql.includes('FROM fs_event_outbox WHERE seq > $1')) {
      const afterSeq = Number(params[0]);
      const limit = Number(params[params.length - 1]);
      let filtered = outbox.filter((r) => Number(r.seq) > afterSeq);
      if (sql.includes('event_type = ANY($2::text[])')) {
        const types = params[1] as string[];
        filtered = filtered.filter((r) => types.includes(r.event_type));
      }
      return ok(filtered.slice(0, limit));
    }
    if (sql.startsWith('INSERT INTO fs_event_consumer_cursors')) {
      const consumerId = String(params[0]);
      const lastSeq = Math.max(cursors.get(consumerId) ?? 0, Number(params[1]));
      cursors.set(consumerId, lastSeq);
      return ok([{ consumer_id: consumerId, last_seq: String(lastSeq) }]);
    }

    // Trash / update node
    if (sql.startsWith('UPDATE fs_nodes SET') && sql.includes("status = 'trashed'")) {
      const n = nodes.get(String(params[0]));
      if (n) {
        n.status = 'trashed';
        n.trashed_at = new Date();
        n.updated_at = new Date();
      }
      return ok(n ? [n] : []);
    }
    if (sql.startsWith('UPDATE fs_nodes SET name = $2')) {
      const n = nodes.get(String(params[0]));
      if (n) {
        n.name = String(params[1]);
        n.normalized_name = String(params[2]);
        n.updated_at = new Date();
      }
      return ok(n ? [n] : []);
    }

    return ok([]);
  }

  const client: Partial<PoolClient> = {
    query: runQuery as unknown as PoolClient['query'],
    release: () => {},
  };

  const pool = {
    query: runQuery,
    connect: async () => client as PoolClient,
  } as unknown as Pool;

  return {
    pool,
    state: { locations, memberships, nodes, versions, holds, links, editLocks, dependencies, outbox, cursors, now },
  };
}

describe('Section 7 Hydraulic Engineering Collaboration Workflow (P0-1..P2-1)', () => {
  let tmpDir = '';
  let managed: ManagedPosixStorageAdapter;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let mockDb: ReturnType<typeof createStatefulMockPool>;

  const folderId = '50000000-0000-4000-8000-000000000001';
  const geoFileId = '50000000-0000-4000-8000-000000000010';
  const hydFileId = '50000000-0000-4000-8000-000000000020';
  const geoV3Id = '60000000-0000-4000-8000-000000000003';
  const geoV4Id = '60000000-0000-4000-8000-000000000004';
  const hydV1Id = '60000000-0000-4000-8000-000000000011';

  beforeAll(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-collab-test-'));
    managed = new ManagedPosixStorageAdapter(path.join(tmpDir, 'managed'));
    await managed.ensureReady();

    mockDb = createStatefulMockPool();
    const now = new Date();

    // Seed parent folder + Geology DWG (V3) + Hydraulic DWG (V1)
    mockDb.state.nodes.set(folderId, {
      id: folderId,
      location_id: 'space.project',
      parent_id: null,
      kind: 'folder',
      name: '地质专业成果目录',
      normalized_name: '地质专业成果目录',
      extension: null,
      mime_type: 'inode/directory',
      size_bytes: '0',
      storage_key: null,
      sha256: null,
      etag: '"etag-folder-1"',
      version: 1,
      status: 'active',
      acl_inherit: true,
      owner_user_id: GEO_USER.id,
      owner_login: GEO_USER.login,
      owner_display_name: GEO_USER.displayName,
      created_at: now,
      updated_at: now,
      trashed_at: null,
      purge_started_at: null,
    });

    const v3Bytes = Buffer.from('GEOLOGY-TUNNEL-3-PROFILE-V3-CONTENT');
    const v3Stored = await managed.putBuffer(v3Bytes);
    const v3Etag = v3Stored.etag;

    mockDb.state.nodes.set(geoFileId, {
      id: geoFileId,
      location_id: 'space.project',
      parent_id: folderId,
      kind: 'file',
      name: '3号隧洞工程地质剖面图.dwg',
      normalized_name: '3号隧洞工程地质剖面图.dwg',
      extension: 'dwg',
      mime_type: 'application/octet-stream',
      size_bytes: String(v3Bytes.length),
      storage_key: v3Stored.storageKey,
      sha256: v3Stored.sha256,
      etag: v3Etag,
      version: 3,
      status: 'active',
      acl_inherit: true,
      owner_user_id: GEO_USER.id,
      owner_login: GEO_USER.login,
      owner_display_name: GEO_USER.displayName,
      created_at: now,
      updated_at: now,
      trashed_at: null,
      purge_started_at: null,
    });

    mockDb.state.versions.set(geoV3Id, {
      id: geoV3Id,
      node_id: geoFileId,
      version: 3,
      storage_key: v3Stored.storageKey,
      size_bytes: String(v3Bytes.length),
      sha256: v3Stored.sha256,
      etag: v3Etag,
      mime_type: 'application/octet-stream',
      retention_state: 'standard',
      created_by_user_id: GEO_USER.id,
      created_at: now,
    });

    const hydBytes = Buffer.from('HYDRAULIC-LINING-V1-CONTENT');
    const hydStored = await managed.putBuffer(hydBytes);
    const hydEtag = hydStored.etag;

    mockDb.state.nodes.set(hydFileId, {
      id: hydFileId,
      location_id: 'space.project',
      parent_id: null,
      kind: 'file',
      name: '3号隧洞衬砌结构图.dwg',
      normalized_name: '3号隧洞衬砌结构图.dwg',
      extension: 'dwg',
      mime_type: 'application/octet-stream',
      size_bytes: String(hydBytes.length),
      storage_key: hydStored.storageKey,
      sha256: hydStored.sha256,
      etag: hydEtag,
      version: 1,
      status: 'active',
      acl_inherit: true,
      owner_user_id: HYD_USER.id,
      owner_login: HYD_USER.login,
      owner_display_name: HYD_USER.displayName,
      created_at: now,
      updated_at: now,
      trashed_at: null,
      purge_started_at: null,
    });

    mockDb.state.versions.set(hydV1Id, {
      id: hydV1Id,
      node_id: hydFileId,
      version: 1,
      storage_key: hydStored.storageKey,
      size_bytes: String(hydBytes.length),
      sha256: hydStored.sha256,
      etag: hydEtag,
      mime_type: 'application/octet-stream',
      retention_state: 'standard',
      created_by_user_id: HYD_USER.id,
      created_at: now,
    });

    const adapters = {
      managed,
      externalNas: { mode: 'external_ro' },
      mounts: new Map(),
    } as unknown as FileRouteAdapters;

    app = await buildApp({
      pool: mockDb.pool,
      config: makeConfig(tmpDir),
      platformClient: makeActivePlatformClient(),
      adapters,
      enableBackgroundWorkers: false,
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (tmpDir) await fsp.rm(tmpDir, { recursive: true, force: true });
  });

  it('enforces P0-2 explicit versionId + 409 VERSION_CONFLICT and P0-3 3-stage hold/release/confirm lifecycle', async () => {
    const geoNode = mockDb.state.nodes.get(geoFileId)!;

    // 1. Omitting versionId on purpose='submission' is rejected with 400 VALIDATION_ERROR
    const missingVerRes = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: authHeaders(GEO_USER),
      payload: { nodeId: geoFileId, mode: 'pinned', purpose: 'submission' },
    });
    expect(missingVerRes.statusCode).toBe(400);
    expect(missingVerRes.json().error.code).toBe('VALIDATION_ERROR');

    // 2. Stale expectedEtag detects concurrent upload drift -> 409 VERSION_CONFLICT
    const staleEtagRes = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: authHeaders(GEO_USER),
      payload: {
        nodeId: geoFileId,
        mode: 'pinned',
        purpose: 'submission',
        versionId: geoV3Id,
        expectedEtag: '"stale-etag-from-old-picker"',
      },
    });
    expect(staleEtagRes.statusCode).toBe(409);
    expect(staleEtagRes.json().error.code).toBe('VERSION_CONFLICT');

    // 3. Stage 1: Picker stages V3 -> creates temporary pending_submission hold (NOT permanent pinned_submission!)
    const stageRes = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: authHeaders(GEO_USER),
      payload: {
        nodeId: geoFileId,
        mode: 'pinned',
        purpose: 'submission',
        versionId: geoV3Id,
        expectedEtag: geoNode.etag,
        intentSessionId: 'intent-cancel-test',
      },
    });
    expect(stageRes.statusCode, stageRes.body).toBe(201);
    const stageBody = stageRes.json();
    expect(stageBody.retentionState).toBe('pending_submission');
    expect(stageBody.holdId).toBeTruthy();
    expect(mockDb.state.versions.get(geoV3Id)!.retention_state).toBe('pending_submission');

    // 4. Stage 3 Compensation: user cancels submission dialog -> release hold downgrades back to 'standard'!
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/references/holds/${stageBody.holdId}/release`,
      headers: authHeaders(GEO_USER),
    });
    expect(cancelRes.statusCode, cancelRes.body).toBe(200);
    expect(cancelRes.json()).toMatchObject({ ok: true, status: 'released', retentionState: 'standard' });
    expect(mockDb.state.versions.get(geoV3Id)!.retention_state).toBe('standard');

    // 5. Re-stage V3 and complete Stage 2 business commit via POST /api/v1/internal/links -> upgrades to pinned_submission!
    const stage2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: authHeaders(GEO_USER),
      payload: {
        nodeId: geoFileId,
        mode: 'pinned',
        purpose: 'submission',
        versionId: geoV3Id,
        expectedEtag: geoNode.etag,
        intentSessionId: 'intent-formal-v3',
      },
    });
    expect(stage2Res.statusCode).toBe(201);
    const { ref: pinnedV3Ref, holdId: confirmedHoldId } = stage2Res.json();

    const commitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/links',
      headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
      payload: {
        actorUserId: GEO_USER.id,
        ref: pinnedV3Ref,
        targetType: 'pm.submission',
        targetId: 'SUB-TUNNEL-3-V3',
        projectId: 'PROJ-HYD-01',
        purpose: 'submission',
        holdId: confirmedHoldId,
        authorizedUserIds: [HYD_USER.id],
        authorizedRoles: ['discipline:hydraulic'],
      },
    });
    expect(commitRes.statusCode, commitRes.body).toBe(201);
    expect(commitRes.json().retentionState).toBe('pinned_submission');
    expect(mockDb.state.versions.get(geoV3Id)!.retention_state).toBe('pinned_submission');
    expect(mockDb.state.outbox.some((e) => e.event_type === 'submission.confirmed')).toBe(true);
  });

  it('enforces P0-1 trashed file & trashed ancestor folder submission access with strict live auth', async () => {
    const pinnedV3Ref = {
      v: 1,
      resourceId: geoFileId,
      revision: { mode: 'pinned' as const, versionId: geoV3Id },
    };
    const latestRef = {
      v: 1,
      resourceId: geoFileId,
      revision: { mode: 'latest' as const },
    };

    // Move parent folder to Trash (ancestor-hidden scenario!)
    mockDb.state.nodes.get(folderId)!.status = 'trashed';
    try {
      // Hydraulic Engineer resolves pinned V3 -> available via retention, 'reveal' omitted
      const hydResolve = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: authHeaders(HYD_USER),
        payload: { ref: pinnedV3Ref },
      });
      expect(hydResolve.statusCode, hydResolve.body).toBe(200);
      expect(hydResolve.json()).toMatchObject({
        status: 'available',
        metadata: {
          accessibleViaRetention: true,
          version: 3,
          retentionState: 'pinned_submission',
          sourceNodeStatus: 'active',
        },
      });
      expect(hydResolve.json().actions).toContain('download');
      expect(hydResolve.json().actions).not.toContain('reveal');

      // Hydraulic Engineer downloads exact V3 bytes -> 200 OK
      const hydDownload = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${geoFileId}/versions/${geoV3Id}/content`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=${HYD_USER.token}` },
      });
      expect(hydDownload.statusCode, hydDownload.body).toBe(200);
      expect(hydDownload.body).toBe('GEOLOGY-TUNNEL-3-PROFILE-V3-CONTENT');

      // Unauthorized Charlie resolves AND attempts download -> FORBIDDEN (NEVER leaks trashed submission!)
      const charlieResolve = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: authHeaders(OUTSIDER),
        payload: { ref: pinnedV3Ref },
      });
      expect(charlieResolve.statusCode).toBe(200);
      expect(charlieResolve.json()).toMatchObject({ status: 'unavailable', reason: 'FORBIDDEN' });

      const charlieDownload = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${geoFileId}/versions/${geoV3Id}/content`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=${OUTSIDER.token}` },
      });
      expect(charlieDownload.statusCode).toBe(403);
      expect(charlieDownload.json().error.code).toBe('FORBIDDEN');

      // Non-submission latest ref on trashed/ancestor-trashed file stays unavailable (NOT_FOUND)
      const latestResolve = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: authHeaders(HYD_USER),
        payload: { ref: latestRef },
      });
      expect(latestResolve.statusCode).toBe(200);
      expect(latestResolve.json()).toMatchObject({ status: 'unavailable', reason: 'NOT_FOUND' });

      // Direct file trash: still resolvable via retention with sourceNodeStatus='trashed', and permanent purge blocked 409 CONFLICT
      mockDb.state.nodes.get(folderId)!.status = 'active';
      mockDb.state.nodes.get(geoFileId)!.status = 'trashed';

      const directTrashResolve = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: authHeaders(HYD_USER),
        payload: { ref: pinnedV3Ref },
      });
      expect(directTrashResolve.statusCode).toBe(200);
      expect(directTrashResolve.json()).toMatchObject({
        status: 'available',
        metadata: {
          accessibleViaRetention: true,
          sourceNodeStatus: 'trashed',
        },
      });

      const purgeBlocked = await app.inject({
        method: 'DELETE',
        url: `/api/v1/nodes/${geoFileId}?permanent=1`,
        headers: authHeaders(GEO_USER),
      });
      expect(purgeBlocked.statusCode).toBe(409);
      expect(purgeBlocked.json().error.code).toBe('CONFLICT');
    } finally {
      mockDb.state.nodes.get(folderId)!.status = 'active';
      mockDb.state.nodes.get(geoFileId)!.status = 'active';
    }
  });

  it('executes P1-3 CAD collaborative edit lock checkout, cross-user block, renew, checkin, and admin force-release', async () => {
    const geoNode = mockDb.state.nodes.get(geoFileId)!;

    // 1. Geologist checks out DWG for AutoCAD editing
    const checkoutRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoFileId}/lock/checkout`,
      headers: authHeaders(GEO_USER, { 'if-match': geoNode.etag! }),
      payload: { clientApp: 'autocad', ttlSeconds: 3600, reason: '更新围岩类别分界线' },
    });
    expect(checkoutRes.statusCode, checkoutRes.body).toBe(200);
    const { lockToken } = checkoutRes.json();
    expect(lockToken).toBeTruthy();

    // 2. Hydraulic Engineer trying to checkout or rename gets 409 EDIT_LOCKED
    const hydCheckout = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoFileId}/lock/checkout`,
      headers: authHeaders(HYD_USER),
      payload: { clientApp: 'autocad' },
    });
    expect(hydCheckout.statusCode).toBe(409);
    expect(hydCheckout.json().error.code).toBe('EDIT_LOCKED');

    const hydRename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${geoFileId}`,
      headers: authHeaders(HYD_USER, { 'if-match': geoNode.etag! }),
      payload: { name: '非法改名.dwg' },
    });
    expect(hydRename.statusCode).toBe(409);
    expect(hydRename.json().error.code).toBe('EDIT_LOCKED');

    // 3. Holder trying to mutate without X-Edit-Lock-Token gets 409 EDIT_LOCK_TOKEN_REQUIRED
    const noTokenRename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${geoFileId}`,
      headers: authHeaders(GEO_USER, { 'if-match': geoNode.etag! }),
      payload: { name: '缺令牌.dwg' },
    });
    expect(noTokenRename.statusCode).toBe(409);
    expect(noTokenRename.json().error.code).toBe('EDIT_LOCK_TOKEN_REQUIRED');

    // 4. Renew lock + checkin cleanly
    const renewRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoFileId}/lock/renew`,
      headers: authHeaders(GEO_USER, { 'x-edit-lock-token': lockToken }),
      payload: { ttlSeconds: 7200 },
    });
    expect(renewRes.statusCode).toBe(200);

    const checkinRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoFileId}/lock/checkin`,
      headers: authHeaders(GEO_USER, { 'x-edit-lock-token': lockToken, 'if-match': geoNode.etag! }),
      payload: { comment: '完成地质剖面修订' },
    });
    expect(checkinRes.statusCode, checkinRes.body).toBe(200);
    expect(checkinRes.json()).toMatchObject({ ok: true, checkedIn: true });

    // 5. Admin force-release when lock holder is absent
    const secondCheckout = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoFileId}/lock/checkout`,
      headers: authHeaders(GEO_USER),
      payload: { clientApp: 'autocad' },
    });
    expect(secondCheckout.statusCode).toBe(200);

    const adminForce = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoFileId}/lock/release`,
      headers: authHeaders(ADMIN_USER),
      payload: { force: true, reason: '工程师出差应急解锁' },
    });
    expect(adminForce.statusCode, adminForce.body).toBe(200);
    expect(adminForce.json()).toEqual({ ok: true, released: true });
    expect(mockDb.state.editLocks.has(geoFileId)).toBe(false);
  });

  it('tracks P2-1 version dependencies, flags review_needed on V4 publish, and exposes P1-4 durable outbox pull + ack', async () => {
    // 1. Hydraulic Engineer registers design_input dependency on Geology V3
    const depRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${hydFileId}/dependencies`,
      headers: authHeaders(HYD_USER),
      payload: {
        upstreamNodeId: geoFileId,
        upstreamVersionId: geoV3Id,
        relationType: 'design_input',
        downstreamDiscipline: '水工专业',
        projectId: 'PROJ-HYD-01',
        reviewRequired: true,
        note: '基于3号隧洞地质剖面V3开展衬砌计算',
      },
    });
    expect(depRes.statusCode, depRes.body).toBe(201);
    const depId = depRes.json().dependency.id as string;

    // 2. Geology publishes V4 -> propagateUpstreamVersionChange flags downstream as review_needed & emits outbox event
    const v4Bytes = Buffer.from('GEOLOGY-TUNNEL-3-PROFILE-V4-REVISED');
    const v4Stored = await managed.putBuffer(v4Bytes);
    const v4Etag = v4Stored.etag;
    mockDb.state.versions.set(geoV4Id, {
      id: geoV4Id,
      node_id: geoFileId,
      version: 4,
      storage_key: v4Stored.storageKey,
      size_bytes: String(v4Bytes.length),
      sha256: v4Stored.sha256,
      etag: v4Etag,
      mime_type: 'application/octet-stream',
      retention_state: 'standard',
      created_by_user_id: GEO_USER.id,
      created_at: new Date(),
    });
    const geoNode = mockDb.state.nodes.get(geoFileId)!;
    geoNode.version = 4;
    geoNode.etag = v4Etag;

    const client = await mockDb.pool.connect();
    const propagated = await propagateUpstreamVersionChange(client, {
      upstreamNodeId: geoFileId,
      newVersionId: geoV4Id,
      newVersion: 4,
      actorUserId: GEO_USER.id,
      locationId: 'space.project',
      locationCategory: 'project',
      ownerUserId: GEO_USER.id,
      ownerLogin: GEO_USER.login,
      parentId: folderId,
    });
    client.release();
    expect(propagated.flaggedCount).toBe(1);
    expect(propagated.impactedDisciplines).toEqual(['水工专业']);
    expect(propagated.outboxRow?.event_type).toBe('dependency.upstream_changed');

    // 3. Query upstream impact report -> shows reviewNeededCount=1 AND historical V3 basis still retained!
    const impactRes = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${geoFileId}/impact`,
      headers: { cookie: `${SESSION_COOKIE_NAME}=${GEO_USER.token}` },
    });
    expect(impactRes.statusCode, impactRes.body).toBe(200);
    expect(impactRes.json()).toMatchObject({
      upstreamNodeId: geoFileId,
      latestVersion: 4,
      impactedCount: 1,
      reviewNeededCount: 1,
      impactedDisciplines: ['水工专业'],
    });
    expect(impactRes.json().items[0]).toMatchObject({
      dependencyId: depId,
      downstreamNodeId: hydFileId,
      pinnedUpstreamVersion: 3,
      upstreamBasisRetained: true,
      reviewStatus: 'review_needed',
      outdated: true,
    });

    // 4. Hydraulic Engineer completes review & updates dependency status to verified_valid
    const patchDep = await app.inject({
      method: 'PATCH',
      url: `/api/v1/dependencies/${depId}`,
      headers: authHeaders(HYD_USER),
      payload: {
        reviewStatus: 'verified_valid',
        note: '经校核V4地质变化不影响原衬砌配筋，保留V3依据',
      },
    });
    expect(patchDep.statusCode, patchDep.body).toBe(200);
    expect(patchDep.json().dependency.reviewStatus).toBe('verified_valid');

    // 5. P1-4 Internal Transactional Outbox pull + durable cursor ack
    const pull1 = await app.inject({
      method: 'GET',
      url: '/api/v1/internal/outbox/events?consumerId=pm-notification-worker',
      headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
    });
    expect(pull1.statusCode, pull1.body).toBe(200);
    const events1 = pull1.json().events as Array<{ seq: number; eventType: string }>;
    expect(events1.some((e) => e.eventType === 'submission.confirmed')).toBe(true);
    expect(events1.some((e) => e.eventType === 'dependency.upstream_changed')).toBe(true);
    const maxSeq = events1[events1.length - 1]!.seq;

    const ackRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/outbox/ack',
      headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
      payload: { consumerId: 'pm-notification-worker', lastSeq: maxSeq },
    });
    expect(ackRes.statusCode, ackRes.body).toBe(200);
    expect(ackRes.json()).toMatchObject({ ok: true, consumerId: 'pm-notification-worker', lastSeq: maxSeq });

    const pull2 = await app.inject({
      method: 'GET',
      url: '/api/v1/internal/outbox/events?consumerId=pm-notification-worker',
      headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
    });
    expect(pull2.statusCode).toBe(200);
    expect(pull2.json().events).toEqual([]);
    expect(pull2.json().cursorSeq).toBe(maxSeq);
  });
});
