import type { ArtifactRef } from '../types.js';

export type EngineeringTaskStatus =
  | 'pending'
  | 'ready'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'blocked'
  | 'interrupted'
  | 'invalidated';

export interface EngineeringTask {
  id: string;
  role: string;
  dependencies: string[];
  status: EngineeringTaskStatus;
  inputArtifacts: ArtifactRef[];
  outputArtifacts: ArtifactRef[];
  ownedPaths: string[];
  acceptanceRefs: string[];
  sessionId?: string;
  attempt: number;
  lastError?: string;
}

export const WORKER_OWNED_PATHS: Record<string, string[]> = {
  logic: ['src/domain', 'src/lib', 'src/types'],
  ui: ['src/components', 'src/pages', 'src/styles'],
  tests: ['tests'],
};

export function createDefaultTaskGraph(
  mode: 'direct' | 'standard' | 'coordinator',
  options?: { acceptanceRefs?: string[]; workerRoles?: string[] }
): EngineeringTask[] {
  const acceptanceRefs = options?.acceptanceRefs ?? [];
  const workers = mode === 'coordinator' ? (options?.workerRoles ?? ['logic', 'ui', 'tests']) : [];
  const tasks: EngineeringTask[] = [
    {
      id: 'design',
      role: 'designer',
      dependencies: [],
      status: 'ready',
      inputArtifacts: [],
      outputArtifacts: [],
      ownedPaths: ['.factory/plan.md', '.factory/acceptance-criteria.json', '.factory/design-decisions.md', '.factory/complexity.json', 'src/App.tsx', 'src/index.css'],
      acceptanceRefs,
      attempt: 0,
    },
    ...workers.map((role): EngineeringTask => ({
      id: role,
      role: `worker-${role}`,
      dependencies: ['design'],
      status: 'pending',
      inputArtifacts: [],
      outputArtifacts: [],
      ownedPaths: WORKER_OWNED_PATHS[role] ?? [`src/${role}`],
      acceptanceRefs,
      attempt: 0,
    })),
    {
      id: 'build',
      role: workers.length ? 'integrator' : 'developer',
      dependencies: workers.length ? [...workers] : ['design'],
      status: 'pending',
      inputArtifacts: [],
      outputArtifacts: [],
      ownedPaths: ['src', 'tests', 'app.manifest.json'],
      acceptanceRefs,
      attempt: 0,
    },
    {
      id: 'ship',
      role: 'verifier',
      dependencies: ['build'],
      status: 'pending',
      inputArtifacts: [],
      outputArtifacts: [],
      ownedPaths: [],
      acceptanceRefs,
      attempt: 0,
    },
  ];
  return tasks;
}

/**
 * Lightweight deterministic DAG scheduler for EngineeringTask execution.
 * Acts as the single source of truth for internal task state: dependency-driven
 * parallel scheduling, lease-loss recovery for running tasks, single-task retry,
 * downstream invalidation, and checkpoint serialization.
 */
export class DagScheduler {
  private readonly tasks = new Map<string, EngineeringTask>();

  constructor(initialTasks: EngineeringTask[]) {
    for (const task of initialTasks) {
      if (this.tasks.has(task.id)) {
        throw new Error(`Duplicate task id in DAG: ${task.id}`);
      }
      this.tasks.set(task.id, {
        ...task,
        dependencies: [...task.dependencies],
        inputArtifacts: [...task.inputArtifacts],
        outputArtifacts: [...task.outputArtifacts],
        ownedPaths: [...task.ownedPaths],
        acceptanceRefs: [...task.acceptanceRefs],
      });
    }
    this.assertAcyclic();
    this.refreshReadiness();
  }

