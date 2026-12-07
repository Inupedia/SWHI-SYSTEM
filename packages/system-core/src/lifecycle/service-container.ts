export type ServiceScope = 'process' | 'session';

export interface ServiceContext {
  readonly scope: ServiceScope;
}

export interface SystemService {
  readonly id: string;
  readonly scope?: ServiceScope;
  readonly critical?: boolean;
  readonly dependencies?: readonly string[];
  initialize?(ctx: ServiceContext, signal: AbortSignal): Promise<void>;
  start?(signal: AbortSignal): Promise<void>;
  dispose?(): Promise<void>;
}

export type ServiceLifecycleState = 'registered' | 'initialized' | 'started' | 'disposed' | 'failed';

export interface ServiceStatusSnapshot {
  id: string;
  scope: ServiceScope;
  critical: boolean;
  state: ServiceLifecycleState;
  error?: string;
}

export class ServiceGraphError extends Error {
  readonly code: 'DUPLICATE_ID' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'STARTUP_FAILED';

  constructor(
    code: 'DUPLICATE_ID' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'STARTUP_FAILED',
    message: string
  ) {
    super(message);
    this.name = 'ServiceGraphError';
    this.code = code;
  }
}

interface ServiceEntry {
  service: SystemService;
  scope: ServiceScope;
  critical: boolean;
  state: ServiceLifecycleState;
  error?: string;
}

/**
 * Lightweight OS.js-inspired service lifecycle container:
 *  - Explicit registration in composition root (no global service locator)
 *  - Pre-flight duplicate, missing dependency, and cycle checks (Kahn topological sort)
 *  - Topological initialize -> start with AbortSignal & automatic rollback on critical failure
 *  - Non-critical services degrade safely without halting boot
 *  - Reverse topological idempotent dispose (all or session-only)
 */
export class ServiceContainer {
  private readonly entries = new Map<string, ServiceEntry>();

  register(service: SystemService): this {
    if (this.entries.has(service.id)) {
      throw new ServiceGraphError('DUPLICATE_ID', `Service "${service.id}" is already registered`);
    }
    this.entries.set(service.id, {
      service,
      scope: service.scope ?? 'process',
      critical: service.critical ?? true,
      state: 'registered',
    });
    return this;
  }

  getTopologicalOrder(scopeFilter?: ServiceScope): SystemService[] {
    const selected = Array.from(this.entries.values()).filter(
      (e) => !scopeFilter || e.scope === scopeFilter
    );
    const idSet = new Set(selected.map((e) => e.service.id));

    // Validate all dependencies exist (session services may depend on process services)
    for (const entry of selected) {
      for (const dep of entry.service.dependencies ?? []) {
        if (!this.entries.has(dep)) {
          throw new ServiceGraphError(
            'MISSING_DEPENDENCY',
            `Service "${entry.service.id}" depends on unknown service "${dep}"`
          );
        }
        const depEntry = this.entries.get(dep)!;
        if (entry.scope === 'process' && depEntry.scope === 'session') {
          throw new ServiceGraphError(
            'MISSING_DEPENDENCY',
            `Process-scoped service "${entry.service.id}" cannot depend on session-scoped service "${dep}"`
          );
        }
      }
    }

    // Kahn's algorithm within selected scope
    const inDegree = new Map<string, number>();
    const dependents = new Map<string, string[]>();
    for (const entry of selected) {
      inDegree.set(entry.service.id, 0);
      dependents.set(entry.service.id, []);
    }

    for (const entry of selected) {
      for (const dep of entry.service.dependencies ?? []) {
        if (!idSet.has(dep)) continue; // already started in process scope
        inDegree.set(entry.service.id, (inDegree.get(entry.service.id) ?? 0) + 1);
        dependents.get(dep)!.push(entry.service.id);
      }
    }

    const queue: string[] = [];
    for (const [id, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(id);
    }

    const ordered: SystemService[] = [];
    while (queue.length > 0) {
      const id = queue.shift()!;
      ordered.push(this.entries.get(id)!.service);
      for (const next of dependents.get(id) ?? []) {
        const nextDeg = (inDegree.get(next) ?? 1) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) queue.push(next);
      }
    }

    if (ordered.length !== selected.length) {
      throw new ServiceGraphError(
        'CIRCULAR_DEPENDENCY',
        'Circular dependency detected in system service graph'
      );
    }

    return ordered;
  }

  async bootScope(scope: ServiceScope, signal?: AbortSignal): Promise<void> {
    const controller = new AbortController();
    const effectiveSignal = signal ?? controller.signal;
    const ordered = this.getTopologicalOrder(scope);
    const initializedIds: string[] = [];

    try {
      for (const svc of ordered) {
        if (effectiveSignal.aborted) {
          throw new ServiceGraphError('STARTUP_FAILED', `Boot aborted before initializing "${svc.id}"`);
        }
        const entry = this.entries.get(svc.id)!;
        if (entry.state === 'started') continue;
        try {
          if (svc.initialize) {
            await svc.initialize({ scope: entry.scope }, effectiveSignal);
          }
          entry.state = 'initialized';
          entry.error = undefined;
          initializedIds.push(svc.id);
        } catch (err) {
          entry.state = 'failed';
          entry.error = err instanceof Error ? err.message : String(err);
          if (entry.critical) {
            throw err;
          }
        }
      }

      for (const svc of ordered) {
        if (effectiveSignal.aborted) {
          throw new ServiceGraphError('STARTUP_FAILED', `Boot aborted before starting "${svc.id}"`);
        }
        const entry = this.entries.get(svc.id)!;
        if (entry.state !== 'initialized') continue;
        try {
          if (svc.start) {
            await svc.start(effectiveSignal);
          }
          entry.state = 'started';
          entry.error = undefined;
        } catch (err) {
          entry.state = 'failed';
          entry.error = err instanceof Error ? err.message : String(err);
          if (entry.critical) {
            throw err;
          }
        }
      }
    } catch (err) {
      // Rollback initialized/started services in reverse topological order
      for (const id of [...initializedIds].reverse()) {
        const entry = this.entries.get(id);
        if (!entry || entry.state === 'disposed') continue;
        try {
          await entry.service.dispose?.();
        } catch {
          // Best-effort rollback
        }
        entry.state = 'disposed';
      }
      if (err instanceof ServiceGraphError) throw err;
      throw new ServiceGraphError(
        'STARTUP_FAILED',
        `Critical service startup failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  async disposeScope(scope?: ServiceScope): Promise<void> {
    const ordered = this.getTopologicalOrder(scope);
    for (const svc of [...ordered].reverse()) {
      const entry = this.entries.get(svc.id)!;
      if (entry.state === 'disposed' || entry.state === 'registered') {
        entry.state = 'disposed';
        continue;
      }
      try {
        await svc.dispose?.();
      } catch {
        // Isolate disposal failures so remaining services still clean up
      }
      entry.state = 'disposed';
    }
  }

  getStatuses(): ServiceStatusSnapshot[] {
    return Array.from(this.entries.values()).map((e) => ({
      id: e.service.id,
      scope: e.scope,
      critical: e.critical,
      state: e.state,
      error: e.error,
    }));
  }
}
