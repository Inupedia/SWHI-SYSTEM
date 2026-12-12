import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildVariables,
  designVariables,
  renderPrompt,
  resolveEffectiveRequirementText,
  reviewVariables,
} from '../dist/prompts.js';
import { validateDesign } from '../dist/validate.js';
import { JobRuntime } from '../dist/job.js';

function makeRefineSpec(root, overrides = {}) {
  return {
    schemaVersion: 1,
    jobId: '11111111-1111-4111-8111-111111111111',
    creationId: '22222222-2222-4222-8222-222222222222',
    appId: 'factory.generated.todo',
    version: '0.1.2',
    attempt: 1,
    mode: 'refine',
    owner: { id: 'u1', login: 'alice', displayName: 'Alice' },
    requirement: '创建一个极简任务清单',
    priorRefinements: [{ version: '0.1.1', feedback: '增加高/中/低优先级筛选' }],
    feedback: '增加刷新后数据持久化保存与 CSV 导出按钮',
    baseVersionId: '33333333-3333-4333-8333-333333333333',
    baseSourcePath: null,
    baseAcceptanceCriteriaPath: null,
    workspacePath: path.join(root, 'workspace'),
    dshHome: path.join(root, 'dsh'),
    artifactRoot: path.join(root, 'artifacts'),
    templateRoot: path.join(root, 'template'),
    distributionRoot: path.join(root, 'dist'),
    skillsRoot: path.join(root, 'skills'),
    hiddenTestRoot: path.join(root, 'hidden'),
    officialOrigin: 'http://127.0.0.1:3110',
    previewOrigin: 'http://127.0.0.1:3210',
    budget: {
      maxModelCalls: 80,
      maxTokens: 2_000_000,
      maxSubagents: 2,
      deadlineAt: null,
      softTokens: 1_200_000,
      onBudgetExceeded: 'pause_for_approval',
    },
    requirementSha256: 'a'.repeat(64),
    templateSha256: 'b'.repeat(64),
    ...overrides,
  };
}

test('design, build, review-design, and review-code prompts all receive cumulative refinement lineage and current feedback', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runner-refine-prompts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const spec = makeRefineSpec(root);
  const ctx = {
    spec,
    artifactDir: path.join(root, 'artifacts', 'jobs', spec.jobId),
    phase: 'design',
    reviewDir: path.join(root, 'review-out'),
    reviewInputDir: path.join(root, 'review-in'),
  };

  const designPrompt = await renderPrompt('design.md', designVariables(ctx));
  const buildPrompt = await renderPrompt('build.md', buildVariables({ ...ctx, phase: 'build' }));
  const designReviewPrompt = await renderPrompt('review-design.md', reviewVariables(ctx));
  const codeReviewPrompt = await renderPrompt('review-code.md', reviewVariables({ ...ctx, phase: 'build' }));

  for (const [label, rendered] of [
    ['design.md', designPrompt],
    ['build.md', buildPrompt],
    ['review-design.md', designReviewPrompt],
    ['review-code.md', codeReviewPrompt],
  ]) {
    assert.match(rendered, /创建一个极简任务清单/, `${label} must include original requirement`);
    assert.match(rendered, /增加高\/中\/低优先级筛选/, `${label} must include inherited refinement`);
    assert.match(rendered, /增加刷新后数据持久化保存与 CSV 导出按钮/, `${label} must include current feedback`);
    assert.match(rendered, /base-acceptance-criteria\.json/, `${label} must reference regression baseline`);
  }

  const effective = resolveEffectiveRequirementText(spec);
  assert.match(effective, /\[v0\.1\.1\] 增加高\/中\/低优先级筛选/);
  assert.match(effective, /增加刷新后数据持久化保存与 CSV 导出按钮/);
});

