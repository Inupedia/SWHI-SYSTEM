import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunnerJobSpec } from './types.js';

export interface PromptContext {
  spec: RunnerJobSpec;
  artifactDir: string;
  phase: 'design' | 'build' | 'ship';
  reviewDir?: string;
  reviewInputDir?: string;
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

export function resolveEffectiveRequirementText(spec: Pick<RunnerJobSpec, 'requirement' | 'feedback' | 'priorRefinements' | 'effectiveRequirement'>): string {
  if (spec.effectiveRequirement && spec.effectiveRequirement.trim().length > 0) {
    return spec.effectiveRequirement;
  }
  const history = spec.priorRefinements ?? [];
  const feedback = spec.feedback?.trim() ?? '';
  if (history.length === 0 && !feedback) return spec.requirement;
  const sections = ['# 原始产品需求', '', spec.requirement.trim()];
  if (history.length > 0) {
    sections.push(
      '',
      '## 已验收的历史迭代（默认必须保留，除非本次修改明确变更）',
      '',
      ...history.map((item, idx) => `${idx + 1}. [v${item.version}] ${item.feedback.trim()}`)
    );
  }
  if (feedback) {
    sections.push('', '## 本次修改要求', '', feedback);
  }
  return sections.join('\n');
}

export function buildRefinementSection(spec: Pick<RunnerJobSpec, 'mode' | 'feedback' | 'priorRefinements'>): string {
  const history = spec.priorRefinements ?? [];
  const feedback = spec.feedback?.trim() ?? '';
  if (spec.mode !== 'refine' && history.length === 0 && !feedback) {
    return '';
  }
  const lines: string[] = ['', '## Cumulative refinement & regression baseline', ''];
  if (history.length > 0) {
    lines.push('### Inherited accepted refinements (must remain working unless superseded):', '');
    for (const item of history) {
      lines.push(`- v${item.version}: ${item.feedback.trim()}`);
    }
    lines.push('');
  }
  if (feedback) {
    lines.push('### Current requested modification (mandatory for this version):', '', '```text', feedback, '```', '');
  }
  lines.push(
    '- Read `.factory/product-spec.md` and `.factory/base-acceptance-criteria.json` (when present) to preserve existing accepted features alongside the requested modification.',
    '- Every new change in this refinement AND unaffected existing capabilities must be traced to `REQ-*` and covered by executable browser acceptance criteria (regression protection).',
    ''
  );
  return lines.join('\n');
}

export function baseVariables(context: PromptContext): Record<string, string> {
  const { spec, artifactDir } = context;
  const effectiveRequirement = resolveEffectiveRequirementText(spec);
  return {
    JOB_ID: spec.jobId,
    REQUIREMENT: spec.requirement,
    EFFECTIVE_REQUIREMENT: effectiveRequirement,
    FEEDBACK: spec.feedback ?? '无',
    REFINEMENT_SECTION: buildRefinementSection(spec),
    WORKSPACE: spec.workspacePath,
    ARTIFACT_DIR: artifactDir,
    APP_ID: spec.appId,
    VERSION: spec.version,
    OFFICIAL_ORIGIN: spec.officialOrigin,
    PREVIEW_ORIGIN: spec.previewOrigin,
    OWNER: spec.owner.displayName,
    MODE: spec.mode,
    TEST_IDS: 'IDs from the frozen, job-specific acceptance-criteria.json',
    SKILLS_ROOT: spec.skillsRoot,
    TEMPLATE_ROOT: spec.templateRoot,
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
    APP_SOURCE_PATH: path.join(context.spec.workspacePath, 'src/App.tsx'),
  };
}

export function reviewVariables(context: PromptContext): Record<string, string> {
  return {
    ...baseVariables(context),
    WORKSPACE: context.reviewDir ?? context.spec.workspacePath,
    REVIEW_INPUT: context.reviewInputDir ?? context.spec.workspacePath,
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
    FROZEN_CRITERIA_PATH: path.join(context.artifactDir, 'design/frozen-acceptance-criteria.json'),
  };
}

export async function visualReviewPrompt(): Promise<string> {
  return readFile(path.join(PROMPTS_ROOT, 'visual-review.md'), 'utf8');
}
