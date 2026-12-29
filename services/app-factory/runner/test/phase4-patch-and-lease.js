import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileIsolatedFactoryPresetPatch,
  FACTORY_PATCH_FILENAME,
  FACTORY_POLICY_VERSION,
  FACTORY_RUNTIME_VERSION,
  ISOLATED_FACTORY_DISABLED_PLUGINS,
} from '../dist/preset-patch.js';
import { ModelRouter, buildModelPolicy } from '../dist/runtime/model-router.js';

test('Phase 4 compileIsolatedFactoryPresetPatch emits pure JSON with zero raw YAML risk and disables all 13 untrusted plugins', () => {
  assert.equal(FACTORY_RUNTIME_VERSION, '0.4.0-rc.1');
  assert.equal(FACTORY_POLICY_VERSION, 'adr-040-v1');
  assert.equal(FACTORY_PATCH_FILENAME, 'factory.patch.json');

  const raw = compileIsolatedFactoryPresetPatch('/opt/app-factory/skills');
  assert.equal(raw.includes('!!js'), false);
  const parsed = JSON.parse(raw);
  assert.equal(Array.isArray(parsed), true);

  const skillNode = parsed.find((x) => x.id === 'skill-filesystem');
  assert.deepEqual(skillNode, {
    id: 'skill-filesystem',
    config: {
      includeDefaultRoots: false,
      customSkillDirs: ['/opt/app-factory/skills'],
      watch: false,
    },
  });

  const disabledIds = parsed.filter((x) => x.disabled === true).map((x) => x.id);
  for (const id of ISOLATED_FACTORY_DISABLED_PLUGINS) {
    assert.equal(disabledIds.includes(id), true, `Missing disabled plugin ${id}`);
  }
});

test('Phase 4 ModelRouter detects expiring short lease credentials and rotates API key seamlessly without invalidating frozen policy snapshot', () => {
  const runnerConfig = {
    modelProvider: 'deepseek',
    model: 'deepseek-chat',
    visualModel: 'deepseek-chat',
    apiKey: 'fallback',
  };
  const soonIso = new Date(Date.now() + 60_000).toISOString();
  const conn = {
    connectionId: 'primary',
    baseUrl: 'http://ai-api:3006/api/v1/internal/ai/proxy/v1',
    model: 'deepseek-chat',
    visualModel: 'deepseek-chat',
    apiKey: 'swhi_lease_old_token_0000000000000000',
    accessTokenExpiresAt: soonIso,
  };
  const policy = buildModelPolicy(runnerConfig, conn);
  const router = new ModelRouter(policy, soonIso);
  const frozenBefore = router.snapshot();

  assert.equal(router.needsTokenRenewal(180_000), true);
  const extendedIso = new Date(Date.now() + 900_000).toISOString();
  router.rotateAccessToken('swhi_lease_new_token_1111111111111111', extendedIso);

  assert.equal(router.needsTokenRenewal(180_000), false);
  assert.equal(router.resolve('build').apiKey, 'swhi_lease_new_token_1111111111111111');
  assert.equal(router.resolve('review').apiKey, 'swhi_lease_new_token_1111111111111111');
  assert.equal(router.resolve('visual').apiKey, 'swhi_lease_new_token_1111111111111111');
  assert.equal(router.validateAgainstFrozen(frozenBefore).action, 'allow');
});
