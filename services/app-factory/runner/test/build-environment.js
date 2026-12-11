import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isolatedCommandEnvironment } from '../dist/build.js';
import { DSH_LANDLOCK_READ_ROOTS } from '../dist/dsh.js';

test('build and test commands get only the explicit non-secret environment', () => {
  const previous = new Map([
    ['DEEPSEEK_API_KEY', process.env.DEEPSEEK_API_KEY],
    ['FACTORY_RUNNER_TOKEN', process.env.FACTORY_RUNNER_TOKEN],
    ['UNEXPECTED_PARENT_VALUE', process.env.UNEXPECTED_PARENT_VALUE],
  ]);
  try {
    process.env.DEEPSEEK_API_KEY = 'test-secret-do-not-print';
    process.env.FACTORY_RUNNER_TOKEN = 'test-runner-token';
    process.env.UNEXPECTED_PARENT_VALUE = 'must-not-inherit';

    const env = isolatedCommandEnvironment('/job/workspace', {
      readOnlyPaths: ['/job/evidence'],
      writablePaths: ['/job/logs'],
    });

    assert.equal(env.HOME, '/job/workspace/.factory/exec-home');
    assert.equal(env.PATH, '/usr/local/bin:/usr/bin:/bin');
    assert.match(env.FACTORY_LANDLOCK_RO, /\/job\/evidence/);
    // Trusted build/test commands have a whitelisted environment; /proc is
    // required for Vitest worker teardown. Agent DSH roots still exclude it.
    assert.equal(env.FACTORY_LANDLOCK_RO.includes('/proc'), true);
    assert.equal(env.FACTORY_LANDLOCK_RW.includes('/job/logs'), true);
    assert.equal('DEEPSEEK_API_KEY' in env, false);
    assert.equal('FACTORY_RUNNER_TOKEN' in env, false);
    assert.equal('UNEXPECTED_PARENT_VALUE' in env, false);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('DSH agents cannot read procfs process environments through Landlock', () => {
  assert.equal(DSH_LANDLOCK_READ_ROOTS.includes('/proc'), false);
});
