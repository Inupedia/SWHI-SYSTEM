import { appendFileSync } from 'node:fs';
import type { HarnessNotification } from '@deepseek-ai/dsh-sdk-client';
import { readModelUsageDelta } from './usage-budget.js';

export function requestMetrics(notification: HarnessNotification) {
  const delta = readModelUsageDelta(notification);
  if (!delta || notification.method !== 'session.event') return null;
  const event = notification.params.event as { type?: string; data?: { interrupted?: boolean; usage?: unknown; message?: { usage?: unknown } } };
  const usage = (event.data?.usage ?? event.data?.message?.usage) as Record<string, unknown> | undefined;
  const metric = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  const cost = usage?.cost as { total?: unknown } | number | undefined;
  return {
    ...delta,
    outcome: event.type === 'assistant/attempt' ? 'attempt' : event.data?.interrupted ? 'interrupted' : 'message',
    usageReported: Boolean(usage),
    reasoningTokens: metric(usage?.reasoningTokens),
    cacheRead: metric(usage?.cacheReadTokens ?? usage?.cacheRead),
    cacheWrite: metric(usage?.cacheWriteTokens ?? usage?.cacheWrite),
    reportedCost: metric(typeof cost === 'number' ? cost : cost?.total),
  };
}

// Store only numeric measurements and host-selected labels outside the developer sandbox.
export function recordMetric(file: string, fields: Record<string, unknown>) {
  try {
    appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...fields }) + '\n', { mode: 0o600 });
  } catch {
    console.warn('[runner] cannot persist DSH metrics');
  }
}
