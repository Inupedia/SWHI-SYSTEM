import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunnerJobSpec } from './types.js';

export interface PromptContext {
  spec: RunnerJobSpec;
  artifactDir: string;
  phase: 'design' | 'build' | 'ship';
  reviewDir?: string;
  extra?: Record<string, string>;
}

const PROMPTS_ROOT = process.env.FACTORY_PROMPTS_ROOT?.trim()
  ? path.resolve(process.env.FACTORY_PROMPTS_ROOT)
  : path.resolve(import.meta.dirname, '../../engineering/prompts');

export function promptsRoot(): string {
  return PROMPTS_ROOT;
}

export async function renderPrompt(name: string, variables: Record<string, string>): Promise<string> {
  const fileName = name.endsWith('.md') ? name : `${name}.md`;
  const template = await readFile(path.join(PROMPTS_ROOT, fileName), 'utf8');
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_match, key: string) => variables[key] ?? '');
}

export function baseVariables(context: PromptContext): Record<string, string> {
  const { spec, artifactDir } = context;
  return {
    REQUIREMENT: spec.requirement,
    FEEDBACK: spec.feedback ?? '无',
    WORKSPACE: spec.workspacePath,
    ARTIFACT_DIR: artifactDir,
    APP_ID: spec.appId,
    VERSION: spec.version,
    OFFICIAL_ORIGIN: spec.officialOrigin,
    PREVIEW_ORIGIN: spec.previewOrigin,
    OWNER: spec.owner.displayName,
    MODE: spec.mode,
    TEST_IDS: 'CAL-01..CAL-24, UI-01..UI-14',
    SKILLS_ROOT: spec.skillsRoot,
    TEMPLATE_ROOT: spec.templateRoot,
    ...context.extra,
  };
}

export function executionContext(context: PromptContext): string {
  const { spec, phase } = context;
  const lines = [
    '',
    '## Host-controlled execution context',
    '',
    `- Phase: ${phase}`,
    `- Workspace: ${spec.workspacePath}`,
    `- Allocated App ID: ${spec.appId}`,
    `- Allocated version: ${spec.version}`,
    `- Official origin (do not invent another): ${spec.officialOrigin}`,
    `- Evidence directory (outside the app source): ${context.artifactDir}`,
    '- Load the named skills through the `skill` tool before starting work.',
    '- Do not ask the user questions. Make reasonable, documented decisions.',
    '- Never run or inspect the hidden acceptance tests. The trusted verifier owns them.',
    '- Do not claim that gates passed; the host decides gates from machine evidence.',
    '- Finish with a short factual summary of what you produced.',
    '',
  ];
  return lines.join('\n');
}

export function designVariables(context: PromptContext): Record<string, string> {
  return {
    ...baseVariables(context),
    PLAN_PATH: path.join(context.spec.workspacePath, '.factory/plan.md'),
    CRITERIA_PATH: path.join(context.spec.workspacePath, '.factory/acceptance-criteria.json'),
    PROTOTYPE_PATH: path.join(context.spec.workspacePath, '.factory/prototype/index.html'),
  };
}

export function reviewVariables(context: PromptContext): Record<string, string> {
  return {
    ...baseVariables(context),
    WORKSPACE: context.reviewDir ?? context.spec.workspacePath,
    REVIEW_DIR: context.reviewDir ?? '',
    REVIEW_OUTPUT: context.reviewDir
      ? path.join(context.reviewDir, '.factory/review.json')
      : '',
  };
}

export function buildVariables(context: PromptContext): Record<string, string> {
  return {
    ...baseVariables(context),
    MANIFEST_PATH: path.join(context.spec.workspacePath, 'app.manifest.json'),
    SOURCE_PATH: path.join(context.spec.workspacePath, 'src'),
    TESTS_PATH: path.join(context.spec.workspacePath, 'tests'),
  };
}

export function shipVariables(context: PromptContext): Record<string, string> {
  return {
    ...baseVariables(context),
    BUILD_CMD: './node_modules/.bin/vite build',
    TEST_CMD: './node_modules/.bin/vitest run',
  };
}

export function visualReviewPrompt(): string {
  return [
    'You are an independent visual reviewer for a SWHI-native application.',
    'You will receive screenshots of the same application rendered in a system window across themes,',
    'font scales, accent colours, materials and viewport sizes.',
    'Judge visual quality and consistency with the SWHI design language: clear hierarchy, restrained',
    'surfaces, no clutter, no oversized empty cards, no broken or overlapping layout, legible numbers',
    'and controls, consistent spacing and radius. Be conservative: fail on any visible clipping,',
    'overlap, unreadable text, or obviously non-native visual treatment.',
    'Return ONLY valid JSON with this shape:',
    '{"verdict":"pass"|"fail","notes":"...","viewed":["id1","id2"],"findings":[{"id":"V-1","severity":"blocker|major|minor|note","summary":"..."}]}',
    'Every screenshot id you were given must appear in "viewed".',
  ].join('\n');
}
