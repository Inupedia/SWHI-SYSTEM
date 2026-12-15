import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { validateDesign, prepareFormalManifest } from '../dist/validate.js';
import { writeAcceptanceExample } from '../dist/engineering-pack.js';
import { AcceptanceCriteriaSchema } from '../dist/types.js';

const jobId = '11111111-1111-4111-8111-111111111111';
const requirementSha256 = 'a'.repeat(64);

function acceptanceCriteria(steps) {
  return {
    schemaVersion: 2,
    jobId,
    requirementSha256,
    criteria: [{
      id: 'APP-01',
      statement: 'A user can save the requested item.',
      requirementRefs: ['REQ-01'],
      severity: 'major',
      verification: { kind: 'browser', steps },
    }],
  };
}

async function makeWorkspace(options = {}) {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'swhi-ui-gate-'));
  const appSource = options.appSource ?? [
    "import { Button, Card, CardHeader, CardTitle, Input } from '@swhi/system-ui';",
    "export function App() {",
    "  useWorkspaceSession({ appTitle: 'Items' });",
    "  return (",
    "    <main className=\"min-h-screen bg-background text-foreground text-body\">",
    "      <h1 className=\"text-page-title\">Items</h1>",
    "      <Card><CardHeader><CardTitle>Add item</CardTitle></CardHeader>",
    "        <Input aria-label=\"Item name\" data-testid=\"item-name\" />",
    "        <Button data-testid=\"save\">Save</Button>",
    "      </Card>",
    "      <p data-testid=\"total\" className=\"text-metric\">0</p>",
    "    </main>",
    "  );",
    "}",
  ].join('\n');
  const steps = options.steps ?? [
    { action: 'fill', target: { by: 'testId', value: 'item-name' }, value: 'Milk' },
    { action: 'click', target: { by: 'role', role: 'button', name: 'Save' } },
    { action: 'expectText', target: { by: 'testId', value: 'total' }, value: '1', match: 'exact' },
  ];
  await mkdir(path.join(workspace, '.factory'), { recursive: true });
  await mkdir(path.join(workspace, 'src'), { recursive: true });
  await mkdir(path.join(workspace, 'vendor/@swhi/system-ui/src'), { recursive: true });
  await writeFile(
    path.join(workspace, '.factory/plan.md'),
    `# Plan\nREQ-01 covers the requested save behavior and maps to APP-01 acceptance. ${'The scenario is independently observable and has a bounded verification outcome. '.repeat(8)}${options.extraPlan ?? ''}`,
    'utf8'
  );
  await writeFile(
    path.join(workspace, '.factory/acceptance-criteria.json'),
    JSON.stringify(acceptanceCriteria(steps)),
    'utf8'
  );
  await writeFile(
    path.join(workspace, '.factory/design-decisions.md'),
    `# Design\n${'Readable focus order, responsive layout, accessible naming, and recovery are specified for this app. '.repeat(4)}`,
    'utf8'
  );
  await writeFile(path.join(workspace, 'src/App.tsx'), appSource, 'utf8');
  await writeFile(
    path.join(workspace, 'src/index.css'),
    '@import "@swhi/system-ui/theme.css";\n',
    'utf8'
  );
  await writeFile(
    path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts'),
    [
      "export { Button, IconButton } from './ui/button';",
      "export { Input } from './ui/input';",
      "export { SearchInput } from './ui/search-input';",
      "export { SearchField, GlassSearchField } from './components/SearchField';",
      "export { AppPage, PageHeader, PageToolbar, ContentSurface } from './patterns/page';",
      "export { Card, CardHeader, CardTitle } from './ui/card';",
      "export { Empty as EmptyState } from './ui/empty';",
    ].join('\n') + '\n',
    'utf8'
  );
  return workspace;
}

test('shared UI gate requires a substantive platform policy and real public component use', async () => {
  const referencesRoot = path.resolve('../../..');
  const workspace = await makeWorkspace();
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256 }, referencesRoot);
    const uiGate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(uiGate?.status, 'pass', uiGate?.detail);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI gate rejects a keyword-only design document', async () => {
  const workspace = await makeWorkspace();
  const referencesRoot = await mkdtemp(path.join(os.tmpdir(), 'swhi-design-policy-'));
  try {
    const sourceDesign = await readFile(path.resolve('../../../DESIGN.md'), 'utf8');
    const weakDesign = `${sourceDesign.slice(0, sourceDesign.indexOf('\n#'))}\n# Minimal\nUI text contains @swhi/system-ui and semantic tokens.\n`;
    await writeFile(path.join(referencesRoot, 'DESIGN.md'), weakDesign, 'utf8');
    const result = await validateDesign(workspace, { jobId, requirementSha256 }, referencesRoot);
    const uiGate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(uiGate?.status, 'fail');
    assert.match(uiGate?.detail ?? '', /实质规则章节/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
    await rm(referencesRoot, { recursive: true, force: true });
  }
});

