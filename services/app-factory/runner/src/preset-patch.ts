export const FACTORY_RUNTIME_VERSION = '0.4.0-rc.1';
export const FACTORY_POLICY_VERSION = 'adr-040-v1';
export const FACTORY_PATCH_FILENAME = 'factory.patch.json';

export const ISOLATED_FACTORY_DISABLED_PLUGINS = [
  'tool-web',
  'tool-plugin-manager',
  'tool-cordis',
  'upstream-skills',
  'mcp-resources',
  'session-title-llm',
  'schedule',
  'tool-schedule',
  'tool-ask-user',
  'tool-subagent',
  'tool-subagent-fork',
  'tool-subagent-control',
  'tool-agent-team',
] as const;

/**
 * Pure-JSON controlled Cordis patch compiler for App Factory isolated DSH executions.
 * Emits strict JSON via `JSON.stringify` (eliminating raw string-concatenated YAML
 * and `!!js` host execution risk) while pinning read-only factory skill roots.
 */
export function compileIsolatedFactoryPresetPatch(skillsRoot: string): string {
  const patch: Array<Record<string, unknown>> = [
    {
      id: 'skill-filesystem',
      config: {
        includeDefaultRoots: false,
        customSkillDirs: [skillsRoot],
        watch: false,
      },
    },
    ...ISOLATED_FACTORY_DISABLED_PLUGINS.map((id) => ({
      id,
      disabled: true,
    })),
  ];
  return `${JSON.stringify(patch, null, 2)}\n`;
}
