import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LiveUsageBudget } from '../dist/usage-budget.js';

function event(type, data = {}) {
  return { method: 'session.event', params: { event: { type, data } } };
}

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