test('shared UI accepts a read-only screen with one public component', async () => {
  const workspace = await makeWorkspace({
    appSource: [
      "import { EmptyState } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Read-only report' });",
      '  return <main className="bg-background text-foreground text-body">',
      '    <h1 className="text-page-title">Read-only report</h1>',
      '    <EmptyState>No entries</EmptyState></main>;',
      "}",
    ].join('\n'),
    steps: [{ action: 'expectText', target: { by: 'role', role: 'heading', name: 'Read-only report' }, value: 'Read-only report' }],
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256 }, path.resolve('../../..'));
    const gate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'pass', gate?.detail);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI gate rejects hand-written native controls', async () => {
  const referencesRoot = path.resolve('../../..');
  const workspace = await makeWorkspace({
    appSource: [
      "import { Button, Card, CardHeader, CardTitle } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      "  return <main className=\"bg-background text-foreground text-body\">",
      "    <Card><CardHeader><CardTitle>Add</CardTitle></CardHeader>",
      "      <input aria-label=\"Item name\" />",
      "      <Button>Save</Button>",
      "    </Card>",
      "  </main>;",
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256 }, referencesRoot);
    const uiGate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(uiGate?.status, 'fail');
    assert.match(uiGate?.detail ?? '', /手写了原生 <input>/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI accepts repeated legitimate aliases without a component quota', async () => {
  const referencesRoot = path.resolve('../../..');
  const workspace = await makeWorkspace({
    appSource: [
      "import { Button, Button as Save, Button as Cancel } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      '  return <main className="bg-background text-foreground text-body"><Button>Go</Button><Save>Save</Save><Cancel>Cancel</Cancel></main>;',
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, referencesRoot);
    const gate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'pass', gate?.detail);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('a legitimate aliased primary control counts as its public export', async () => {
  const referencesRoot = path.resolve('../../..');
  const workspace = await makeWorkspace({
    appSource: [
      "import { Button as Save, Card, CardTitle } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      '  return <main className="bg-background text-foreground text-body"><Card><CardTitle>Items</CardTitle><Save>Save</Save></Card></main>;',
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, referencesRoot);
    const gate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'pass', gate?.detail);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI rejects a direct system-ui subpath import', async () => {
  const workspace = await makeWorkspace();
  try {
    const file = path.join(workspace, 'src/App.tsx');
    await writeFile(file, "import { Dialog } from '@swhi/system-ui/ui/dialog';\n" + await readFile(file, 'utf8'));
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /公共 barrel/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('acceptance rejects a plan requirement with no mapped criterion', async () => {
  const workspace = await makeWorkspace({ extraPlan: '\nREQ-02: Remove an item.' });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create and remove items' }, path.resolve('../../..'));
    const gate = result.gates.find((gate) => gate.id === 'AC-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /REQ-02/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('persistence requires an assertion after the last reload', async () => {
  for (const afterReload of [false, true]) {
    const assertion = { action: 'expectText', target: { by: 'testId', value: 'total' }, value: '1' };
    const reload = { action: 'reload' };
    const workspace = await makeWorkspace({ steps: afterReload ? [reload, assertion] : [assertion, reload] });
    try {
      const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: '刷新后保留数据' }, path.resolve('../../..'));
      const gate = result.gates.find((gate) => gate.id === 'AC-02');
      assert.equal(gate?.status, afterReload ? 'pass' : 'fail', gate?.detail);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
});

test('generated acceptance example satisfies the real runner schema', async () => {
  const workspace = await makeWorkspace();
  try {
    await writeAcceptanceExample(workspace, { jobId, requirementSha256 });
    const example = JSON.parse(await readFile(path.join(workspace, '.factory/acceptance-example.json'), 'utf8'));
    const parsed = AcceptanceCriteriaSchema.safeParse(example);
    assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('workspace verifier enforces persistence and plan coverage using host job context', async () => {
  const assertion = { action: 'expectText', target: { by: 'testId', value: 'total' }, value: '1' };
  const reload = { action: 'reload' };
  const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
  for (const scenario of [
    { steps: [assertion, reload], expected: 'persistence requires an assertion after reload' },
    { steps: [reload, assertion], extraPlan: '\nREQ-02: Remove an item.', expected: 'plan requirement REQ-02 has no acceptance criterion' },
    { steps: [reload, assertion], expected: null },
  ]) {
    const workspace = await makeWorkspace(scenario);
    try {
      await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({
        jobId, requirementSha256, requiresPersistence: true,
      }));
      const result = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
      assert.equal(result.status, scenario.expected ? 1 : 0, result.stdout + result.stderr);
      if (scenario.expected) assert.ok(result.stdout.includes(scenario.expected), result.stdout);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
});


test('shared UI rejects hardcoded colors and token overrides in secondary CSS files', async () => {
  for (const [content, expected] of [
    ['.custom { color: #ff0000; }', /硬编码颜色/],
    [':root { --primary: var(--foreground); }', /重定义了平台全局主题 token/],
  ]) {
    const workspace = await makeWorkspace();
    try {
      await writeFile(path.join(workspace, 'src/extra.css'), content, 'utf8');
      const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
      const gate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
      assert.equal(gate?.status, 'fail');
      assert.match(gate?.detail ?? '', expected);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
});

test('workspace verifier accepts a read-only app using one shared component', async () => {
  const workspace = await makeWorkspace({ appSource: [
    "import { EmptyState } from '@swhi/system-ui';",
    "export function App() {",
    "  useWorkspaceSession({ appTitle: 'Read-only report' });",
    '  return <main className="bg-background text-foreground text-body"><EmptyState>No entries</EmptyState></main>;',
    "}",
  ].join('\n') });
  try {
    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const result = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI gate and workspace verifier reject raw Tailwind palette colour classes', async () => {
  const workspace = await makeWorkspace({
    appSource: [
      "import { Button } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      '  return <main className="bg-background text-foreground text-body"><Button className="bg-blue-500 text-white">Save</Button></main>;',
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /Tailwind 原始色板类/);

    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(verified.status, 1, verified.stdout + verified.stderr);
    assert.ok(verified.stdout.includes('raw Tailwind palette colour class'), verified.stdout);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI gate and workspace verifier require SystemUIProvider when src/main.tsx exists', async () => {
  const workspace = await makeWorkspace();
  try {
    await writeFile(
      path.join(workspace, 'src/main.tsx'),
      "import ReactDOM from 'react-dom/client';\nimport { App } from './App';\nReactDOM.createRoot(document.getElementById('root')!).render(<App />);\n",
      'utf8'
    );
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /SystemUIProvider/);

    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(verified.status, 1, verified.stdout + verified.stderr);
    assert.ok(verified.stdout.includes('SystemUIProvider'), verified.stdout);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI allows Canvas 2D color palettes in pure .ts modules while rejecting JSX UI hardcoded colors', async () => {
  const workspace = await makeWorkspace();
  try {
    await mkdir(path.join(workspace, 'src/game'), { recursive: true });
    await writeFile(
      path.join(workspace, 'src/game/renderer.ts'),
      "export const PALETTE = { sky: '#5c94fc', shadow: 'rgba(0, 0, 0, 0.35)' };\n",
      'utf8'
    );
    const allowed = await validateDesign(workspace, { jobId, requirementSha256, requirement: '20关卡马里奥游戏' }, path.resolve('../../..'));
    const allowedGate = allowed.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(allowedGate?.status, 'pass', allowedGate?.detail);

    await writeFile(
      path.join(workspace, 'src/App.tsx'),
      [
        "import { Button } from '@swhi/system-ui';",
        "export function App() {",
        "  useWorkspaceSession({ appTitle: 'Game' });",
        '  return <main className="bg-background text-foreground text-body" style={{ backgroundColor: "#5c94fc" }}><Button>Start</Button></main>;',
        "}",
      ].join('\n'),
      'utf8'
    );
    const rejected = await validateDesign(workspace, { jobId, requirementSha256, requirement: '20关卡马里奥游戏' }, path.resolve('../../..'));
    const rejectedGate = rejected.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(rejectedGate?.status, 'fail');
    assert.match(rejectedGate?.detail ?? '', /硬编码颜色/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('prepareFormalManifest normalizes unsupported categories like games into utilities', async () => {
  const workspace = await makeWorkspace();
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), 'swhi-manifest-art-'));
  try {
    await writeFile(
      path.join(workspace, 'app.manifest.json'),
      JSON.stringify({ name: '20关马里奥', category: 'games', description: '经典闯关游戏' }),
      'utf8'
    );
    const result = await prepareFormalManifest(
      workspace,
      {
        appId: 'factory.generated.mario00001',
        version: '0.1.0',
        officialOrigin: 'http://127.0.0.1:3110',
      },
      artifactDir
    );
    assert.equal(result.manifest.category, 'utilities');
    assert.equal(result.manifest.name, '20关马里奥');
  } finally {
    await rm(workspace, { recursive: true, force: true });
    await rm(artifactDir, { recursive: true, force: true });
  }
});

test('shared UI gate and workspace verifier accept unified AppPage + PageHeader + PageToolbar + SearchInput skeleton', async () => {
  const workspace = await makeWorkspace({
    appSource: [
      "import { AppPage, Button, ContentSurface, PageHeader, PageToolbar, SearchInput } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      "  return (",
      "    <AppPage>",
      "      <PageHeader title=\"Items\" actions={<Button data-testid=\"save\">Save</Button>} />",
      "      <PageToolbar variant=\"standalone\" search={<SearchInput value=\"\" onChange={() => undefined} placeholder=\"搜索\" />} />",
      "      <ContentSurface><p data-testid=\"total\" className=\"text-body\">0</p></ContentSurface>",
      "    </AppPage>",
      "  );",
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'pass', gate?.detail);

    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(verified.status, 0, verified.stdout + verified.stderr);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI gate and workspace verifier reject deprecated SearchField and desktop-only GlassSearchField', async () => {
  for (const banned of ['SearchField', 'GlassSearchField']) {
    const workspace = await makeWorkspace({
      appSource: [
        `import { AppPage, PageHeader, PageToolbar, ${banned} } from '@swhi/system-ui';`,
        "export function App() {",
        "  useWorkspaceSession({ appTitle: 'Items' });",
        `  return <AppPage><PageHeader title="Items" /><PageToolbar search={<${banned} value="" onChange={() => undefined} />} /></AppPage>;`,
        "}",
      ].join('\n'),
    });
    try {
      const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
      const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
      assert.equal(gate?.status, 'fail', `${banned} must fail runner validator`);
      assert.match(gate?.detail ?? '', /SearchInput/);

      await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
      const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
      const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
      assert.equal(verified.status, 1, `${banned} must fail verify.mjs`);
      assert.ok(verified.stdout.includes('SearchInput'), verified.stdout);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
});

test('shared UI gate and workspace verifier reject manual h-6..12 height overrides on system-ui controls', async () => {
  const workspace = await makeWorkspace({
    appSource: [
      "import { AppPage, Button, PageHeader, PageToolbar, SearchInput } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      "  return (",
      "    <AppPage>",
      "      <PageHeader title=\"Items\" actions={<Button className=\"h-8\">Save</Button>} />",
      "      <PageToolbar search={<SearchInput value=\"\" onChange={() => undefined} className=\"h-10\" />} />",
      "    </AppPage>",
      "  );",
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /ControlSizeContext/);

    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(verified.status, 1, verified.stdout + verified.stderr);
    assert.ok(verified.stdout.includes('ControlSizeContext'), verified.stdout);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('shared UI gate and workspace verifier reject page-level canvas bg-* overrides and body background CSS', async () => {
  const workspace = await makeWorkspace({
    appSource: [
      "import { AppPage, PageHeader } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      '  return <AppPage className="bg-card"><PageHeader title="Items" /></AppPage>;',
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /画布 bg-\*/);

    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(verified.status, 1, verified.stdout + verified.stderr);
    assert.ok(verified.stdout.includes('canvas bg-* override'), verified.stdout);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }

  const cssWorkspace = await makeWorkspace();
  try {
    await writeFile(
      path.join(cssWorkspace, 'src/index.css'),
      '@import "@swhi/system-ui/theme.css";\nbody { background: var(--card); }\n',
      'utf8'
    );
    const result = await validateDesign(cssWorkspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /body 页面画布背景/);

    await writeFile(path.join(cssWorkspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: cssWorkspace, encoding: 'utf8' });
    assert.equal(verified.status, 1, verified.stdout + verified.stderr);
    assert.ok(verified.stdout.includes('overrides body background'), verified.stdout);
  } finally {
    await rm(cssWorkspace, { recursive: true, force: true });
  }
});

test('shared UI gate and workspace verifier reject raw <details> and hand-rolled fixed inset-0 overlays', async () => {
  const workspace = await makeWorkspace({
    appSource: [
      "import { AppPage, PageHeader } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Items' });",
      "  return (",
      "    <AppPage>",
      "      <PageHeader title=\"Items\" />",
      "      <details><summary>More</summary><p className=\"text-body\">Details</p></details>",
      "      <div className=\"fixed inset-0 z-50\">Custom Overlay</div>",
      "    </AppPage>",
      "  );",
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256, requirement: 'Create items' }, path.resolve('../../..'));
    const gate = result.gates.find((g) => g.id === 'SYS-UI-01');
    assert.equal(gate?.status, 'fail');
    assert.match(gate?.detail ?? '', /AnimatedDisclosure/);
    assert.match(gate?.detail ?? '', /fixed inset-0/);

    await writeFile(path.join(workspace, '.factory/job-context.json'), JSON.stringify({ jobId, requirementSha256 }));
    const verifier = path.resolve('../engineering/templates/app-template/.factory/verify.mjs');
    const verified = spawnSync(process.execPath, [verifier, '--design'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(verified.status, 1, verified.stdout + verified.stderr);
    assert.ok(verified.stdout.includes('AnimatedDisclosure'), verified.stdout);
    assert.ok(verified.stdout.includes('fixed inset-0'), verified.stdout);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
