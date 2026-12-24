import type { PoolClient } from 'pg';
import type { FileQueries } from '../auth/scope.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../events/outbox.js';
import type { VersionRetentionState } from './retention.js';

export type DependencyRelationType = 'design_input' | 'reference' | 'derived_from' | 'supersedes';
export type DependencyReviewStatus = 'current' | 'review_needed' | 'verified_valid' | 'updated';

export interface VersionDependencyRow {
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

export interface ImpactedDownstreamRow extends VersionDependencyRow {
  upstream_version_number: number;
  upstream_retention_state: VersionRetentionState;
  downstream_name: string;
  downstream_location_id: string;
  downstream_status: 'active' | 'trashed' | 'missing' | 'detached';
}

export interface UpstreamImpactItem {
  dependencyId: string;
  downstreamNodeId: string;
  downstreamName: string;
  downstreamLocationId: string;
  downstreamVersionId: string | null;
  downstreamDiscipline: string | null;
  ownerUserId: string;
  ownerLogin: string;
  projectId: string | null;
  relationType: DependencyRelationType;
  pinnedUpstreamVersionId: string;
  pinnedUpstreamVersion: number;
  upstreamBasisRetained: boolean;
  reviewRequired: boolean;
  reviewStatus: DependencyReviewStatus;
  outdated: boolean;
  note: string;
  updatedAt: string;
}

export interface UpstreamImpactReport {
  upstreamNodeId: string;
  upstreamName: string;
  latestVersion: number;
  latestVersionId: string | null;
  impactedCount: number;
  reviewNeededCount: number;
  impactedDisciplines: string[];
  impactedOwners: string[];
  items: UpstreamImpactItem[];
}

export function mapDependencyDto(row: VersionDependencyRow) {
  return {
    id: row.id,
    upstreamNodeId: row.upstream_node_id,
    upstreamVersionId: row.upstream_version_id,
    downstreamNodeId: row.downstream_node_id,
    downstreamVersionId: row.downstream_version_id,
    relationType: row.relation_type,
    downstreamDiscipline: row.downstream_discipline,
    ownerUserId: row.owner_user_id,
    ownerLogin: row.owner_login,
    projectId: row.project_id,
    reviewRequired: row.review_required,
    reviewStatus: row.review_status,
    note: row.note,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

/**
 * Called inside the same PostgreSQL transaction when a new version is published for an upstream file.
 * Marks downstream dependencies referencing older versions as `review_needed` (when `review_required=true`)
 * and emits a durable Transactional Outbox event `dependency.upstream_changed` so Message / PM / Agents
 * can notify impacted disciplines while preserving historical V(old) basis validity.
 */
export async function propagateUpstreamVersionChange(
  db: PoolClient,
  input: {
    upstreamNodeId: string;
    newVersionId: string;
    newVersion: number;
    actorUserId: string;
    locationId: string;
    locationCategory: string;
    ownerUserId: string | null;
    ownerLogin: string;
    parentId: string | null;
  }
): Promise<{
  flaggedCount: number;
  impactedDisciplines: string[];
  impactedOwners: string[];
  outboxRow: OutboxRecordRow | null;
}> {
  const { rows: impacted } = await db.query<{
    id: string;
    downstream_node_id: string;
    upstream_version_id: string;
    downstream_discipline: string | null;
    owner_user_id: string;
    owner_login: string;
    project_id: string | null;
    review_required: boolean;
  }>(
    `UPDATE fs_version_dependencies
     SET review_status = CASE WHEN review_required THEN 'review_needed' ELSE review_status END,
         updated_at = now()
     WHERE upstream_node_id = $1
       AND upstream_version_id <> $2::uuid
       AND review_status = 'current'
     RETURNING id, downstream_node_id, upstream_version_id, downstream_discipline,
               owner_user_id, owner_login, project_id, review_required`,
    [input.upstreamNodeId, input.newVersionId]
  );

  if (impacted.length === 0) {
    return {
      flaggedCount: 0,
      impactedDisciplines: [],
      impactedOwners: [],
      outboxRow: null,
    };
  }

  const impactedDisciplines = [
    ...new Set(
      impacted
        .map((row) => row.downstream_discipline)
        .filter((d): d is string => Boolean(d && d.trim()))
    ),
  ];
  const impactedOwners = [...new Set(impacted.map((row) => row.owner_login))];
  const reviewNeededCount = impacted.filter((row) => row.review_required).length;

  const outboxRow = await enqueueOutboxEvent(db, {
    eventType: 'dependency.upstream_changed',
    locationId: input.locationId,
    parentId: input.parentId,
    nodeId: input.upstreamNodeId,
    versionId: input.newVersionId,
    action: 'dependency.upstream_changed',
    actorUserId: input.actorUserId,
    visibility: {
      locationCategory: input.locationCategory,
      ownerUserId: input.ownerUserId,
      ownerLogin: input.ownerLogin,
    },
    payload: {
      upstreamNodeId: input.upstreamNodeId,
      newVersionId: input.newVersionId,
      newVersion: input.newVersion,
      impactedCount: impacted.length,
      reviewNeededCount,
      impactedDisciplines,
      impactedOwners,
      impactedDownstreamNodeIds: impacted.map((row) => row.downstream_node_id),
      impactedDependencyIds: impacted.map((row) => row.id),
    },
  });

  return {
    flaggedCount: reviewNeededCount,
    impactedDisciplines,
    impactedOwners,
    outboxRow,
  };
}

/**
 * Builds the engineering change-impact report for an upstream file:
 * answers which deliverables used an older version, which disciplines & owners are impacted,
 * whether review is required, and whether the original upstream version remains validly retained.
 */
export async function computeUpstreamImpactReport(
  db: FileQueries,
  upstreamNode: { id: string; name: string; version: number },
  options: { fromVersionId?: string } = {}
): Promise<UpstreamImpactReport> {
  const {
    rows: [latestVer],
  } = await db.query<{ id: string; version: number }>(
    `SELECT id, version FROM fs_file_versions
     WHERE node_id = $1
     ORDER BY (version = $2) DESC, version DESC
     LIMIT 1`,
    [upstreamNode.id, upstreamNode.version]
  );

  const params: unknown[] = [upstreamNode.id];
  const filterSql = options.fromVersionId
    ? (() => {
        params.push(options.fromVersionId);
        return `AND d.upstream_version_id = $${params.length}::uuid`;
      })()
    : '';

  const { rows } = await db.query<ImpactedDownstreamRow>(
    `SELECT d.*,
            uv.version AS upstream_version_number,
            uv.retention_state AS upstream_retention_state,
            dn.name AS downstream_name,
            dn.location_id AS downstream_location_id,
            dn.status AS downstream_status
     FROM fs_version_dependencies d
     JOIN fs_file_versions uv ON uv.id = d.upstream_version_id
     JOIN fs_nodes dn ON dn.id = d.downstream_node_id
     WHERE d.upstream_node_id = $1
       ${filterSql}
     ORDER BY d.updated_at DESC, d.id`,
    params
  );

  const latestVersionId = latestVer?.id ?? null;
  const items: UpstreamImpactItem[] = rows.map((row) => {
    const outdated = latestVersionId !== null && row.upstream_version_id !== latestVersionId;
    return {
      dependencyId: row.id,
      downstreamNodeId: row.downstream_node_id,
      downstreamName: row.downstream_name,
      downstreamLocationId: row.downstream_location_id,
      downstreamVersionId: row.downstream_version_id,
      downstreamDiscipline: row.downstream_discipline,
      ownerUserId: row.owner_user_id,
      ownerLogin: row.owner_login,
      projectId: row.project_id,
      relationType: row.relation_type,
      pinnedUpstreamVersionId: row.upstream_version_id,
      pinnedUpstreamVersion: row.upstream_version_number,
      upstreamBasisRetained:
        row.upstream_retention_state === 'pinned_submission' ||
        row.upstream_retention_state === 'archived',
      reviewRequired: row.review_required,
      reviewStatus: row.review_status,
      outdated,
      note: row.note,
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    };
  });

  const outdatedItems = items.filter((item) => item.outdated);
  const reviewNeededCount = items.filter((item) => item.reviewStatus === 'review_needed').length;
  const impactedDisciplines = [
    ...new Set(
      outdatedItems
        .map((i) => i.downstreamDiscipline)
        .filter((d): d is string => Boolean(d && d.trim()))
    ),
  ];
  const impactedOwners = [...new Set(outdatedItems.map((i) => i.ownerLogin))];

  return {
    upstreamNodeId: upstreamNode.id,
    upstreamName: upstreamNode.name,
    latestVersion: latestVer?.version ?? upstreamNode.version,
    latestVersionId,
    impactedCount: outdatedItems.length,
    reviewNeededCount,
    impactedDisciplines,
    impactedOwners,
    items,
  };
}
