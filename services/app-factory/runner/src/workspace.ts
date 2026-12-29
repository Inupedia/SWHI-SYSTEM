import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import type { RunnerJobSpec } from './types.js';
import { writeEngineeringPack } from './engineering-pack.js';
import { resolveEffectiveRequirementText } from './prompts.js';

const execFileAsync = promisify(execFile);

export const EXCLUDED_FROM_SOURCE = new Set([
  'node_modules',
  'dist',
  '.git',
  '.turbo',
  'coverage',
  'test-results',
  'playwright-report',
  '.DS_Store',
]);

async function copyTree(
  from: string,
  to: string,
  options: { exclude?: Set<string>; snapshot?: boolean } = {}
): Promise<void> {
  await mkdir(to, { recursive: true });
  const entries = await readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    if (options.exclude?.has(entry.name)) continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) await copyTree(source, target, options);
    else if (entry.isFile()) {
      await mkdir(path.dirname(target), { recursive: true });
      // Create snapshots in the artifact volume's shared group. DSH files may be 0600.
      if (options.snapshot) await writeFile(target, await readFile(source), { mode: 0o640, flag: 'wx' });
      else await cp(source, target);
    }
  }
}

export async function hashFile(filePath: string): Promise<string> {
  const bytes = await readFile(filePath);
  return createHash('sha256').update(bytes).digest('hex');
}

export async function hashTree(
  root: string,
  exclude: Set<string> = EXCLUDED_FROM_SOURCE
): Promise<string> {
  const hash = createHash('sha256');
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (exclude.has(entry.name)) continue;
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) {
        hash.update(`${next.split(path.sep).join('/')}\0`);
        hash.update(await readFile(path.join(root, next)));
      }
    }
  };
  await walk('');
  return hash.digest('hex');
}