test('validateDesign enforces persistence requested in refinement feedback and flags unapproved regression criteria drop', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runner-refine-val-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const spec = makeRefineSpec(root);
  const ws = spec.workspacePath;
  const refs = path.join(root, 'references');

  await mkdir(path.join(ws, '.factory'), { recursive: true });
  await mkdir(path.join(ws, 'src'), { recursive: true });
  await mkdir(path.join(ws, 'vendor/@swhi/system-ui/src'), { recursive: true });
  await mkdir(refs, { recursive: true });

  await writeFile(
    path.join(refs, 'DESIGN.md'),
    [
      '---',
      'shared_package: "@swhi/system-ui"',
      '---',
      ...['架构', '排印', '控件', '主题系统', '新应用', '验证基线'].map(
        (h) => `## ${h}\n\n- **规则**：\`@swhi/system-ui\` ${'语义 token 与系统规范说明。'.repeat(18)}\n`
      ),
    ].join('\n'),
    'utf8'
  );
  await writeFile(path.join(ws, 'vendor/@swhi/system-ui/src/index.ts'), "export { Button } from './ui/button';\n");
  await writeFile(path.join(ws, 'src/index.css'), '@import "@swhi/system-ui/theme.css";\n');
  await writeFile(
    path.join(ws, 'src/main.tsx'),
    "import { SystemUIProvider } from '@swhi/system-ui'; export const boot = SystemUIProvider;\n"
  );
  await writeFile(
    path.join(ws, 'src/App.tsx'),
    [
      "import { Button } from '@swhi/system-ui';",
      'export function App() {',
      '  useWorkspaceSession();',
      '  return <main className="bg-background text-foreground text-body"><h1 className="text-page-title">任务</h1><Button>导出</Button></main>;',
      '}',
    ].join('\n')
  );
  await writeFile(
    path.join(ws, '.factory/plan.md'),
    `# Plan\nREQ-01 covers task export and acceptance mapping. ${'Detailed design architecture and acceptance traceability. '.repeat(12)}`
  );
  await writeFile(
    path.join(ws, '.factory/design-decisions.md'),
    `# Decisions\n${'Keep standard layout, focus order, accessible names, and semantic theme tokens across all sizes. '.repeat(4)}`
  );
  // Base version had 4 acceptance criteria; new draft drops to 1 and has NO reload assertion despite feedback asking for persistence!
  await writeFile(
    path.join(ws, '.factory/base-acceptance-criteria.json'),
    JSON.stringify({
      schemaVersion: 2,
      jobId: '00000000-0000-4000-8000-000000000000',
      requirementSha256: 'c'.repeat(64),
      criteria: [1, 2, 3, 4].map((n) => ({
        id: `BASE-0${n}`,
        statement: `Existing behavior ${n}`,
        requirementRefs: ['REQ-01'],
        severity: 'blocker',
        verification: { kind: 'browser', steps: [{ action: 'expectVisible', target: { by: 'text', value: 'ok' } }] },
      })),
    })
  );
  await writeFile(
    path.join(ws, '.factory/acceptance-criteria.json'),
    JSON.stringify({
      schemaVersion: 2,
      jobId: spec.jobId,
      requirementSha256: spec.requirementSha256,
      criteria: [
        {
          id: 'NEW-01',
          statement: 'Shows export button',
          requirementRefs: ['REQ-01'],
          severity: 'blocker',
          verification: { kind: 'browser', steps: [{ action: 'expectVisible', target: { by: 'role', role: 'button', name: '导出' } }] },
        },
      ],
    })
  );

  const result = await validateDesign(ws, spec, refs);
  assert.equal(result.passed, false);
  const ac02 = result.gates.find((g) => g.id === 'AC-02');
  const ac01 = result.gates.find((g) => g.id === 'AC-01');
  assert.equal(ac02?.status, 'fail', 'AC-02 must fail when refinement feedback requests persistence without reload assertion');
  assert.equal(ac01?.status, 'fail', 'AC-01 must fail when refinement drops baseline regression criteria without explanation');
});

test('JobRuntime honors per-job budget.softTokens over static Runner config', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runner-soft-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const spec = makeRefineSpec(root);
  const runtime = new JobRuntime({
    spec,
    token: 'tok-test',
    config: {
      artifactRoot: spec.artifactRoot,
      softTokens: 0,
      modelProvider: 'deepseek-official',
      model: 'deepseek-chat',
      visualModel: 'deepseek-chat',
      apiKey: 'test-key',
    },
    callbacks: { postEvents: async () => {}, postCompletion: async () => {} },
  });
  assert.equal(runtime.resourceBudget.softLimit, 1_200_000);
});
