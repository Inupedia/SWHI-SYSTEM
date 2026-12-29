import type {
  AiAgentDefinition,
  AiSkillDefinition,
  AiTeamPendingQuestion,
  AiTeamTaskStatus,
} from '@swhi/system-contracts';
import type { PlannedTeamTaskInput, TeamTaskRow } from './store.js';

export const MAX_TEAM_TASKS = 6;

export interface ResolvedTeamMember {
  agent: AiAgentDefinition;
  skills: AiSkillDefinition[];
  authorizedToolIds: string[];
}

export function sanitizeAcyclicTaskDag(
  rawTasks: Array<Record<string, unknown>>,
  roster: ReadonlyMap<string, ResolvedTeamMember>,
  defaultGoal: string
): PlannedTeamTaskInput[] {
  const members = [...roster.values()];
  const fallbackList = (): PlannedTeamTaskInput[] =>
    members.slice(0, MAX_TEAM_TASKS).map((m, idx) => ({
      taskKey: `T${idx + 1}`,
      title: `${m.agent.name}专项核查`,
      instruction: `请围绕目标「${defaultGoal}」，从「${m.agent.name}」职责完成专项分析并给出结论。`,
      assignedAgentSlug: m.agent.slug,
      assignedAgentName: m.agent.name,
      dependsOnKeys: [],
    }));

  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    return fallbackList();
  }

  const prelim: PlannedTeamTaskInput[] = [];
  const validKeys = new Set<string>();
  for (let i = 0; i < Math.min(rawTasks.length, MAX_TEAM_TASKS); i += 1) {
    const item = rawTasks[i] ?? {};
    const key =
      typeof item.taskKey === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(item.taskKey.trim())
        ? item.taskKey.trim()
        : `T${i + 1}`;
    if (validKeys.has(key)) continue;
    validKeys.add(key);

    const reqSlug =
      typeof item.assignedAgentSlug === 'string' ? item.assignedAgentSlug.trim() : '';
    const assigned = roster.get(reqSlug) ?? members[i % members.length]!;
    prelim.push({
      taskKey: key,
      title:
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 160)
          : `${assigned.agent.name}子任务 ${key}`,
      instruction:
        typeof item.instruction === 'string' && item.instruction.trim()
          ? item.instruction.trim().slice(0, 4000)
          : defaultGoal,
      assignedAgentSlug: assigned.agent.slug,
      assignedAgentName: assigned.agent.name,
      dependsOnKeys: Array.isArray(item.dependsOnKeys)
        ? item.dependsOnKeys.filter((d): d is string => typeof d === 'string')
        : [],
    });
  }

  if (prelim.length === 0) return fallbackList();

  const acceptedKeys = new Set<string>();
  for (const t of prelim) {
    t.dependsOnKeys = t.dependsOnKeys.filter((dep) => dep !== t.taskKey && acceptedKeys.has(dep));
    acceptedKeys.add(t.taskKey);
  }
  return prelim;
}

export type SettledTeamDagState =
  | {
      kind: 'paused_confirmation';
      newlyBlockedTaskIds: string[];
      pendingPlanToken: string;
    }
  | {
      kind: 'paused_human';
      newlyBlockedTaskIds: string[];
      pendingQuestion: AiTeamPendingQuestion;
    }
  | {
      kind: 'continue_running';
      newlyBlockedTaskIds: string[];
    }
  | {
      kind: 'terminal';
      newlyBlockedTaskIds: string[];
      status: 'succeeded' | 'partially_succeeded' | 'failed';
    };

const UPSTREAM_UNSATISFIED_STATUSES = new Set<AiTeamTaskStatus>([
  'failed',
  'blocked',
  'skipped',
]);

/**
 * Pure DAG state machine evaluator:
 * 1. Transitively propagates `'blocked'` to any `'pending'` task whose upstream dependency
 *    is `'failed'`, `'blocked'`, or `'skipped'` (eliminating orphan `pending` tasks).
 * 2. Never enters a terminal run status while ANY task remains `'awaiting_confirmation'`,
 *    `'awaiting_human'`, `'running'`, or runnable `'pending'`.
 * 3. Computes `'succeeded'` vs `'partially_succeeded'` vs `'failed'` across all terminal tasks.
 */
export function settleTeamDagWaveState(tasks: readonly TeamTaskRow[]): SettledTeamDagState {
  const effectiveStatus = new Map<string, AiTeamTaskStatus>();
  for (const t of tasks) {
    effectiveStatus.set(t.task_key, t.status);
  }

  const newlyBlockedTaskIds: string[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of tasks) {
      if (effectiveStatus.get(t.task_key) !== 'pending') continue;
      const deps = t.depends_on_keys ?? [];
      const hasFailedDep = deps.some((depKey) => {
        const depState = effectiveStatus.get(depKey);
        return depState !== undefined && UPSTREAM_UNSATISFIED_STATUSES.has(depState);
      });
      if (hasFailedDep) {
        effectiveStatus.set(t.task_key, 'blocked');
        newlyBlockedTaskIds.push(t.id);
        changed = true;
      }
    }
  }

  const firstConfirm = tasks.find(
    (t) => effectiveStatus.get(t.task_key) === 'awaiting_confirmation' && Boolean(t.plan_token)
  );
  if (firstConfirm?.plan_token) {
    return {
      kind: 'paused_confirmation',
      newlyBlockedTaskIds,
      pendingPlanToken: firstConfirm.plan_token,
    };
  }

  const firstHuman = tasks.find(
    (t) => effectiveStatus.get(t.task_key) === 'awaiting_human' && Boolean(t.question_prompt)
  );
  if (firstHuman?.question_prompt) {
    return {
      kind: 'paused_human',
      newlyBlockedTaskIds,
      pendingQuestion: {
        taskKey: firstHuman.task_key,
        agentName: firstHuman.assigned_agent_name,
        prompt: firstHuman.question_prompt,
      },
    };
  }

  const hasRunnableOrActive = tasks.some((t) => {
    const st = effectiveStatus.get(t.task_key);
    return st === 'pending' || st === 'running';
  });
  if (hasRunnableOrActive) {
    return {
      kind: 'continue_running',
      newlyBlockedTaskIds,
    };
  }

  let succeededCount = 0;
  for (const t of tasks) {
    if (effectiveStatus.get(t.task_key) === 'succeeded') {
      succeededCount += 1;
    }
  }

  const status =
    tasks.length > 0 && succeededCount === tasks.length
      ? 'succeeded'
      : succeededCount > 0
        ? 'partially_succeeded'
        : 'failed';

  return {
    kind: 'terminal',
    newlyBlockedTaskIds,
    status,
  };
}