export async function treeSize(
  root: string,
  exclude: Set<string> = EXCLUDED_FROM_SOURCE
): Promise<number> {
  let total = 0;
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    for (const entry of entries) {
      if (exclude.has(entry.name)) continue;
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) total += (await stat(path.join(root, next))).size;
    }
  };
  await walk('');
  return total;
}
function planSkeleton(spec: RunnerJobSpec): string {
  const priorHistoryBlock = (spec.priorRefinements ?? []).length > 0
    ? `### Inherited accepted refinements\n\n${(spec.priorRefinements ?? []).map((item) => `- [v${item.version}] ${item.feedback}`).join('\n')}\n\n`
    : '';
  return `# FACTORY:TODO 应用名称 — Design Plan

> The host pre-created this skeleton. Replace every FACTORY:TODO marker with the real design.
> The phase fails while any marker remains.

## 1. Frozen requirement & product specification

${spec.requirement}

${priorHistoryBlock}${spec.feedback ? `### Requested refinement\n\n${spec.feedback}\n` : ''}
${spec.mode === 'refine' ? `> Full cumulative product specification is frozen in \`.factory/product-spec.md\`. Retained regression criteria from the base version (when available) are in \`.factory/base-acceptance-criteria.json\`.\n` : ''}
## 2. Product behavior and semantics

- FACTORY:TODO enumerate requested user flows, state transitions, error states, persistence and recovery.

## 3. Architecture

- FACTORY:TODO application modules, platform SDK/system-ui integration, storage and trust boundaries.

## 4. Window, layout and accessibility

- FACTORY:TODO minimum/default/expanded window, focus order, accessible names, theme dimensions.

## 5. Acceptance mapping

- FACTORY:TODO map each requirement reference to a unique acceptance ID, severity and browser verification steps.

## 6. Implementation plan

- FACTORY:TODO ordered build steps and test strategy for Build.

## 7. Risks and assumptions

- FACTORY:TODO risks, assumptions, platform gaps.
`;
}

function criteriaSkeleton(spec: RunnerJobSpec): string {
  return `${JSON.stringify({
    schemaVersion: 2,
    jobId: spec.jobId,
    requirementSha256: spec.requirementSha256,
    criteria: [],
  }, null, 2)}\n`;
}

function designDecisionsSkeleton(): string {
  return `# Design decisions

- FACTORY:TODO window sizes, minimum width and layout breakpoints
- FACTORY:TODO focus order and keyboard map
- FACTORY:TODO accessible names
- FACTORY:TODO theme token/material/font/high-contrast behaviour
  - FACTORY:TODO decisions and open implementation gaps
`;
}

/** Pre-seeds product and acceptance artifacts. The React app in src/ is the runnable product UI. */
async function seedDesignSkeletons(workspace: string, spec: RunnerJobSpec): Promise<void> {
  const factoryDir = path.join(workspace, '.factory');
  await mkdir(factoryDir, { recursive: true });
  const files: Array<[string, string]> = [
    [path.join(factoryDir, 'plan.md'), planSkeleton(spec)],
    [path.join(factoryDir, 'acceptance-criteria.json'), criteriaSkeleton(spec)],
    [path.join(factoryDir, 'design-decisions.md'), designDecisionsSkeleton()],
  ];
  for (const [file, content] of files) {
    await writeFile(file, content, 'utf8').catch(() => {});
  }
}

const WORKSPACE_AGENTS = `# Generated App Workspace

This workspace is owned by the SWHI App Factory. Read
\`.factory/ENGINEERING.md\` first; it is the single mandatory engineering entry.

- Build a complete React 19 + TypeScript + Vite application in \`src/\`. Design and Build share this source tree; never create a parallel HTML/CSS/JS prototype.
- Use ONLY the public \`@swhi/system-ui\` barrel for controls, icons and layout primitives. Never hand-write native button/input/select/textarea/dialog/progress/table. The generated \`.factory/component-index.md\` lists every public symbol and its source module.
- Use only semantic SWHI theme tokens/classes. Never hardcode hex/rgb/hsl colours or redefine global theme variables.
- Keep the generated \`useWorkspaceSession\` theme/SDK binding.
- Never use \`eval\`, \`new Function\`, \`dangerouslySetInnerHTML\`, \`document.write\`, \`innerHTML\` assignment or remote script loading.
- Keep all user text plain text. Every interactive control must have an accessible name.
- Persist only product data required by the frozen requirement. Never store credentials, session tokens, or platform identity in browser storage.
- Network access at runtime is not available. Do not fetch remote resources.
- Read \`.factory/frozen-acceptance-criteria.json\` as the immutable contract; do not edit it. Each acceptance criterion needs at least one assertion step.
- Run \`node .factory/verify.mjs\` for a structured verification summary. Do not crawl \`node_modules/\` or dump directories.
- Do not change \`app.manifest.json\` identity fields or any file outside this workspace.
`;

export interface PreparedWorkspace {
  workspace: string;
  patchPath: string;
  designReferencePath: string;
}


/**
 * `npm install` records some `.bin` links against the template path. After the
 * template's node_modules is copied into the job workspace, repoint those links
 * at the workspace copy so the trusted build/test sandbox and the agent both
 * execute workspace-owned binaries.
 */
async function repointWorkspaceSymlinks(
  binDir: string,
  modulesDir: string,
  templateModules: string
): Promise<void> {
  let entries: string[] = [];
  try { entries = await readdir(binDir); } catch { return; }
  const templatePrefix = `${templateModules}${path.sep}`;
  for (const name of entries) {
    const link = path.join(binDir, name);
    const info = await lstat(link).catch(() => null);
    if (!info?.isSymbolicLink()) continue;
    const target = await readlink(link).catch(() => null);
    if (!target) continue;
    const absolute = path.isAbsolute(target) ? target : path.resolve(binDir, target);
    if (!absolute.startsWith(templatePrefix)) continue;
    const relative = path.relative(templateModules, absolute);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) continue;
    await unlink(link);
    await symlink(path.relative(binDir, path.join(modulesDir, relative)), link);
  }
}

