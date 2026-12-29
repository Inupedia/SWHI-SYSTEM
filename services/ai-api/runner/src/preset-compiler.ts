import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  RunnerAgentSpec,
  RunnerChildAgentEntry,
  RunnerSkillSnapshot,
} from './schemas.js';

export interface MaterializedAgentPreset {
  presetId: string;
  skillsRootDir: string | null;
  manifestSha256: string;
}

function renderSkillMarkdownFile(skill: RunnerSkillSnapshot): string {
  const lines = [
    '---',
    `name: ${JSON.stringify(skill.slug)}`,
    `description: ${JSON.stringify(skill.description)}`,
  ];
  if (skill.declaredTools.length > 0) {
    lines.push(`allowed-tools: ${JSON.stringify(skill.declaredTools.join(' '))}`);
  }
  lines.push('---', '', skill.instructionsMarkdown.trim(), '');
  return lines.join('\n');
}

export async function materializeLockedAgentSnapshot(params: {
  snapshotBaseDir: string;
  agent: Pick<
    RunnerAgentSpec,
    'agentId' | 'slug' | 'version' | 'systemPrompt' | 'mountedSkills'
  >;
  runtimeVersion: string;
  policyVersion: string;
}): Promise<MaterializedAgentPreset> {
  const { agent } = params;
  const safeVer = agent.version.replace(/[^a-zA-Z0-9_-]/g, '_');
  const presetId = `${agent.slug}--${safeVer}`;
  const agentRoot = path.join(params.snapshotBaseDir, presetId);
  await mkdir(agentRoot, { recursive: true });

  const hash = createHash('sha256');
  hash.update(`${agent.agentId}:${agent.slug}:${agent.version}:${agent.systemPrompt}:`);
  hash.update(`${params.runtimeVersion}:${params.policyVersion}:`);

  let skillsRootDir: string | null = null;
  if (agent.mountedSkills.length > 0) {
    skillsRootDir = path.join(agentRoot, 'skills');
    await mkdir(skillsRootDir, { recursive: true });
    const sorted = [...agent.mountedSkills].sort((a, b) => a.slug.localeCompare(b.slug));
    for (const skill of sorted) {
      const skillDir = path.join(skillsRootDir, skill.slug);
      await mkdir(skillDir, { recursive: true });
      const rendered = renderSkillMarkdownFile(skill);
      await writeFile(path.join(skillDir, 'SKILL.md'), rendered, 'utf8');
      hash.update(`skill:${skill.slug}@${skill.version}:${rendered}`);

      const refs = Object.entries(skill.references).sort(([a], [b]) => a.localeCompare(b));
      for (const [relPath, content] of refs) {
        const cleanRel = relPath.replace(/^\/+/, '');
        if (!cleanRel || cleanRel.includes('..') || path.isAbsolute(cleanRel)) {
          throw new Error(`Illegal skill reference path: ${relPath}`);
        }
        const target = path.join(skillDir, 'references', cleanRel);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, content, 'utf8');
        hash.update(`ref:${skill.slug}/${cleanRel}:${content}`);
      }
    }
  }

  return {
    presetId,
    skillsRootDir,
    manifestSha256: hash.digest('hex'),
  };
}

export interface CompiledPresetNode {
  presetId: string;
  systemPrompt: string;
  toolPolicy: 'none' | 'allowlist' | 'all_authorized';
  skillsRootDir: string | null;
  mcpEndpointUrl: string;
  mcpToken: string;
  childPresetIds: string[];
  maxDelegationDepth: number;
  enableTeamBoard: boolean;
  maxEvidenceChars: number;
}

/**
 * Pure JSON Cordis patch compiler for `dsh --profile sdk-preset`.
 * Uses `JSON.stringify` exclusively (zero raw YAML parsing -> zero `!!js` host execution).
 * Restricted tier NEVER enables `tool-bash`, `tool-pwsh`, `tool-fs`, `tool-fs-search`,
 * `tool-web`, `tool-cordis`, `tool-plugin-manager`, `upstream-skills`, or `mcp-resources`.
 */
