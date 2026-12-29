export interface TurnConcurrencyLimiterOptions {
  maxConcurrentTurns: number;
  maxQueuedTurns?: number;
  queueTimeoutMs?: number;
}

interface QueuedTurnWaiter {
  settled: boolean;
  grant: () => void;
  reject: (err: Error) => void;
  cleanup: () => void;
}

function createCodedError(code: string, message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

/**
 * Bounded FIFO execution semaphore separating warm-session cache capacity (`maxWarmSlots`)
 * from actual concurrent DSH turn execution (`maxConcurrentTurns`), covering warm hits,
 * cold launches, transient overflow processes, and `reuseWarmSession=false` group specialists.
 */
export class TurnConcurrencyLimiter {
  private readonly maxConcurrentTurns: number;
  private readonly maxQueuedTurns: number;
  private readonly queueTimeoutMs: number;
  private activeCount = 0;
  private readonly queue: QueuedTurnWaiter[] = [];

  constructor(options: TurnConcurrencyLimiterOptions) {
    this.maxConcurrentTurns = Math.max(1, Math.floor(options.maxConcurrentTurns));
    this.maxQueuedTurns = Math.max(0, Math.floor(options.maxQueuedTurns ?? 32));
    this.queueTimeoutMs = Math.max(50, Math.floor(options.queueTimeoutMs ?? 60_000));
  }

  stats(): {
    activeTurns: number;
    queuedTurns: number;
    maxConcurrentTurns: number;
  } {
    return {
      activeTurns: this.activeCount,
      queuedTurns: this.queue.length,
      maxConcurrentTurns: this.maxConcurrentTurns,
    };
  }

  async acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) {
      throw createCodedError('CLIENT_ABORTED', 'Turn aborted before acquiring execution slot');
    }

    if (this.activeCount < this.maxConcurrentTurns) {
      this.activeCount += 1;
      return this.buildReleaseCallback();
    }

    if (this.queue.length >= this.maxQueuedTurns) {
      throw createCodedError(
        'RUNNER_QUEUE_FULL',
        `DSH runner execution queue full (${this.queue.length}/${this.maxQueuedTurns})`
      );
    }

    return new Promise<() => void>((resolve, reject) => {
      const removeFromQueue = (target: QueuedTurnWaiter) => {
        const idx = this.queue.indexOf(target);
        if (idx >= 0) this.queue.splice(idx, 1);
      };

      let timer: NodeJS.Timeout | null = null;
      const onAbort = () => {
        if (waiter.settled) return;
        waiter.settled = true;
        waiter.cleanup();
        removeFromQueue(waiter);
        reject(createCodedError('CLIENT_ABORTED', 'Turn aborted while waiting in runner queue'));
      };

      const waiter: QueuedTurnWaiter = {
        settled: false,
        cleanup: () => {
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
          signal?.removeEventListener('abort', onAbort);
        },
        grant: () => {
          if (waiter.settled) return;
          waiter.settled = true;
          waiter.cleanup();
          resolve(this.buildReleaseCallback());
        },
        reject: (err) => {
          if (waiter.settled) return;
          waiter.settled = true;
          waiter.cleanup();
          reject(err);
        },
      };

      timer = setTimeout(() => {
        if (waiter.settled) return;
        removeFromQueue(waiter);
        waiter.reject(
          createCodedError(
            'RUNNER_QUEUE_TIMEOUT',
            `Timed out after ${this.queueTimeoutMs}ms waiting for a DSH execution slot`
          )
        );
      }, this.queueTimeoutMs);
      timer.unref?.();

      signal?.addEventListener('abort', onAbort, { once: true });
      this.queue.push(waiter);
    });
  }

  private buildReleaseCallback(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      while (this.queue.length > 0) {
        const next = this.queue.shift()!;
        if (!next.settled) {
          next.grant();
          return;
        }
      }
      this.activeCount = Math.max(0, this.activeCount - 1);
    };
  }
}
