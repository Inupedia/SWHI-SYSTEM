import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { validateDesign } from '../dist/validate.js';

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
    `# Plan\nREQ-01 covers the requested save behavior and maps to APP-01 acceptance. ${'The scenario is independently observable and has a bounded verification outcome. '.repeat(8)}`,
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
    "export { Button } from './ui/button';\nexport { Input } from './ui/input';\nexport { Card, CardHeader, CardTitle } from './ui/card';\nexport { Empty as EmptyState } from './ui/empty';\n",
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

test('shared UI gate rejects a single-component EmptyState-only app (F-01)', async () => {
  const referencesRoot = path.resolve('../../..');
  const workspace = await makeWorkspace({
    appSource: [
      "import { EmptyDescription, EmptyHeader, EmptyState, EmptyTitle } from '@swhi/system-ui';",
      "export function App() {",
      "  useWorkspaceSession({ appTitle: 'Empty' });",
      "  return <main className=\"bg-background text-foreground text-body\"><EmptyState>",
      "    <EmptyHeader><EmptyTitle>Nothing</EmptyTitle><EmptyDescription>No data</EmptyDescription></EmptyHeader>",
      "  </EmptyState></main>;",
      "}",
    ].join('\n'),
  });
  try {
    const result = await validateDesign(workspace, { jobId, requirementSha256 }, referencesRoot);
    const uiGate = result.gates.find((gate) => gate.id === 'SYS-UI-01');
    assert.equal(uiGate?.status, 'fail');
    assert.match(uiGate?.detail ?? '', /至少需要 3 个不同组件/);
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
