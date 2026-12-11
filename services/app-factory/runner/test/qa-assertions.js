import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNumber } from '../dist/qa.js';

test('numeric acceptance checks the entire scalar including grouped and scientific values', () => {
  for (const [raw, expected] of [['14', 14], [' −.5 ', -0.5], ['1,234.50', 1234.5], ['1e-3', 0.001], ['0', 0]]) {
    assert.equal(parseNumber(raw), expected);
  }
});

test('numeric acceptance rejects partial matches and ambiguous values', () => {
  for (const raw of ['14 / 99', '14 errors', 'total 14', '1,2', '1 4', '', 'Infinity', '1e999']) {
    assert.throws(() => parseNumber(raw), /numeric value/i);
  }
});
