import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LiveUsageBudget } from '../dist/usage-budget.js';
import { ProgressMonitor } from '../dist/progress.js';
import { needsSessionHandoff } from '../dist/dsh.js';

function event(type, data = {}) {
  return { method: 'session.event', params: { event: { type, data } } };
}

test('unlimited jobs account for more than 220 calls and ten million tokens', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 0, maxTokens: 0, maxSubagents: 1 });
  for (let call = 0; call < 240; call += 1) {
    assert.equal(budget.record(event('assistant/message', { usage: { totalTokens: 50_000 } })), false);
  }
  assert.equal(usage.modelCalls, 240);
  assert.equal(usage.totalTokens, 12_000_000);
  assert.equal(budget.record({ method: 'subagent.started', params: { childSessionId: 'child1' } }), false);
  assert.equal(budget.record({ method: 'subagent.started', params: { childSessionId: 'child2' } }), true);
  assert.equal(budget.exhaustionReason, 'subagents');
});

test('repairs continue beyond two rounds while evidence improves, then replan and stop a stall', () => {
  const monitor = new ProgressMonitor();
  assert.equal(monitor.evaluate(['A', 'B', 'C', 'D'], 'one'), 'continue');
  assert.equal(monitor.evaluate(['A', 'B', 'C'], 'two'), 'continue');
  assert.equal(monitor.evaluate(['A', 'B'], 'three'), 'continue');
  assert.equal(monitor.evaluate(['A'], 'four'), 'continue');
  assert.equal(monitor.evaluate(['A'], 'five'), 'replan');
  assert.equal(monitor.evaluate(['A'], 'five'), 'continue');
  assert.equal(monitor.evaluate(['B'], 'six'), 'continue');
  assert.equal(monitor.evaluate(['A'], 'seven'), 'continue');
  assert.equal(monitor.evaluate(['A'], 'eight'), 'pause');
});

test('counts every assistant request and trips exactly at the configured call limit', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 2, maxTokens: 1000, maxSubagents: 3 });

  assert.equal(budget.record(event('user/message')), false);
  assert.equal(budget.record(event('assistant/message', { usage: { inputTokens: 12, outputTokens: 5 } })), false);
  assert.equal(budget.record(event('assistant/message', { message: {} })), true);
  assert.deepEqual(usage, { modelCalls: 2, inputTokens: 12, outputTokens: 5, totalTokens: 17, subagents: 0 });
  assert.equal(budget.exhausted, true);
});

test('counts provider attempts without surface messages or token metadata', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 1, maxTokens: 1000, maxSubagents: 3 });

  assert.equal(budget.record(event('assistant/attempt')), true);
  assert.equal(usage.modelCalls, 1);
});

test('token accounting includes cached tokens and authoritative totals', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 10, maxTokens: 100, maxSubagents: 3 });

  assert.equal(budget.record(event('assistant/message', {
    usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 70, cacheWriteTokens: 15 },
  })), true);
  assert.equal(usage.inputTokens, 10);
  assert.equal(usage.outputTokens, 5);
  assert.equal(usage.totalTokens, 100);
});

test('enforces concurrent subagent limits and retains the total launched count', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 10, maxTokens: 1000, maxSubagents: 1 });

  assert.equal(budget.record({ method: 'subagent.started', params: { childSessionId: 'child-1' } }), false);
  assert.equal(budget.record({ method: 'subagent.finished', params: { childSessionId: 'child-1' } }), false);
  assert.equal(budget.record({ method: 'subagent.started', params: { childSessionId: 'child-2' } }), false);
  assert.equal(budget.record({ method: 'subagent.started', params: { childSessionId: 'child-3' } }), true);
  assert.equal(usage.subagents, 3);
});

test('reserves model-call budget for concurrent child sessions that may still be in flight', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 4, maxTokens: 1000, maxSubagents: 3 });

  budget.record({ method: 'subagent.started', params: { childSessionId: 'child-1' } });
  budget.record({ method: 'subagent.started', params: { childSessionId: 'child-2' } });
  assert.equal(budget.record(event('assistant/message')), false);
  assert.equal(budget.record(event('assistant/message')), true);
  assert.equal(usage.modelCalls, 2);
});

test('stops before the token cap using the largest observed request as in-flight headroom', () => {
  const usage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0 };
  const budget = new LiveUsageBudget(usage, { maxModelCalls: 10, maxTokens: 1000, maxSubagents: 3 });

  assert.equal(budget.record(event('assistant/message', {
    usage: { inputTokens: 450, outputTokens: 50, totalTokens: 500 },
  })), false);
  assert.equal(budget.tokenSafeLimit, 900);
  assert.equal(budget.record(event('assistant/message', {
    usage: { inputTokens: 350, outputTokens: 50, totalTokens: 400 },
  })), true);
  assert.equal(usage.totalTokens, 900);
  assert.equal(budget.exhaustionReason, 'tokens');
});

test('ProgressMonitor.evaluateDetailed identifies repeated issues, unchanged workspace, oscillation and stall', () => {
  const monitor = new ProgressMonitor();
  assert.equal(monitor.evaluateDetailed(['ERR-1', 'ERR-2'], 'hash-1').reason, 'improved');
  const repeated = monitor.evaluateDetailed(['ERR-1', 'ERR-2'], 'hash-2');
  assert.equal(repeated.decision, 'replan');
  assert.equal(repeated.reason, 'repeated_issues');
  const unchanged = monitor.evaluateDetailed(['ERR-1', 'ERR-3'], 'hash-2');
  assert.equal(unchanged.decision, 'continue');
  assert.equal(unchanged.reason, 'workspace_unchanged');
  assert.equal(unchanged.resolvedCount, 1);
  const osc = monitor.evaluateDetailed(['ERR-1', 'ERR-2'], 'hash-3');
  assert.equal(osc.reason, 'oscillating');
});

test('needsSessionHandoff recognizes context overflow and missing session errors', () => {
  assert.equal(needsSessionHandoff(new Error('context_length_exceeded: max 128k')), true);
  assert.equal(needsSessionHandoff(new Error('Prompt is too long for model window')), true);
  assert.equal(needsSessionHandoff(new Error('SESSION_NOT_FOUND')), true);
  assert.equal(needsSessionHandoff(new Error('SyntaxError in user code')), false);
});
