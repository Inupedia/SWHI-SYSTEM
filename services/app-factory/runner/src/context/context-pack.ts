import type { FactoryContextLedgers } from './ledger.js';

export type ContextRole = 'design' | 'worker' | 'build' | 'review' | 'repair';

export interface ContextPackOptions {
  nextAction: string;
  requirementFile?: string;
  criteriaFile?: string;
  ownedPaths?: string[];
}

/**
 * Builds a role-scoped Context Pack from the four structured ledgers so each
 * agent receives only the slices relevant to its job rather than duplicating
 * the full raw prompt and unrelated state.
 */
export function buildContextPack(
  role: ContextRole,
  ledgers: FactoryContextLedgers,
  options: ContextPackOptions
): Record<string, unknown> {
  const pendingTasks = ledgers.execution.tasks
    .filter((task) => task.status !== 'succeeded')
    .map((task) => ({ id: task.id, role: task.role, status: task.status, ownedPaths: task.ownedPaths }));
  const completedTasks = ledgers.execution.tasks
    .filter((task) => task.status === 'succeeded')
    .map((task) => task.id);

  if (role === 'design') {
    return {
      role,
      nextAction: options.nextAction,
      requirements: {
        requirementSha256: ledgers.requirements.requirementSha256,
        requirementFile: options.requirementFile,
        requirementIds: ledgers.requirements.requirementIds,
      },
      execution: {
        mode: ledgers.execution.mode,
        completedTasks,
        pendingTasks,
        changedFiles: ledgers.execution.changedFiles.slice(-30),
      },
      failedChecks: ledgers.evidence.failedChecks.slice(0, 12),
    };
  }

  if (role === 'worker') {
    return {
      role,
      nextAction: options.nextAction,
      ownedPaths: options.ownedPaths ?? [],
      requirements: {
        requirementIds: ledgers.requirements.requirementIds,
        acceptanceCriteriaIds: ledgers.requirements.acceptanceCriteriaIds,
        criteriaFile: options.criteriaFile,
      },
      decisions: ledgers.decisions,
    };
  }

  if (role === 'review') {
    return {
      role,
      nextAction: options.nextAction,
      requirements: {
        requirementSha256: ledgers.requirements.requirementSha256,
        requirementIds: ledgers.requirements.requirementIds,
        acceptanceCriteriaIds: ledgers.requirements.acceptanceCriteriaIds,
      },
      decisions: ledgers.decisions,
      evidence: {
        passedGates: ledgers.evidence.passedGates,
        artifacts: ledgers.evidence.artifacts,
      },
    };
  }

  if (role === 'repair') {
    return {
      role,
      nextAction: options.nextAction,
      failedChecks: ledgers.evidence.failedChecks,
      changedFiles: ledgers.execution.changedFiles.slice(-40),
      criteriaFile: options.criteriaFile,
      decisionsFile: ledgers.decisions.decisionsFile,
    };
  }

  // 'build' / integrator
  return {
    role,
    nextAction: options.nextAction,
    requirements: {
      requirementIds: ledgers.requirements.requirementIds,
      acceptanceCriteriaIds: ledgers.requirements.acceptanceCriteriaIds,
      criteriaFile: options.criteriaFile,
    },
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
  };
}

/**
 * Formats a compact handoff prompt that replaces redundant raw prompt prose
 * when resuming or handing off a developer session after context overflow.
 */
export function renderHandoffPrompt(
  role: ContextRole,
  ledgers: FactoryContextLedgers,
  options: ContextPackOptions
): string {
  const pack = buildContextPack(role, ledgers, options);
  return [
    `Continue ${options.nextAction} from the current workspace files using this structured context pack.`,
    'Do not restart or overwrite already completed work. Preserve frozen acceptance criteria and manifest identity.',
    JSON.stringify(pack),
  ].join('\n');
}
