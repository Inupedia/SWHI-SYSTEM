import type { Pool, PoolClient } from 'pg';
import {
  buildEffectiveRequirement,
  type PriorRefinementEntry,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import { resolveInside } from '../artifacts/store.js';
import { sha256Text } from './hashes.js';

export interface EffectiveRequirementContext {
  effectiveRequirement: string;
  requirementSha256: string;
  priorRefinements: PriorRefinementEntry[];
  baseAcceptanceCriteriaPath: string | null;
}

interface LineageRow {
  version: string;
  feedback: string | null;
  base_version_id: string | null;
  job_id: string;
}

/**
 * Walks the version lineage starting from `baseVersionId` to gather all prior
 * accepted refinement feedbacks in chronological order (oldest -> newest),
 * plus the base version's frozen acceptance criteria artifact path if present.
 */
export async function loadEffectiveRequirementForJob(
  db: Pool | PoolClient,
  config: Pick<AppFactoryConfig, 'artifactRoot'>,
  job: {
    kind?: 'create' | 'refine';
    requirement: string;
    feedback?: string | null;
    base_version_id?: string | null;
  }
): Promise<EffectiveRequirementContext> {
  const feedback = job.feedback ?? null;
  const baseVersionId = job.base_version_id ?? null;

  if (!baseVersionId && !feedback?.trim()) {
    return {
      effectiveRequirement: job.requirement,
      requirementSha256: sha256Text(job.requirement),
      priorRefinements: [],
      baseAcceptanceCriteriaPath: null,
    };
  }

  const collected: PriorRefinementEntry[] = [];
  const visited = new Set<string>();
  let cursorVersionId: string | null = baseVersionId;
  let baseJobId: string | null = null;

  while (cursorVersionId && !visited.has(cursorVersionId) && visited.size < 50) {
    visited.add(cursorVersionId);
    const res = await db.query<LineageRow>(
      `SELECT v.version, j.feedback, j.base_version_id, j.id AS job_id
       FROM factory_versions v
       JOIN factory_jobs j ON j.id = v.job_id
       WHERE v.id = $1`,
      [cursorVersionId]
    );
    const row = res.rows[0];
    if (!row) break;
    if (baseJobId === null) baseJobId = row.job_id;
    if (row.feedback && row.feedback.trim().length > 0) {
      collected.push({ version: row.version, feedback: row.feedback.trim() });
    }
    cursorVersionId = row.base_version_id;
  }

  collected.reverse();

  let baseAcceptanceCriteriaPath: string | null = null;
  if (baseJobId) {
    const criteriaRes = await db.query<{ relative_path: string }>(
      `SELECT relative_path FROM factory_artifacts
       WHERE job_id = $1 AND kind = 'acceptance_criteria'
       ORDER BY created_at DESC LIMIT 1`,
      [baseJobId]
    );
    const relative = criteriaRes.rows[0]?.relative_path;
    if (relative) {
      baseAcceptanceCriteriaPath = resolveInside(config.artifactRoot, relative);
    }
  }

  const effectiveRequirement = buildEffectiveRequirement(job.requirement, collected, feedback);
  return {
    effectiveRequirement,
    requirementSha256: sha256Text(effectiveRequirement),
    priorRefinements: collected,
    baseAcceptanceCriteriaPath,
  };
}
