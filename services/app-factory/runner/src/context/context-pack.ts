import type { FactoryContextLedgers } from './ledger.js';

export type ContextRole = 'design' | 'worker' | 'build' | 'review' | 'repair';

export interface ContextPackOptions {
  nextAction: string;
  requirementFile?: string;
  criteriaFile?: string;
  planFile?: string;
  decisionsFile?: string;
  engineeringFile?: string;
  ownedPaths?: string[];
}

export interface ImmutableEngineeringContract {
  policy: string[];
  requiredSkills: string[];
  requiredOutputs: string[];
  completionConditions: string[];
  requirementSha256: string;
  frozenCriteriaSha256: string | null;
  ownedPaths?: string[];
}

export interface OnDemandKnowledgeRefs {
  requirementFile?: string;
  criteriaFile?: string;
  planFile?: string;
  decisionsFile?: string;
  engineeringFile?: string;
}

export interface StructuredContextPack {
  role: ContextRole;
  nextAction: string;
  immutableContract: ImmutableEngineeringContract;
  currentStatePack: Record<string, unknown>;
  onDemandKnowledge: OnDemandKnowledgeRefs;
  /** Convenience top-level aliases preserved for lightweight consumers. */
  requirements?: Record<string, unknown>;
  failedChecks?: unknown[];
}

const ROLE_REQUIRED_SKILLS: Record<ContextRole, string[]> = {
  design: ['swhi-plan', 'swhi-design'],
  worker: ['swhi-build'],
  build: ['swhi-build'],
  review: ['swhi-review'],
  repair: ['swhi-build'],
};

const ROLE_REQUIRED_OUTPUTS: Record<ContextRole, string[]> = {
  design: [
    '.factory/plan.md',
    '.factory/acceptance-criteria.json',
    '.factory/design-decisions.md',
    '.factory/complexity.json',
    'src/App.tsx',
    'src/index.css',
  ],
  worker: ['.factory/worker-summary.json', 'real source/test files under ownedPaths'],
  build: ['src/**', 'tests/**'],
  review: ['.factory/design-review.json or .factory/code-review.json'],
  repair: ['updated src/** and/or tests/** addressing listed failedChecks'],
};

const ROLE_COMPLETION_CONDITIONS: Record<ContextRole, string[]> = {
  design: [
    'Every REQ-* in plan.md is traced in acceptance-criteria.json.',
    'All criteria have at least one expect* assertion.',
    'src/App.tsx uses public @swhi/system-ui exports and semantic tokens.',
  ],
  worker: [
    'Write ONLY inside assigned ownedPaths and .factory/worker-summary.json.',
    'Do not modify main workspace or frozen acceptance criteria.',
  ],
  build: [
    'Do not modify frozen acceptance criteria or manifest identity.',
    'All unit tests, static checks, and trusted build must pass.',
  ],
  review: [
    'Return structured JSON verdict with evidence-backed gates and findings.',
  ],
  repair: [
    'Fix ONLY the root causes of listed failedChecks without regressing passing gates.',
    'Do not alter dependencies, manifest identity, or frozen acceptance criteria.',
  ],
};

/**
 * Builds a three-tier role-scoped Context Pack from the four structured ledgers:
 *  1. immutableContract — engineering policy, required skills, outputs, completion conditions
 *  2. currentStatePack — role-relevant task/decision/evidence delta
 *  3. onDemandKnowledge — file pointers to read only when needed
 */
