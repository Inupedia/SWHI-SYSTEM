import { describe, expect, it } from 'vitest';
import {
  CreateCreationRequestSchema,
  GeneratedAppIdSchema,
  JobBudgetSchema,
  PreviewAppIdSchema,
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
        requirement: '创建一个科学计算器',
        idempotencyKey: 'idem-key-123',
      }).success
    ).toBe(false);
    expect(
      CreateCreationRequestSchema.safeParse({
        requirement: '帮我创建一个系统原生的科学计算器 App',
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
});
