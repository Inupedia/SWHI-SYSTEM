import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

export const SwhiToolPolicySchema = z.enum(['none', 'allowlist', 'all_authorized']);
export type SwhiToolPolicy = z.infer<typeof SwhiToolPolicySchema>;

export const SwhiSkillSnapshotSpecSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.string().min(1).max(64),
  description: z.string().min(1).max(240),
  instructionsMarkdown: z.string().min(1).max(64_000),
  declaredTools: z.array(z.string().min(1)).default([]),
  references: z.record(z.string(), z.string()).default({}),
});
export type SwhiSkillSnapshotSpec = z.infer<typeof SwhiSkillSnapshotSpecSchema>;

export const SwhiDeclarativeAgentSpecSchema = z.object({
  agentId: z.string().min(1).max(64),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  systemPrompt: z.string().min(1).max(32_000),
  toolPolicy: SwhiToolPolicySchema,
  allowedToolIds: z.array(z.string().min(1)).default([]),
  mountedSkills: z.array(SwhiSkillSnapshotSpecSchema).default([]),
  allowedChildAgentSlugs: z.array(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)).default([]),
  maxDelegationDepth: z.number().int().min(0).max(4).default(0),
  enableTeamBoard: z.boolean().default(false),
  enableAskUser: z.boolean().default(false),
  maxEvidenceChars: z.number().int().min(1_024).max(128_000).default(24_000),
});
export type SwhiDeclarativeAgentSpec = z.infer<typeof SwhiDeclarativeAgentSpecSchema>;

export interface LockedRunVersionManifest {
  agentId: string;
  agentSlug: string;
  agentVersion: string;
  skillVersions: Record<string, string>;
  runtimeVersion: string;
  policyVersion: string;
  manifestSha256: string;
}

export interface PermissionCeilingInput {
  /** All tools the human actor currently holds permission for. */
  userGrantedTools: Iterable<string>;
  /** Tools permitted for the calling application policy. */
  appPolicyTools: Iterable<string>;
  /** Tools visible to all members of the current audience (e.g. group chat intersection). */
  audienceAllowedTools: Iterable<string>;
  /** Declarative tool policy on the agent itself. */
  agentToolPolicy: SwhiToolPolicy;
  /** Explicit agent tool allowlist (used when agentToolPolicy === 'allowlist'). */
  agentAllowedToolIds?: Iterable<string>;
  /** Optional parent task delegation ceiling (subagents can never exceed parent scope). */
  parentDelegationCeiling?: Iterable<string>;
}

/**
 * Expert-reviewed authorization ceiling formula:
 * ceiling = user ∩ appPolicy ∩ agentScope ∩ audience ∩ (parentDelegation ?? U)
 *
 * Skills NEVER appear in the ceiling calculation: a Skill can activate pre-authorized
 * tools on demand, but can never widen an agent's authorization ceiling.
 */
export function computeAgentPermissionCeiling(input: PermissionCeilingInput): string[] {
  if (input.agentToolPolicy === 'none') return [];

  const userSet = new Set(input.userGrantedTools);
  const appSet = new Set(input.appPolicyTools);
  const audienceSet = new Set(input.audienceAllowedTools);
  const parentSet = input.parentDelegationCeiling ? new Set(input.parentDelegationCeiling) : null;
  const agentAllowSet =
    input.agentToolPolicy === 'allowlist' ? new Set(input.agentAllowedToolIds ?? []) : null;

  const ceiling: string[] = [];
  for (const toolId of userSet) {
    if (!appSet.has(toolId)) continue;
    if (!audienceSet.has(toolId)) continue;
    if (parentSet && !parentSet.has(toolId)) continue;
    if (agentAllowSet && !agentAllowSet.has(toolId)) continue;
    ceiling.push(toolId);
  }
  return ceiling.sort();
}

/**
 * Active turn tools = ceiling ∩ (baseTools ∪ loadedSkillDeclaredTools).
 */
export function computeActiveTurnTools(params: {
  ceiling: Iterable<string>;
  baseTools: Iterable<string>;
  loadedSkillDeclaredTools?: Iterable<string>;
}): string[] {
  const ceilingSet = new Set(params.ceiling);
  const candidates = new Set<string>([
    ...params.baseTools,
    ...(params.loadedSkillDeclaredTools ?? []),
  ]);
  return [...candidates].filter((id) => ceilingSet.has(id)).sort();
}

