import { describe, expect, it } from 'vitest';
import {
  AI_BUDGET_PRESETS,
  AI_MODEL_PROVIDERS,
  AI_WORKSPACE_APP_ID,
  AiAppPolicySchema,
  AiCreateLeaseRequestSchema,
  AiDiscoverModelsRequestSchema,
  AiSaveModelSettingsSchema,
  AiStreamEventSchema,
  AiUpdateAppPolicySchema,
  AppCapabilitySchema,
  AppManifestSchema,
  RpcMethodSchema,
  SpotlightAiIntentRequestSchema,
  SpotlightAiIntentResponseSchema,
  SpotlightExecuteCommandEventSchema,
  SpotlightRegisteredCommandItemSchema,
  computeAiTokenSafeThreshold,
  computeAiTokenSafetyReserve,
  estimateAiObservedCallTokens,
} from './index.js';

describe('AI Platform & Spotlight IoC Action Contracts (ADR-035)', () => {
  it('validates AI capabilities, RPC methods, and provider presets', () => {
    expect(AI_WORKSPACE_APP_ID).toBe('ai.workspace');
    expect(AI_MODEL_PROVIDERS.deepseek.supportsVision).toBe(false);
    expect(AI_MODEL_PROVIDERS.qwen.supportsVision).toBe(true);
    expect(AI_BUDGET_PRESETS.standard.maxTokens).toBe(4_000_000);

    expect(AppCapabilitySchema.safeParse('ai:invoke').success).toBe(true);
    expect(AppCapabilitySchema.safeParse('ai:assist').success).toBe(true);
    expect(RpcMethodSchema.safeParse('ai.getAvailability').success).toBe(true);
    expect(RpcMethodSchema.safeParse('ai.openHub').success).toBe(true);
  });

  it('enforces custom baseUrl requirement and model settings rules', () => {
    expect(
      AiSaveModelSettingsSchema.safeParse({
        provider: 'custom',
        model: 'qwen2.5-coder',
        visualModel: 'qwen2.5-vl',
      }).success
    ).toBe(false);

    expect(
      AiSaveModelSettingsSchema.safeParse({
        provider: 'deepseek',
        model: 'deepseek-chat',
        visualModel: 'qwen3-vl-plus',
        reasoningModel: 'deepseek-reasoner',
        apiKey: 'sk-valid-key-123456',
        visualConnection: {
          provider: 'qwen',
          apiKey: 'sk-qwen-valid-123456',
        },
      }).success
    ).toBe(true);

    expect(
      AiDiscoverModelsRequestSchema.safeParse({
        provider: 'deepseek',
      }).success
    ).toBe(false);

    expect(
      AiDiscoverModelsRequestSchema.safeParse({
        provider: 'deepseek',
        useSavedKey: true,
      }).success
    ).toBe(true);
  });

  it('validates per-app policies, token safety reserve math, and lease schemas', () => {
    expect(
      AiAppPolicySchema.safeParse({
        appId: 'factory.workspace',
        label: '应用工厂',
        description: '三阶段代码生成与双浏览器验收',
        enabled: true,
        allowedRoles: ['chat', 'reasoning', 'vision'],
        maxModelCallsPerTask: 150,
        maxTokensPerTask: 4_000_000,
        softTokensPerTask: 2_500_000,
        dailyTokenLimit: 0,
        deadlineMinutes: 30,
        onBudgetExceeded: 'pause_for_approval',
      }).success
    ).toBe(true);

    // Rejects softTokens >= maxTokensPerTask when both > 0
    expect(
      AiUpdateAppPolicySchema.safeParse({
        enabled: true,
        maxModelCallsPerTask: 100,
        maxTokensPerTask: 1_000_000,
        softTokensPerTask: 1_000_000,
        dailyTokenLimit: 0,
        deadlineMinutes: 30,
        onBudgetExceeded: 'fail',
      }).success
    ).toBe(false);

    expect(computeAiTokenSafetyReserve(0, { maxObservedCallTokens: 8000 })).toBe(0);
    expect(computeAiTokenSafeThreshold(100_000, { maxObservedCallTokens: 3000, activeSubagents: 1 })).toBe(
      94_000
    );
    expect(estimateAiObservedCallTokens({ modelCalls: 10, totalTokens: 50_000 })).toBe(5000);

    expect(
      AiCreateLeaseRequestSchema.safeParse({
        callerAppId: 'factory.workspace',
        externalRef: 'job-001',
        actorUserId: 'user-1',
        actorLogin: 'admin',
      }).success
    ).toBe(true);
  });

  it('supports backward-compatible Spotlight paramsSchema and static manifest draft commands', () => {
    const manifest = AppManifestSchema.safeParse({
      schemaVersion: 1,
      id: 'production.management',
      version: '1.0.0',
      name: '生产项目管理',
      icon: 'icon:projects',
      category: 'engineering',
      entry: 'http://127.0.0.1:5177/',
      allowedOrigins: ['http://127.0.0.1:5177'],
      capabilities: ['window:title', 'ai:assist'],
      spotlightCommands: [
        {
          id: 'pm.create-handoff',
          title: '发起专业提资',
          description: '在指定工程项目下预填跨专业提资单草稿',
          mode: 'draft',
          route: '/collaboration/handoffs/new',
          paramsSchema: {
            projectId: { type: 'string', description: '项目编号或名称', required: true },
            discipline: {
              type: 'enum',
              description: '接收专业',
              enumValues: ['水工', '施工', '机电', '水文'],
            },
          },
        },
      ],
      sdkVersion: { min: 1, max: 1 },
    });
    expect(manifest.success).toBe(true);

    expect(
      SpotlightRegisteredCommandItemSchema.safeParse({
        id: 'task.create',
        title: '创建协作任务',
        description: '为项目成员创建待办任务草稿',
        mode: 'draft',
        paramsSchema: {
          title: { type: 'string', required: true },
          priority: { type: 'enum', enumValues: ['low', 'medium', 'high'] },
        },
      }).success
    ).toBe(true);

    expect(
      SpotlightExecuteCommandEventSchema.safeParse({
        invocationId: 'spot-ai-1',
        commandId: 'pm.create-handoff',
        mode: 'draft',
        route: '/collaboration/handoffs/new',
        input: { text: '给淠史杭项目机电专业发提资' },
        params: { projectId: 'P-102', discipline: '机电' },
      }).success
    ).toBe(true);

    expect(
      SpotlightAiIntentRequestSchema.safeParse({
        query: '给当前项目的机电组发个提资单',
        activeContext: {
          appId: 'production.management',
          context: { type: 'project', id: 'P-102', label: '淠史杭灌区改造' },
        },
        availableActions: [
          {
            appId: 'production.management',
            appName: '生产项目管理',
            commandId: 'pm.create-handoff',
            source: 'manifest',
            mode: 'draft',
            title: '发起专业提资',
            route: '/collaboration/handoffs/new',
          },
        ],
      }).success
    ).toBe(true);

    expect(
      SpotlightAiIntentResponseSchema.safeParse({
        matched: true,
        summary: '将在「生产项目管理」中打开专业提资草稿（项目：P-102，专业：机电）',
        confidence: 'high',
        action: {
          appId: 'production.management',
          appName: '生产项目管理',
          commandId: 'pm.create-handoff',
          source: 'manifest',
          mode: 'draft',
          title: '发起专业提资',
          route: '/collaboration/handoffs/new',
          params: { projectId: 'P-102', discipline: '机电' },
        },
      }).success
    ).toBe(true);

    expect(
      AiStreamEventSchema.safeParse({
        type: 'text.delta',
        delta: '你好',
      }).success
    ).toBe(true);
  });
});
