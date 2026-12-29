import { z } from 'zod';

export const RunnerToolPolicySchema = z.enum(['none', 'allowlist', 'all_authorized']);
export type RunnerToolPolicy = z.infer<typeof RunnerToolPolicySchema>;

export const RunnerSkillSnapshotSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.string().min(1).max(64),
  description: z.string().min(1).max(240),
  instructionsMarkdown: z.string().min(1).max(64_000),
  declaredTools: z.array(z.string().min(1)).default([]),
  references: z.record(z.string(), z.string()).default({}),
});
export type RunnerSkillSnapshot = z.infer<typeof RunnerSkillSnapshotSchema>;

export const RunnerChildAgentEntrySchema = z.object({
  agentId: z.string().min(1).max(64),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  systemPrompt: z.string().min(1).max(32_000),
  toolPolicy: RunnerToolPolicySchema,
  mountedSkills: z.array(RunnerSkillSnapshotSchema).default([]),
  mcpEndpointUrl: z.string().url(),
  mcpToken: z.string().min(16).max(512),
  maxEvidenceChars: z.number().int().min(1024).max(128_000).default(24_000),
});
export type RunnerChildAgentEntry = z.infer<typeof RunnerChildAgentEntrySchema>;

export const RunnerAgentSpecSchema = z.object({
  agentId: z.string().min(1).max(64),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  systemPrompt: z.string().min(1).max(32_000),
  toolPolicy: RunnerToolPolicySchema,
  mountedSkills: z.array(RunnerSkillSnapshotSchema).default([]),
  maxDelegationDepth: z.number().int().min(0).max(4).default(0),
  enableTeamBoard: z.boolean().default(false),
  maxEvidenceChars: z.number().int().min(1024).max(128_000).default(24_000),
});
export type RunnerAgentSpec = z.infer<typeof RunnerAgentSpecSchema>;

export const RunnerTurnRequestSchema = z
  .object({
    runId: z.string().min(8).max(128),
    actorUserId: z.string().min(1).max(64),
    callerAppId: z.string().min(1).max(64),
    sessionKey: z.string().min(1).max(200),
    dshSessionId: z.string().min(8).max(160).nullable().optional(),
    reuseWarmSession: z.boolean().default(true),
    prompt: z.string().min(1).max(64_000),
    images: z
      .array(
        z.object({
          mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
          dataBase64: z.string().min(16).max(12_000_000),
        })
      )
      .max(6)
      .default([]),
    agent: RunnerAgentSpecSchema,
    childAgents: z.array(RunnerChildAgentEntrySchema).max(8).default([]),
    runtimeVersion: z.string().min(1).max(32).default('0.4.0-rc.1'),
    policyVersion: z.string().min(1).max(32).default('adr-040-v2'),
    modelConnection: z.object({
      providerId: z.string().min(1).max(64).default('swhi-proxy'),
      baseUrl: z.string().url(),
      modelToken: z.string().min(16).max(512),
      model: z.string().min(1).max(120),
      supportsVision: z.boolean().default(false),
      maxTokens: z.number().int().min(16).max(32_768).default(8_192),
      contextWindow: z.number().int().min(4_096).max(1_000_000).default(128_000),
      credentialExpiresAtMs: z.number().int().positive(),
    }),
    mcpConnection: z.object({
      endpointUrl: z.string().url(),
      mcpToken: z.string().min(16).max(512),
      credentialExpiresAtMs: z.number().int().positive(),
    }),
    timeoutMs: z.number().int().min(2_000).max(600_000).default(120_000),
  })
  .strict();
export type RunnerTurnRequest = z.infer<typeof RunnerTurnRequestSchema>;

export const RunnerTurnResponseSchema = z.object({
  runId: z.string(),
  dshSessionId: z.string(),
  finalResponse: z.string(),
  finishReason: z.string().nullable(),
  warmHit: z.boolean(),
  resumedFromDisk: z.boolean(),
  elapsedMs: z.number().int().min(0),
  skillsUsed: z.array(z.string()),
  subagentSessions: z.array(z.string()),
  toolCallCount: z.number().int().min(0),
  usage: z.object({
    modelCalls: z.number().int().min(0),
    inputTokens: z.number().int().min(0),
    outputTokens: z.number().int().min(0),
    totalTokens: z.number().int().min(0),
  }),
  manifestSha256: z.string(),
});
export type RunnerTurnResponse = z.infer<typeof RunnerTurnResponseSchema>;

export const RunnerEvictSessionSchema = z
  .object({
    actorUserId: z.string().min(1).max(64),
    callerAppId: z.string().min(1).max(64),
    sessionKey: z.string().min(1).max(200),
  })
  .strict();
