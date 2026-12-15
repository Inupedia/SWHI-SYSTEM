import type { OpTask, OpTaskKind, OpTaskWeight } from '@swhi/file-system-contracts';

export class OperationQueue {
  private tasks: OpTask[] = [];

  list(): readonly OpTask[] {
    return this.tasks;
  }

  enqueue(kind: OpTaskKind, weight: OpTaskWeight = 'Light'): OpTask {
    const task: OpTask = {
      id: crypto.randomUUID(),
      kind,
      weight,
      status: 'queued',
      progress: 0,
    };
    this.tasks = [...this.tasks, task];
    return task;
  }

  update(id: string, patch: Partial<Pick<OpTask, 'status' | 'progress' | 'errorCode' | 'conflictDecision'>>): void {
    this.tasks = this.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
  }

  cancel(id: string): void {
    this.update(id, { status: 'cancelled' });
  }
}
