export type NetProbeResult =
  | { status: 'online'; latencyMs: number }
  | { status: 'offline'; latencyMs: number; cached: true };

export async function netProbe(
  check: () => Promise<void>,
  timeoutMs = 1500
): Promise<NetProbeResult> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('NET_PROBE_TIMEOUT')), timeoutMs);
      }),
    ]);
    return { status: 'online', latencyMs: Date.now() - started };
  } catch {
    return { status: 'offline', latencyMs: Date.now() - started, cached: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
