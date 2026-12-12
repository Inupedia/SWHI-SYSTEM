import { describe, expect, it } from 'vitest';
import {
  AcceptanceCriteriaSchema,
  CreateCreationRequestSchema,
  DiscoverModelsRequestSchema,
  DiscoverModelsResponseSchema,
  FACTORY_MODEL_PROVIDERS,
  GeneratedAppIdSchema,
  JobBudgetSchema,
  ModelSettingsResponseSchema,
  PreviewAppIdSchema,
  RunnerModelConnectionSchema,
  SaveModelSettingsSchema,
  UpdateCreationRequestSchema,
} from './index.js';

describe('app factory contracts', () => {
  it('accepts namespaced generated app ids only', () => {
    expect(GeneratedAppIdSchema.safeParse('factory.generated.calc').success).toBe(true);
    expect(GeneratedAppIdSchema.safeParse('calc').success).toBe(false);
    expect(GeneratedAppIdSchema.safeParse('factory.generated.').success).toBe(false);
    expect(GeneratedAppIdSchema.safeParse('factory.generated.Abc').success).toBe(false);
  });

  it('accepts preview app ids only in the preview namespace', () => {
    expect(PreviewAppIdSchema.safeParse('factory.preview.abcdefgh').success).toBe(true);
    expect(PreviewAppIdSchema.safeParse('factory.generated.abcdefgh').success).toBe(false);
  });

  it('requires a bounded requirement and idempotency key', () => {
    expect(
      CreateCreationRequestSchema.safeParse({
        requirement: '   ',
        idempotencyKey: 'idem-key-123',
      }).success
    ).toBe(false);
    expect(
      CreateCreationRequestSchema.safeParse({
        requirement: '我需要一个计算器',
        idempotencyKey: 'idem-key-123',
      }).success
    ).toBe(true);
  });

  it('validates runner budgets', () => {
    expect(
      JobBudgetSchema.safeParse({
        maxModelCalls: 12,
        maxTokens: 100000,
        maxSubagents: 3,
        deadlineAt: new Date().toISOString(),
      }).success
    ).toBe(true);
  });

  it('validates dynamic model discovery requests, optional apiKey save, and independent visualConnection', () => {
    expect(FACTORY_MODEL_PROVIDERS.deepseek.model).toBe('deepseek-chat');
    expect(FACTORY_MODEL_PROVIDERS.deepseek.supportsVision).toBe(false);

    // Requires apiKey or useSavedKey
    expect(DiscoverModelsRequestSchema.safeParse({ provider: 'qwen' }).success).toBe(false);
    expect(
      DiscoverModelsRequestSchema.safeParse({ provider: 'qwen', useSavedKey: true }).success
    ).toBe(true);
    // Custom provider requires baseUrl
    expect(
      DiscoverModelsRequestSchema.safeParse({ provider: 'custom', apiKey: 'sk-12345678' }).success
    ).toBe(false);
    expect(
      DiscoverModelsRequestSchema.safeParse({
        provider: 'custom',
        baseUrl: 'https://gateway.example.com/v1',
        apiKey: 'sk-12345678',
      }).success
    ).toBe(true);

    expect(
      DiscoverModelsResponseSchema.safeParse({
        provider: 'qwen',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        source: 'remote',
        models: [
          { id: 'qwen-plus', supportsVisionHint: false, supportsReasoningHint: false },
          { id: 'qwen3-vl-plus', supportsVisionHint: true, supportsReasoningHint: false },
        ],
      }).success
    ).toBe(true);

    // Updating models on same provider allows omitting apiKey & pairing an independent visualConnection
    expect(
      SaveModelSettingsSchema.safeParse({
        provider: 'deepseek',
        model: 'deepseek-chat',
        reasoningModel: 'deepseek-reasoner',
        visualModel: 'qwen3-vl-plus',
        visualConnection: {
          provider: 'qwen',
          apiKey: 'sk-vision-123456',
        },
      }).success
    ).toBe(true);

    expect(
      RunnerModelConnectionSchema.safeParse({
        connectionId: 'settings:deepseek:api.deepseek.com',
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        apiKey: 'sk-primary-123456',
        visualConnection: {
          connectionId: 'settings:visual:qwen:dashscope.aliyuncs.com',
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          model: 'qwen3-vl-plus',
          apiKey: 'sk-vision-123456',
        },
      }).success
    ).toBe(true);

    // Backward-compatible with legacy BFF responses that omit baseUrl/reasoningModel/visualConnection
    const legacy = ModelSettingsResponseSchema.safeParse({
      settings: {
        provider: 'deepseek',
        model: 'deepseek-chat',
        visualModel: 'deepseek-chat',
        updatedAt: '2026-12-12T10:00:00.000Z',
      },
      runnerReady: true,
    });
    expect(legacy.success).toBe(true);
    if (legacy.success) {
      expect(legacy.data.settings?.baseUrl).toBe('https://api.deepseek.com');
      expect(legacy.data.settings?.hasApiKey).toBe(true);
    }
  });

  it('supports interactive game QA DSL steps (wait, holdKey, expectAttribute) and creation rename', () => {
    const valid = AcceptanceCriteriaSchema.safeParse({
      schemaVersion: 2,
      jobId: '11111111-1111-4111-8111-111111111111',
      requirementSha256: 'a'.repeat(64),
      criteria: [
        {
          id: 'GAME-01',
          statement: 'Starting Level 1 and holding ArrowRight moves Mario and updates HUD state',
          requirementRefs: ['REQ-01'],
          severity: 'blocker',
          verification: {
            kind: 'browser',
            steps: [
              { action: 'click', target: { by: 'role', role: 'button', name: '开始游戏' } },
              { action: 'holdKey', target: { by: 'testId', value: 'game-canvas' }, value: 'ArrowRight', durationMs: 300 },
              { action: 'wait', durationMs: 200 },
              {
                action: 'expectAttribute',
                target: { by: 'testId', value: 'game-canvas' },
                attribute: 'data-game-state',
                value: 'playing',
                match: 'exact',
              },
            ],
          },
        },
      ],
    });
    expect(valid.success).toBe(true);

    expect(UpdateCreationRequestSchema.safeParse({ title: '20关卡像素马里奥' }).success).toBe(true);
    expect(UpdateCreationRequestSchema.safeParse({ title: '   ' }).success).toBe(false);
  });
});
