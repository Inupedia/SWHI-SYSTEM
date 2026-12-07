import type { FastifyReply } from 'fastify';

/** Shared process-level limits. A queued job spends time from the same deadline as a running job. */
export class ProviderRunner {
  private active = 0;
  private readonly pending = new Set<() => void>();

  constructor(
    private readonly timeoutMs = 5_000,
    private readonly concurrency = 8,
    private readonly maxPending = 64
  ) {}

  run<T>(task: (signal: AbortSignal) => Promise<T>, parentSignal?: AbortSignal): Promise<T> {
    const deadline = AbortSignal.timeout(this.timeoutMs);
    const signal = parentSignal ? AbortSignal.any([parentSignal, deadline]) : deadline;
    if (signal.aborted) return Promise.reject(signal.reason);
    if (this.active >= this.concurrency && this.pending.size >= this.maxPending) {
      return Promise.reject(new Error('Provider queue is full'));
    }

    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        this.pending.delete(start);
        reject(signal.reason);
      };
      const start = () => {
        this.pending.delete(start);
        if (signal.aborted) return;
        this.active += 1;
        void Promise.resolve().then(() => {
          signal.throwIfAborted();
          return task(signal);
        }).then(resolve, reject).finally(() => {
          // A provider that ignores cancellation keeps its slot until it actually stops.
          signal.removeEventListener('abort', onAbort);
          this.active -= 1;
          this.pending.values().next().value?.();
        });
      };
      signal.addEventListener('abort', onAbort, { once: true });
      if (this.active < this.concurrency) start();
      else this.pending.add(start);
    });
  }
}

export async function whileClientConnected<T>(
  reply: FastifyReply,
  run: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  reply.raw.once('close', cancel);
  if (reply.raw.destroyed) cancel();
  try {
    return await run(controller.signal);
  } finally {
    reply.raw.off('close', cancel);
  }
}