export function compileRestrictedSdkPresetPatch(params: {
  rootPresetId: string;
  nodes: CompiledPresetNode[];
  provider: {
    id: string;
    baseUrl: string;
    apiKeyEnv: string;
    model: string;
    supportsVision: boolean;
    maxTokens: number;
    contextWindow: number;
    timeoutMs: number;
  };
}): string {
  const presetRows = params.nodes.map((node, idx) => {
    const plugins: Array<Record<string, unknown>> = [
      {
        id: 'persona',
        name: '@deepseek-ai/dsh-persona',
        config: {
          prefix: node.systemPrompt,
          complete: true,
          includeRuntimeContext: false,
        },
      },
    ];

    if (node.skillsRootDir) {
      plugins.push(
        {
          id: 'skill-filesystem',
          name: '@deepseek-ai/dsh-skill-filesystem',
          config: {
            providerName: `swhi-skills-${node.presetId}`,
            includeDefaultRoots: false,
            customSkillDirs: [node.skillsRootDir],
            watch: false,
          },
        },
        {
          id: 'tool-skill',
          name: '@deepseek-ai/dsh-tool-skill',
        }
      );
    }

    if (node.mcpToken && node.toolPolicy !== 'none') {
      plugins.push({
        id: 'mcp-swhi',
        name: '@deepseek-ai/dsh-mcp-client',
        config: {
          serverName: 'swhi',
          transport: 'streamable-http',
          url: node.mcpEndpointUrl,
          headers: {
            Authorization: `Bearer ${node.mcpToken}`,
          },
          failOnStartupError: true,
          toolLoading: 'eager',
          startupTimeoutMs: 10_000,
          toolCallTimeoutMs: 30_000,
          reconnect: { enabled: false },
        },
      });
    }

    if (node.childPresetIds.length > 0 && node.maxDelegationDepth > 0) {
      plugins.push(
        {
          id: 'tool-subagent',
          name: '@deepseek-ai/dsh-tool-subagent',
          config: {
            provider: 'spawn',
            toolName: 'subagent',
            allowedAgentPresets: node.childPresetIds,
            ...(node.childPresetIds.length === 1
              ? { agentPreset: node.childPresetIds[0] }
              : {}),
            maxDepth: node.maxDelegationDepth,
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

    if (node.enableTeamBoard) {
      plugins.push({
        id: 'tool-agent-team',
        name: '@deepseek-ai/dsh-tool-agent-team',
      });
    }

    const prunerThreshold = Math.max(16_384, node.maxEvidenceChars + 4_096);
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
            headChars: Math.max(12_000, node.maxEvidenceChars),
            tailChars: 2_048,
          },
        },
      ],
    });

    return {
      id: `preset-${node.presetId}`,
      name: '@deepseek-ai/dsh-agent-preset',
      config: {
        id: node.presetId,
        order: 100 + idx,
        plugins,
      },
    };
  });

  const patch = [
    { id: 'upstream-skills', disabled: true },
    { id: 'mcp-resources', disabled: true },
    { id: 'tool-agent-team', disabled: true },
    { id: 'session-title-llm', disabled: true },
    {
      id: 'agent-preset-registry',
      disabled: false,
      config: { default: params.rootPresetId },
    },
    { insert: presetRows },
    {
      id: 'llm-pi-ai',
      config: {
        providers: {
          [params.provider.id]: {
            api: 'openai-completions',
            baseURL: params.provider.baseUrl,
            apiKeyEnv: params.provider.apiKeyEnv,
            timeoutMs: params.provider.timeoutMs,
            compat: {
              supportsDeveloperRole: false,
              supportsReasoningEffort: false,
              supportsStore: false,
              maxTokensField: 'max_tokens',
            },
            models: [
              {
                id: params.provider.model,
                contextWindow: params.provider.contextWindow,
                maxTokens: params.provider.maxTokens,
                input: params.provider.supportsVision ? ['text', 'image'] : ['text'],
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

  return JSON.stringify(patch, null, 2);
}

export async function buildTurnPatchBundle(params: {
  snapshotBaseDir: string;
  agent: RunnerAgentSpec;
  childAgents: readonly RunnerChildAgentEntry[];
  runtimeVersion: string;
  policyVersion: string;
  mcpEndpointUrl: string;
  mcpToken: string;
  provider: {
    id: string;
    baseUrl: string;
    apiKeyEnv: string;
    model: string;
    supportsVision: boolean;
    maxTokens: number;
    contextWindow: number;
    timeoutMs: number;
  };
}): Promise<{
  patchJson: string;
  manifestSha256: string;
}> {
  const rootSnap = await materializeLockedAgentSnapshot({
    snapshotBaseDir: params.snapshotBaseDir,
    agent: params.agent,
    runtimeVersion: params.runtimeVersion,
    policyVersion: params.policyVersion,
  });

  const childNodes: CompiledPresetNode[] = [];
  const childPresetIds: string[] = [];
  const bundleHash = createHash('sha256').update(rootSnap.manifestSha256);

  for (const child of params.childAgents) {
    const childSnap = await materializeLockedAgentSnapshot({
      snapshotBaseDir: params.snapshotBaseDir,
      agent: child,
      runtimeVersion: params.runtimeVersion,
      policyVersion: params.policyVersion,
    });
    childPresetIds.push(childSnap.presetId);
    bundleHash.update(`:child:${childSnap.manifestSha256}`);
    childNodes.push({
      presetId: childSnap.presetId,
      systemPrompt: child.systemPrompt,
      toolPolicy: child.toolPolicy,
      skillsRootDir: childSnap.skillsRootDir,
      mcpEndpointUrl: child.mcpEndpointUrl,
      mcpToken: child.mcpToken,
      childPresetIds: [],
      maxDelegationDepth: 0,
      enableTeamBoard: params.agent.enableTeamBoard,
      maxEvidenceChars: child.maxEvidenceChars,
    });
  }

  const rootNode: CompiledPresetNode = {
    presetId: rootSnap.presetId,
    systemPrompt: params.agent.systemPrompt,
    toolPolicy: params.agent.toolPolicy,
    skillsRootDir: rootSnap.skillsRootDir,
    mcpEndpointUrl: params.mcpEndpointUrl,
    mcpToken: params.mcpToken,
    childPresetIds,
    maxDelegationDepth: params.agent.maxDelegationDepth,
    enableTeamBoard: params.agent.enableTeamBoard,
    maxEvidenceChars: params.agent.maxEvidenceChars,
  };

  return {
    patchJson: compileRestrictedSdkPresetPatch({
      rootPresetId: rootSnap.presetId,
      nodes: [rootNode, ...childNodes],
      provider: params.provider,
    }),
    manifestSha256: bundleHash.digest('hex'),
  };
}
