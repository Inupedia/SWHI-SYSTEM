import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { AcceptanceCriteria, ArtifactRef } from '../types.js';
import type { EngineeringTask } from '../orchestration/task-graph.js';

export type FindingSeverity = 'blocker' | 'major' | 'minor' | 'note';

export interface StructuredFailedCheck {
  gate: string;
  severity: FindingSeverity;
  summary: string;
}

export interface RequirementLedger {
  requirementSha256: string;
  requirementIds: string[];
  acceptanceCriteriaIds: string[];
  frozenCriteriaSha256: string | null;
  constraints: string[];
}

export interface DecisionLedger {
  decisionsFile: string;
  architectureSummary: string[];
  interfaceContracts: string[];
}

export interface ExecutionLedger {
  mode: 'direct' | 'standard' | 'coordinator';
  tasks: EngineeringTask[];
  sessionIds: { design: string | null; build: string | null };
  changedFiles: string[];
}

export interface EvidenceLedger {
  artifacts: Array<{
    kind: ArtifactRef['kind'];
    relativePath: string;
    sha256: string;
    size: number;
  }>;
  failedChecks: StructuredFailedCheck[];
  passedGates: string[];
}

export interface FactoryContextLedgers {
  requirements: RequirementLedger;
  decisions: DecisionLedger;
  execution: ExecutionLedger;
  evidence: EvidenceLedger;
}

export function classifyIssueSeverity(issue: string): FindingSeverity {
  const lower = issue.toLowerCase();
  if (
    /\[blocker\]|\bblocker\b|可信构建失败|build failed|syntaxerror|typeerror|未通过编译|missing required/i.test(lower)
  ) {
    return 'blocker';
  }
  if (/\[major\]|\bmajor\b|单元测试失败|qa |视觉审查 major|acceptance|fail/i.test(lower)) {
    return 'major';
  }
  if (/\[note\]|\bnote\b|建议|advisory/i.test(lower)) {
    return 'note';
  }
  return 'minor';
}

export function toStructuredFailedChecks(gate: string, issues: string[]): StructuredFailedCheck[] {
  const seen = new Set<string>();
  const checks: StructuredFailedCheck[] = [];
  for (const raw of issues) {
    const summary = raw.replace(/\s+/g, ' ').trim().slice(0, 400);
    if (!summary || seen.has(summary)) continue;
    seen.add(summary);
    checks.push({
      gate,
      severity: classifyIssueSeverity(summary),
      summary,
    });
  }
  return checks.slice(0, 24);
}

export function extractRequirementIds(planMarkdown: string): string[] {
  return [...new Set(planMarkdown.match(/REQ-[A-Z0-9-]+/g) ?? [])].sort();
}

export function extractBulletHighlights(markdown: string, limit = 10): string[] {
  return markdown
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+/.test(line) || /^##+\s+/.test(line))
    .map((line) => line.replace(/^[-*#]+\s+/, '').trim().slice(0, 180))
    .filter(Boolean)
    .slice(0, limit);
}

export async function readPlanAndDecisionHighlights(workspacePath: string): Promise<{
  requirementIds: string[];
  architectureSummary: string[];
  interfaceContracts: string[];
}> {
  const [planText, decisionsText] = await Promise.all([
    readFile(path.join(workspacePath, '.factory', 'plan.md'), 'utf8').catch(() => ''),
    readFile(path.join(workspacePath, '.factory', 'design-decisions.md'), 'utf8').catch(() => ''),
  ]);
  const requirementIds = extractRequirementIds(planText);
  const architectureSummary = extractBulletHighlights(decisionsText, 8);
  const contractLines = planText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /interface|type |contract|契约|数据结构|模块/i.test(line))
    .map((line) => line.slice(0, 180))
    .slice(0, 8);
  return { requirementIds, architectureSummary, interfaceContracts: contractLines };
}

export function buildContextLedgers(input: {
  mode: 'direct' | 'standard' | 'coordinator';
  policy: string[];
  requirementSha256: string;
  frozenCriteriaSha256: string | null;
  frozenCriteria: AcceptanceCriteria | null;
  requirementIds: string[];
  architectureSummary: string[];
  interfaceContracts: string[];
  tasks: EngineeringTask[];
  sessionIds: { design: string | null; build: string | null };
  changedFiles: string[];
  artifacts: ArtifactRef[];
  passedGates: string[];
  failedChecks: StructuredFailedCheck[];
}): FactoryContextLedgers {
  const criteriaIds = input.frozenCriteria?.criteria.map((c) => c.id) ?? [];
  const reqIdsFromCriteria = input.frozenCriteria
    ? [...new Set(input.frozenCriteria.criteria.flatMap((c) => c.requirementRefs))]
    : [];
  const requirementIds = [...new Set([...input.requirementIds, ...reqIdsFromCriteria])].sort();

  return {
    requirements: {
      requirementSha256: input.requirementSha256,
      requirementIds,
      acceptanceCriteriaIds: criteriaIds,
      frozenCriteriaSha256: input.frozenCriteriaSha256,
      constraints: [...input.policy],
    },
    decisions: {
      decisionsFile: '.factory/design-decisions.md',
      architectureSummary: input.architectureSummary.slice(0, 8),
      interfaceContracts: input.interfaceContracts.slice(0, 8),
    },
    execution: {
      mode: input.mode,
      tasks: input.tasks,
      sessionIds: { ...input.sessionIds },
      changedFiles: [...new Set(input.changedFiles)].sort(),
    },
    evidence: {
      artifacts: input.artifacts.map((artifact) => ({
        kind: artifact.kind,
        relativePath: artifact.relativePath,
        sha256: artifact.sha256,
        size: artifact.size,
      })),
      failedChecks: input.failedChecks.slice(0, 24),
      passedGates: [...new Set(input.passedGates)].sort(),
    },
  };
}