  private assertAcyclic(): void {
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) throw new Error(`Cycle detected in task graph at ${id}`);
      const task = this.tasks.get(id);
      if (!task) throw new Error(`Unknown task dependency: ${id}`);
      visiting.add(id);
      for (const dep of task.dependencies) {
        if (!this.tasks.has(dep)) {
          throw new Error(`Task ${id} depends on missing task ${dep}`);
        }
        visit(dep);
      }
      visiting.delete(id);
      visited.add(id);
    };
    for (const id of this.tasks.keys()) visit(id);
  }

  private refreshReadiness(): void {
    for (const task of this.tasks.values()) {
      if (task.status === 'pending' || task.status === 'invalidated') {
        const depsReady = task.dependencies.every((dep) => this.tasks.get(dep)?.status === 'succeeded');
        if (depsReady) task.status = 'ready';
      }
    }
  }

  get(id: string): EngineeringTask | undefined {
    return this.tasks.get(id);
  }

  all(): EngineeringTask[] {
    return [...this.tasks.values()];
  }

  readyTasks(): EngineeringTask[] {
    this.refreshReadiness();
    return [...this.tasks.values()].filter((task) => task.status === 'ready');
  }

  /**
   * Returns tasks that are eligible to execute or retry (ready, interrupted, or failed
   * when all dependencies are succeeded).
   */
  schedulableTasks(options?: { includeFailed?: boolean }): EngineeringTask[] {
    this.refreshReadiness();
    return [...this.tasks.values()].filter((task) => {
      const depsOk = task.dependencies.every((dep) => this.tasks.get(dep)?.status === 'succeeded');
      if (!depsOk) return false;
      if (task.status === 'ready' || task.status === 'interrupted') return true;
      if (options?.includeFailed && task.status === 'failed') return true;
      return false;
    });
  }

  /**
   * Verifies that every required dependency of `id` has succeeded before allowing
   * downstream execution (e.g., Build must wait for all required Workers).
   */
  assertDependenciesSucceeded(id: string): void {
    const task = this.requireTask(id);
    const incomplete = task.dependencies.filter((dep) => this.tasks.get(dep)?.status !== 'succeeded');
    if (incomplete.length > 0) {
      const details = incomplete.map((dep) => `${dep}=${this.tasks.get(dep)?.status ?? 'missing'}`).join(', ');
      throw new Error(`Task ${id} cannot start until dependencies succeed: ${details}`);
    }
  }

  /**
   * Transitions any task stuck in 'running' (whose runner lease was lost on crash/restart)
   * to 'interrupted' so recovery re-schedules it instead of silently skipping it.
   */
  recoverInterruptedTasks(): string[] {
    const recovered: string[] = [];
    for (const task of this.tasks.values()) {
      if (task.status === 'running') {
        task.status = 'interrupted';
        task.lastError = task.lastError ?? '执行租约中断，待恢复重试';
        recovered.push(task.id);
      }
    }
    this.refreshReadiness();
    return recovered;
  }

  addTask(task: EngineeringTask): void {
    if (this.tasks.has(task.id)) throw new Error(`Task already exists: ${task.id}`);
    this.tasks.set(task.id, {
      ...task,
      dependencies: [...task.dependencies],
      inputArtifacts: [...task.inputArtifacts],
      outputArtifacts: [...task.outputArtifacts],
      ownedPaths: [...task.ownedPaths],
      acceptanceRefs: [...task.acceptanceRefs],
    });
    this.assertAcyclic();
    this.refreshReadiness();
  }

  markRunning(id: string, sessionId?: string): EngineeringTask {
    const task = this.requireTask(id);
    task.status = 'running';
    task.attempt += 1;
    task.lastError = undefined;
    if (sessionId !== undefined) task.sessionId = sessionId;
    return task;
  }

  markSucceeded(id: string, outputArtifacts?: ArtifactRef[], sessionId?: string): EngineeringTask {
    const task = this.requireTask(id);
    task.status = 'succeeded';
    task.lastError = undefined;
    if (outputArtifacts) task.outputArtifacts = [...outputArtifacts];
    if (sessionId !== undefined) task.sessionId = sessionId;
    this.refreshReadiness();
    return task;
  }

  markFailed(id: string, reason?: string): EngineeringTask {
    const task = this.requireTask(id);
    task.status = 'failed';
    if (reason) task.lastError = reason.slice(0, 400);
    return task;
  }

  markInterrupted(id: string, reason?: string): EngineeringTask {
    const task = this.requireTask(id);
    task.status = 'interrupted';
    if (reason) task.lastError = reason.slice(0, 400);
    return task;
  }

  markBlocked(id: string, reason?: string): EngineeringTask {
    const task = this.requireTask(id);
    task.status = 'blocked';
    if (reason) task.lastError = reason.slice(0, 400);
    return task;
  }

  /** Resets only a single failed/blocked/interrupted/invalidated task so it can be re-executed. */
  retryTask(id: string): EngineeringTask {
    const task = this.requireTask(id);
    task.status = 'pending';
    task.lastError = undefined;
    this.refreshReadiness();
    return task;
  }

  /**
   * Re-opens a previously succeeded task (e.g., Build during Ship rework) and
   * invalidates all of its downstream dependents so DAG state matches runtime state.
   */
  reopenTask(id: string): string[] {
    const task = this.requireTask(id);
    task.status = 'pending';
    const invalidated = this.invalidateDownstream(id);
    this.refreshReadiness();
    return invalidated;
  }

  /** Marks all transitive dependents of a changed task as invalidated. */
  invalidateDownstream(id: string): string[] {
    this.requireTask(id);
    const invalidated: string[] = [];
    const queue = [id];
    const seen = new Set<string>([id]);
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const task of this.tasks.values()) {
        if (!seen.has(task.id) && task.dependencies.includes(current)) {
          seen.add(task.id);
          if (task.status !== 'pending') {
            task.status = 'invalidated';
            invalidated.push(task.id);
          }
          queue.push(task.id);
        }
      }
    }
    this.refreshReadiness();
    return invalidated;
  }

  completedIds(): string[] {
    return [...this.tasks.values()].filter((task) => task.status === 'succeeded').map((task) => task.id);
  }

  pendingIds(): string[] {
    return [...this.tasks.values()].filter((task) => task.status !== 'succeeded').map((task) => task.id);
  }

  serialize(): EngineeringTask[] {
    return this.all().map((task) => ({
      ...task,
      dependencies: [...task.dependencies],
      inputArtifacts: [...task.inputArtifacts],
      outputArtifacts: [...task.outputArtifacts],
      ownedPaths: [...task.ownedPaths],
      acceptanceRefs: [...task.acceptanceRefs],
    }));
  }

  static restore(tasks: EngineeringTask[]): DagScheduler {
    const scheduler = new DagScheduler(tasks);
    scheduler.recoverInterruptedTasks();
    return scheduler;
  }

  private requireTask(id: string): EngineeringTask {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`Unknown task: ${id}`);
    return task;
  }
}
