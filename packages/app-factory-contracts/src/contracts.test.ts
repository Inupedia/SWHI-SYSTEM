import { describe, expect, it } from 'vitest';
import {
  AcceptanceCriteriaSchema,
  BudgetPolicySchema,
  buildEffectiveRequirement,
  CreateCreationRequestSchema,
  FactoryAiStatusResponseSchema,
  GeneratedAppIdSchema,
  JobBudgetSchema,
  PreviewAppIdSchema,
  RunnerJobSpecSchema,
  RunnerModelConnectionSchema,
  RunnerPrototypePreviewRequestSchema,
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

  it('validates runner budgets, lease-proxied RunnerModelConnection, and FactoryAiStatusResponse', () => {
    expect(
      JobBudgetSchema.safeParse({
        maxModelCalls: 12,
        maxTokens: 100000,
        maxSubagents: 3,
        deadlineAt: new Date().toISOString(),
      }).success
    ).toBe(true);

    expect(
      RunnerModelConnectionSchema.safeParse({
        connectionId: 'ai:deepseek:api.deepseek.com',
        baseUrl: 'http://ai-api:3006/api/v1/internal/ai/proxy/v1',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        apiKey: 'swhi_lease_token_0123456789abcdef',
      }).success
    ).toBe(true);

    expect(
      FactoryAiStatusResponseSchema.safeParse({
        configured: true,
        appEnabled: true,
        runnerReady: true,
        supportsVision: true,
        supportsReasoning: true,
        providerLabel: 'DeepSeek',
        defaultModel: 'deepseek-chat',
      }).success
    ).toBe(true);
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

  it('builds cumulative effective requirements, validates budget policies, and validates prototype preview payloads', () => {
    expect(buildEffectiveRequirement('创建一个计算器')).toBe('创建一个计算器');
    const refined = buildEffectiveRequirement(
      '创建一个个人任务清单',
      [{ version: '0.1.1', feedback: '增加优先级筛选' }],
      '增加本地导出 CSV 功能'
    );
    expect(refined).toContain('创建一个个人任务清单');
    expect(refined).toContain('[v0.1.1] 增加优先级筛选');
    expect(refined).toContain('增加本地导出 CSV 功能');

    expect(
      BudgetPolicySchema.safeParse({
        maxModelCalls: 150,
        maxTokens: 4_000_000,
        softTokens: 2_500_000,
        deadlineMinutes: 30,
        onBudgetExceeded: 'pause_for_approval',
        updatedAt: null,
      }).success
    ).toBe(true);

    expect(
      RunnerPrototypePreviewRequestSchema.safeParse({
        jobId: '11111111-1111-4111-8111-111111111111',
        relativePath: 'jobs/11111111-1111-4111-8111-111111111111/prototype-dist',
        sha256: 'a'.repeat(64),
        title: '个人任务清单',
      }).success
    ).toBe(true);

    expect(
      RunnerJobSpecSchema.shape.priorRefinements.safeParse([
        { version: '0.1.1', feedback: '增加暗色模式' },
      ]).success
    ).toBe(true);
  });
});