export async function prepareWorkspace(
  spec: RunnerJobSpec,
  artifactDir: string
): Promise<PreparedWorkspace> {
  const workspace = spec.workspacePath;
  await rm(workspace, { recursive: true, force: true });
  await mkdir(workspace, { recursive: true });

  const templateStat = await stat(spec.templateRoot).catch(() => null);
  if (!templateStat?.isDirectory()) {
    throw new Error(`Template root is missing: ${spec.templateRoot}`);
  }

  await copyTree(spec.templateRoot, workspace, {
    exclude: new Set(['node_modules', 'vendor', 'dist', '.git', '.turbo']),
  });

  if (spec.baseSourcePath) {
    const baseStat = await stat(spec.baseSourcePath).catch(() => null);
    if (!baseStat?.isDirectory()) throw new Error('Base source snapshot is missing');
    await copyTree(spec.baseSourcePath, workspace, {
      exclude: new Set(['node_modules', 'vendor', 'dist', '.git', '.turbo']),
    });
  }

  const templateVendor = path.join(spec.templateRoot, 'vendor');
  const vendorStat = await stat(templateVendor).catch(() => null);
  if (vendorStat?.isDirectory()) {
    await cp(templateVendor, path.join(workspace, 'vendor'), { recursive: true, force: true });
  }

  const templateModules = path.join(spec.templateRoot, 'node_modules');
  const modulesStat = await stat(templateModules).catch(() => null);
  if (!modulesStat?.isDirectory()) {
    throw new Error('Template dependency cache is missing; run the trusted template preparation');
  }
  try {
    await execFileAsync('cp', ['-al', templateModules, path.join(workspace, 'node_modules')], {
      maxBuffer: 1024 * 1024,
    });
  } catch {
    await cp(templateModules, path.join(workspace, 'node_modules'), {
      recursive: true,
      force: true,
    });
  }
  await repointWorkspaceSymlinks(
    path.join(workspace, 'node_modules/.bin'),
    path.join(workspace, 'node_modules'),
    templateModules
  );
  // The trusted build can only read the job's own copy of vendored packages.
  await repointWorkspaceSymlinks(
    path.join(workspace, 'node_modules/@swhi'),
    path.join(workspace, 'vendor'),
    templateVendor
  );
  // Unit tests are owned by the trusted Runner (direct Node invocation).
  // Removing the agent-facing .bin entry prevents an unsandboxed worker pool
  // from hanging the Build turn while the host runs the same tests with /proc.
  await rm(path.join(workspace, 'node_modules/.bin/vitest'), { force: true }).catch(() => {});

  await mkdir(path.join(workspace, '.factory'), { recursive: true });
  await writeFile(path.join(workspace, 'AGENTS.md'), WORKSPACE_AGENTS, 'utf8');

  // Read-only platform references: the generated app agent must be able to read
  // the same design language and acceptance matrix as a human engineer, but it
  // never receives the repository, real environment files or hidden tests.
  const references = process.env.FACTORY_REFERENCES_ROOT?.trim() ||
    '/opt/app-factory/references';
  const designReference = path.join(references, 'DESIGN.md');
  if (await exists(designReference)) {
    await cp(designReference, path.join(workspace, 'DESIGN.md'));
    await cp(designReference, path.join(workspace, '.factory', 'DESIGN.md'));
  }
  const productReference = path.join(references, 'PRODUCT.md');
  if (await exists(productReference)) {
    await cp(productReference, path.join(workspace, 'PRODUCT.md'));
  }
  const acceptanceReference = path.join(references, 'docs/app-factory/acceptance.md');
  if (await exists(acceptanceReference)) {
    await mkdir(path.join(workspace, 'docs/app-factory'), { recursive: true });
    await cp(acceptanceReference, path.join(workspace, 'docs/app-factory/acceptance.md'));
  }
  const componentReference = path.join(references, 'docs/design/component-api.md');
  if (await exists(componentReference)) {
    await mkdir(path.join(workspace, 'docs/design'), { recursive: true });
    await cp(componentReference, path.join(workspace, 'docs/design/component-api.md'));
  }
  const effectiveRequirement = resolveEffectiveRequirementText(spec);
  let baseCriteriaSummary = '';
  if (spec.baseAcceptanceCriteriaPath && (await exists(spec.baseAcceptanceCriteriaPath))) {
    await cp(
      spec.baseAcceptanceCriteriaPath,
      path.join(workspace, '.factory/base-acceptance-criteria.json')
    ).catch(() => {});
    const baseCriteria = await readJson<{ criteria?: Array<{ id?: string; statement?: string }> }>(
      spec.baseAcceptanceCriteriaPath
    );
    if (Array.isArray(baseCriteria?.criteria) && baseCriteria.criteria.length > 0) {
      baseCriteriaSummary =
        '\n\n## 基线回归验收清单（来自上一已验收版本，未明确废弃的功能必须继续通过）\n\n' +
        baseCriteria.criteria
          .slice(0, 40)
          .map((item) => `- ${item.id ?? 'AC'}: ${item.statement ?? ''}`)
          .join('\n');
    }
  }

  const productSpecMarkdown = `${effectiveRequirement}${baseCriteriaSummary}\n`;
  await writeFile(path.join(workspace, '.factory/product-spec.md'), productSpecMarkdown, 'utf8');

  await writeFile(
    path.join(workspace, '.factory/job-context.json'),
    `${JSON.stringify(
      {
        jobId: spec.jobId,
        stage: 'design',
        attempt: spec.attempt,
        mode: spec.mode,
        appId: spec.appId,
        version: spec.version,
        officialOrigin: spec.officialOrigin,
        previewOrigin: spec.previewOrigin,
        requirementSha256: spec.requirementSha256,
        requiresPersistence: /重新加载|刷新|关闭窗口|持久|保留/.test(effectiveRequirement),
        hasBaseAcceptanceCriteria: Boolean(baseCriteriaSummary),
        templateSha256: spec.templateSha256,
        inputs: {
          requirementSha256: spec.requirementSha256,
          templateSha256: spec.templateSha256,
          sourceSha256: null,
          manifestSha256: null,
          artifactSha256: null,
        },
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  await seedDesignSkeletons(workspace, spec);
  await writeEngineeringPack(workspace, spec);

  const designReferencePath = path.join(artifactDir, 'references');
  await mkdir(designReferencePath, { recursive: true });
  await writeFile(
    path.join(designReferencePath, 'requirements.md'),
    productSpecMarkdown,
    'utf8'
  );
  if (spec.baseAcceptanceCriteriaPath && (await exists(spec.baseAcceptanceCriteriaPath))) {
    await cp(
      spec.baseAcceptanceCriteriaPath,
      path.join(designReferencePath, 'base-acceptance-criteria.json')
    ).catch(() => {});
  }

  const patchPath = path.join(artifactDir, 'factory.patch.yml');
  await writeFile(
    patchPath,
    [
      '- id: skill-filesystem',
      '  config:',
      '    customSkillDirs:',
      `      - ${JSON.stringify(spec.skillsRoot)}`,
      '    watch: false',
      '- id: tool-web',
      '  disabled: true',
      '- id: tool-plugin-manager',
      '  disabled: true',
      '- id: tool-cordis',
      '  disabled: true',
      '- id: schedule',
      '  disabled: true',
      '- id: tool-schedule',
      '  disabled: true',
      '- id: tool-ask-user',
      '  disabled: true',
      '',
    ].join('\n'),
    'utf8'
  );

  return { workspace, patchPath, designReferencePath };
}

export async function snapshotSource(workspace: string, targetDir: string): Promise<void> {
  await rm(targetDir, { recursive: true, force: true });
  await copyTree(workspace, targetDir, {
    snapshot: true,
    exclude: new Set([...EXCLUDED_FROM_SOURCE, '.factory', '.git']),
  });
}

export async function writeJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

export async function exists(filePath: string): Promise<boolean> {
  return Boolean(await stat(filePath).catch(() => null));
}