function renderSkillFile(skill: SwhiSkillSnapshotSpec): string {
  const frontmatterLines = [
    '---',
    `name: ${JSON.stringify(skill.slug)}`,
    `description: ${JSON.stringify(skill.description)}`,
  ];
  if (skill.declaredTools.length > 0) {
    frontmatterLines.push(
      `allowed-tools: ${JSON.stringify(skill.declaredTools.join(' '))}`
    );
  }
  frontmatterLines.push('---', '', skill.instructionsMarkdown.trim(), '');
  return frontmatterLines.join('\n');
}

export interface PinnedAgentSnapshot {
  presetId: string;
  skillsRootDir: string | null;
  referenceFiles: Map<string, string>;
  versionManifest: LockedRunVersionManifest;
}

/**
 * Writes an immutable, content-addressed Skill & reference snapshot directory
 * for one locked agent version so later edits to mutable definitions never
 * alter an in-flight or resumed DSH session.
 */
export async function materializePinnedAgentSnapshot(params: {
  snapshotBaseDir: string;
  agent: SwhiDeclarativeAgentSpec;
  runtimeVersion: string;
  policyVersion: string;
}): Promise<PinnedAgentSnapshot> {
  const agent = SwhiDeclarativeAgentSpecSchema.parse(params.agent);
  const presetId = `${agent.slug}--${agent.version.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const agentRoot = path.join(params.snapshotBaseDir, presetId);
  await mkdir(agentRoot, { recursive: true });

  const hash = createHash('sha256');
  hash.update(`${agent.agentId}:${agent.slug}:${agent.version}:${agent.systemPrompt}:`);
  hash.update(`${params.runtimeVersion}:${params.policyVersion}:`);

  const skillVersions: Record<string, string> = {};
  const referenceFiles = new Map<string, string>();
  let skillsRootDir: string | null = null;

  if (agent.mountedSkills.length > 0) {
    skillsRootDir = path.join(agentRoot, 'skills');
    await mkdir(skillsRootDir, { recursive: true });
    const sortedSkills = [...agent.mountedSkills].sort((a, b) => a.slug.localeCompare(b.slug));
    for (const skill of sortedSkills) {
      skillVersions[skill.slug] = skill.version;
      const skillDir = path.join(skillsRootDir, skill.slug);
      await mkdir(skillDir, { recursive: true });
      const rendered = renderSkillFile(skill);
      await writeFile(path.join(skillDir, 'SKILL.md'), rendered, { mode: 0o444 });
      hash.update(`skill:${skill.slug}@${skill.version}:${rendered}`);

      const refEntries = Object.entries(skill.references).sort(([a], [b]) => a.localeCompare(b));
      for (const [refRelPath, refContent] of refEntries) {
        const normalized = refRelPath.replace(/^\/+/, '');
        if (!normalized || normalized.includes('..') || path.isAbsolute(normalized)) {
          throw new Error(`Illegal skill reference path: ${refRelPath}`);
        }
        const target = path.join(skillDir, 'references', normalized);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, refContent, { mode: 0o444 });
        referenceFiles.set(`${skill.slug}/${normalized}`, target);
        hash.update(`ref:${skill.slug}/${normalized}:${refContent}`);
      }
    }
  }

  return {
    presetId,
    skillsRootDir,
    referenceFiles,
    versionManifest: {
      agentId: agent.agentId,
      agentSlug: agent.slug,
      agentVersion: agent.version,
      skillVersions,
      runtimeVersion: params.runtimeVersion,
      policyVersion: params.policyVersion,
      manifestSha256: hash.digest('hex'),
    },
  };
}

export interface CompiledPresetEntryInput {
  agent: SwhiDeclarativeAgentSpec;
  snapshot: PinnedAgentSnapshot;
  mcpEndpointUrl: string;
  mcpBearerToken: string;
  mcpToolLoading?: 'eager' | 'on-demand';
  childPresetIds?: string[];
}

/**
 * Generates a pure JSON-serialized Cordis patch for `dsh --profile sdk-preset`.
 * Because the patch is serialized exclusively with `JSON.stringify`, user-controlled
 * strings can NEVER inject YAML tags such as `!!js` or arbitrary Cordis plugin rows.
 */
export function compileControlledSdkPresetPatch(params: {
  rootPresetId: string;
  entries: CompiledPresetEntryInput[];
  provider: {
    id: string;
    baseUrl: string;
    apiKeyEnv: string;
    model: string;
    imageInput?: boolean;
    maxTokens?: number;
    contextWindow?: number;
    timeoutMs?: number;
  };
}): string {
  const presetInsertRows = params.entries.map((entry, idx) => {
    const agent = SwhiDeclarativeAgentSpecSchema.parse(entry.agent);
    const plugins: Array<Record<string, unknown>> = [
      {
        id: 'persona',
        name: '@deepseek-ai/dsh-persona',
        config: {
          prefix: agent.systemPrompt,
          complete: true,
          includeRuntimeContext: false,
        },
      },
    ];

    if (entry.snapshot.skillsRootDir) {
      plugins.push(
        {
          id: 'skill-filesystem',
          name: '@deepseek-ai/dsh-skill-filesystem',
          config: {
            providerName: `swhi-skills-${entry.snapshot.presetId}`,
            includeDefaultRoots: false,
            customSkillDirs: [entry.snapshot.skillsRootDir],
            watch: false,
          },
        },
        {
          id: 'tool-skill',
          name: '@deepseek-ai/dsh-tool-skill',
        }
      );
    }

    if (entry.mcpBearerToken && agent.toolPolicy !== 'none') {
      plugins.push({
        id: 'mcp-swhi',
        name: '@deepseek-ai/dsh-mcp-client',
        config: {
          serverName: 'swhi',
          transport: 'streamable-http',
          url: params.entries[idx]!.mcpEndpointUrl,
          headers: {
            Authorization: `Bearer ${entry.mcpBearerToken}`,
          },
          failOnStartupError: true,
          toolLoading: entry.mcpToolLoading ?? 'eager',
          startupTimeoutMs: 10_000,
          toolCallTimeoutMs: 30_000,
          reconnect: { enabled: false },
        },
      });
    }

    const childIds = entry.childPresetIds ?? [];
    if (childIds.length > 0 && agent.maxDelegationDepth > 0) {
      plugins.push(
        {
          id: 'tool-subagent',
          name: '@deepseek-ai/dsh-tool-subagent',
          config: {
            provider: 'spawn',
            toolName: 'subagent',
            allowedAgentPresets: childIds,
            ...(childIds.length === 1 ? { agentPreset: childIds[0] } : {}),
            maxDepth: agent.maxDelegationDepth,
            modelSelection: false,
            modelDiscovery: false,
          },
        },
        {
          id: 'tool-subagent-control',
          name: '@deepseek-ai/dsh-tool-subagent-control',
          config: { interrupt: false },
        }
      );
    }

    if (agent.enableTeamBoard) {
      plugins.push({
        id: 'tool-agent-team',
        name: '@deepseek-ai/dsh-tool-agent-team',
      });
    }

    if (agent.enableAskUser) {
      plugins.push({
        id: 'tool-ask-user',
        name: '@deepseek-ai/dsh-tool-ask-user',
      });
    }

    const prunerThreshold = Math.max(16_384, agent.maxEvidenceChars + 4_096);
    plugins.push({
      id: 'compaction',
      name: 'cordis:group',
      group: true,
      isolate: { compaction: true, toolResultPruner: true },
      config: [
        { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
        { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
        {
          id: 'tool-result-pruner',
          name: '@deepseek-ai/dsh-compaction-tool-result-pruner',
          config: {
            thresholdChars: prunerThreshold,
            headChars: Math.max(12_000, agent.maxEvidenceChars),
            tailChars: 2_048,
          },
        },
      ],
    });

    return {
      id: `preset-${entry.snapshot.presetId}`,
      name: '@deepseek-ai/dsh-agent-preset',
      config: {
        id: entry.snapshot.presetId,
        order: 100 + idx,
        plugins,
      },
    };
  });

  const patchRows: Array<Record<string, unknown>> = [
    { id: 'upstream-skills', disabled: true },
    { id: 'mcp-resources', disabled: true },
    { id: 'tool-agent-team', disabled: true },
    { id: 'session-title-llm', disabled: true },
    {
      id: 'agent-preset-registry',
      disabled: false,
      config: { default: params.rootPresetId },
    },
    { insert: presetInsertRows },
    {
      id: 'llm-pi-ai',
      config: {
        providers: {
          [params.provider.id]: {
            api: 'openai-completions',
            baseURL: params.provider.baseUrl,
            apiKeyEnv: params.provider.apiKeyEnv,
            timeoutMs: params.provider.timeoutMs ?? 60_000,
            compat: {
              supportsDeveloperRole: false,
              supportsReasoningEffort: false,
              supportsStore: false,
              maxTokensField: 'max_tokens',
            },
            models: [
              {
                id: params.provider.model,
                contextWindow: params.provider.contextWindow ?? 128_000,
                maxTokens: params.provider.maxTokens ?? 8_192,
                input: params.provider.imageInput ? ['text', 'image'] : ['text'],
              },
            ],
          },
        },
      },
    },
    {
      id: 'agent-default-model',
      config: {
        provider: params.provider.id,
        model: params.provider.model,
      },
    },
  ];

  return JSON.stringify(patchRows, null, 2);
}
