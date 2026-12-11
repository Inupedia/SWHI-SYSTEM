import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AcceptanceCriteriaSchema } from '../dist/types.js';

const jobId = '11111111-1111-4111-8111-111111111111';
const requirementSha256 = 'a'.repeat(64);

function criteria(steps, overrides = {}) {
  return {
    schemaVersion: 2,
    jobId,
    requirementSha256,
    criteria: [{
      id: 'AC-01',
      statement: 'The requested behavior is observable.',
      requirementRefs: ['REQ-01'],
      severity: 'major',
      verification: { kind: 'browser', steps },
      ...overrides,
    }],
  };
}

const target = { by: 'testId', value: 'result' };

test('rejects a criterion that only performs actions', () => {
  const parsed = AcceptanceCriteriaSchema.safeParse(criteria([
    { action: 'fill', target, value: 'x' },
    { action: 'click', target: { by: 'role', role: 'button', name: 'Save' } },
  ]));
  assert.equal(parsed.success, false);
  assert.match(JSON.stringify(parsed.error.issues), /at least one assertion/);
});

test('accepts the extended assertion DSL and applies matcher defaults', () => {
  const parsed = AcceptanceCriteriaSchema.safeParse(criteria([
    { action: 'select', target, value: 'high' },
    { action: 'check', target: { by: 'role', role: 'checkbox', name: 'Done' } },
    { action: 'reload' },
    { action: 'expectText', target, value: '42' },
    { action: 'expectEqual', target, value: '42' },
    { action: 'expectNumber', target, value: 42, tolerance: 0.5 },
  ]));
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
  const steps = parsed.data.criteria[0].verification.steps;
  const text = steps.find((step) => step.action === 'expectText');
  const check = steps.find((step) => step.action === 'check');
  const equal = steps.find((step) => step.action === 'expectEqual');
  const number = steps.find((step) => step.action === 'expectNumber');
  assert.equal(text.match, 'contains');
  assert.equal(check.checked, true);
  assert.equal(equal.field, 'text');
  assert.equal(number.tolerance, 0.5);
  assert.equal(number.field, 'text');
});

test('rejects an invalid regex matcher', () => {
  const parsed = AcceptanceCriteriaSchema.safeParse(criteria([
    { action: 'expectText', target, value: '([', match: 'regex' },
  ]));
  assert.equal(parsed.success, false);
  assert.match(JSON.stringify(parsed.error.issues), /valid regular expression/);
});

test('rejects more than two reload steps', () => {
  const parsed = AcceptanceCriteriaSchema.safeParse(criteria([
    { action: 'reload' }, { action: 'reload' }, { action: 'reload' },
    { action: 'expectVisible', target },
  ]));
  assert.equal(parsed.success, false);
  assert.match(JSON.stringify(parsed.error.issues), /At most two reload steps/);
});

test('rejects duplicate criterion ids', () => {
  const value = criteria([{ action: 'expectVisible', target }]);
  value.criteria.push({ ...value.criteria[0], statement: 'Another statement' });
  const parsed = AcceptanceCriteriaSchema.safeParse(value);
  assert.equal(parsed.success, false);
  assert.match(JSON.stringify(parsed.error.issues), /ids must be unique/);
});