export function buildContextPack(
  role: ContextRole,
  ledgers: FactoryContextLedgers,
  options: ContextPackOptions
): StructuredContextPack {
  const pendingTasks = ledgers.execution.tasks
    .filter((task) => task.status !== 'succeeded')
    .map((task) => ({ id: task.id, role: task.role, status: task.status, ownedPaths: task.ownedPaths }));
  const completedTasks = ledgers.execution.tasks
    .filter((task) => task.status === 'succeeded')
    .map((task) => task.id);

  const immutableContract: ImmutableEngineeringContract = {
    policy: [...ledgers.requirements.constraints],
    requiredSkills: [...ROLE_REQUIRED_SKILLS[role]],
    requiredOutputs: [...ROLE_REQUIRED_OUTPUTS[role]],
    completionConditions: [...ROLE_COMPLETION_CONDITIONS[role]],
    requirementSha256: ledgers.requirements.requirementSha256,
    frozenCriteriaSha256: ledgers.requirements.frozenCriteriaSha256,
    ...(role === 'worker' ? { ownedPaths: options.ownedPaths ?? [] } : {}),
  };

  const onDemandKnowledge: OnDemandKnowledgeRefs = {
    requirementFile: options.requirementFile,
    criteriaFile: options.criteriaFile,
    planFile: options.planFile ?? '.factory/plan.md',
    decisionsFile: options.decisionsFile ?? ledgers.decisions.decisionsFile,
    engineeringFile: options.engineeringFile ?? '.factory/ENGINEERING.md',
  };

  if (role === 'design') {
    const requirements = {
      requirementSha256: ledgers.requirements.requirementSha256,
      requirementIds: ledgers.requirements.requirementIds,
    };
    return {
      role,
      nextAction: options.nextAction,
      immutableContract,
      currentStatePack: {
        requirements,
        execution: {
          mode: ledgers.execution.mode,
          completedTasks,
          pendingTasks,
          changedFiles: ledgers.execution.changedFiles.slice(-30),
        },
        failedChecks: ledgers.evidence.failedChecks.slice(0, 12),
      },
      onDemandKnowledge,
      requirements,
    };
  }

  if (role === 'worker') {
    const requirements = {
      requirementIds: ledgers.requirements.requirementIds,
      acceptanceCriteriaIds: ledgers.requirements.acceptanceCriteriaIds,
    };
    return {
      role,
      nextAction: options.nextAction,
      immutableContract,
      currentStatePack: {
        ownedPaths: options.ownedPaths ?? [],
        requirements,
        decisions: ledgers.decisions,
      },
      onDemandKnowledge,
      requirements,
    };
  }

  if (role === 'review') {
    const requirements = {
      requirementSha256: ledgers.requirements.requirementSha256,
      requirementIds: ledgers.requirements.requirementIds,
      acceptanceCriteriaIds: ledgers.requirements.acceptanceCriteriaIds,
    };
    return {
      role,
      nextAction: options.nextAction,
      immutableContract,
      currentStatePack: {
        requirements,
        decisions: ledgers.decisions,
        evidence: {
          passedGates: ledgers.evidence.passedGates,
          artifacts: ledgers.evidence.artifacts,
        },
      },
      onDemandKnowledge,
      requirements,
    };
  }

  if (role === 'repair') {
    return {
      role,
      nextAction: options.nextAction,
      immutableContract,
      currentStatePack: {
        failedChecks: ledgers.evidence.failedChecks,
        passedGates: ledgers.evidence.passedGates,
        changedFiles: ledgers.execution.changedFiles.slice(-40),
      },
      onDemandKnowledge,
      failedChecks: ledgers.evidence.failedChecks,
    };
  }

  // 'build' / integrator
  const requirements = {
    requirementIds: ledgers.requirements.requirementIds,
    acceptanceCriteriaIds: ledgers.requirements.acceptanceCriteriaIds,
  };
  return {
    role,
    nextAction: options.nextAction,
    immutableContract,
    currentStatePack: {
      requirements,
      decisions: ledgers.decisions,
      execution: {
        mode: ledgers.execution.mode,
        completedTasks,
        pendingTasks,
        changedFiles: ledgers.execution.changedFiles.slice(-40),
      },
      evidence: {
        passedGates: ledgers.evidence.passedGates,
        failedChecks: ledgers.evidence.failedChecks,
        artifacts: ledgers.evidence.artifacts,
      },
    },
    onDemandKnowledge,
    requirements,
  };
}

/**
 * Formats a compact handoff prompt that preserves the immutable engineering
 * contract while avoiding redundant raw prompt prose on session handoff.
 */
export function renderHandoffPrompt(
  role: ContextRole,
  ledgers: FactoryContextLedgers,
  options: ContextPackOptions
): string {
  const pack = buildContextPack(role, ledgers, options);
  return [
    `Continue ${options.nextAction} from the current workspace files using this structured context pack.`,
    'You MUST preserve immutableContract (required skills, outputs, policy, frozen acceptance criteria, and manifest identity).',
    'Do not restart or overwrite already completed work. Read onDemandKnowledge files only when needed.',
    JSON.stringify(pack),
  ].join('\n');
}
