import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { validateDesign } from '../dist/validate.js';

const jobId = '11111111-1111-4111-8111-111111111111';
const requirementSha256 = 'a'.repeat(64);
const acceptanceCriteria = {
  schemaVersion: 2,
  jobId,
  requirementSha256,
  criteria: [{
    id: 'APP-01',
    statement: 'A user can save the requested item.',
    requirementRefs: ['REQ-01'],
    severity: 'major',
    verification: {
      kind: 'browser',
      steps: [{ action: 'expectVisible', target: { by: 'role', role: 'button', name: 'Save' } }],
    },
  }],
};

async function makeWorkspace() {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'swhi-ui-gate-'));
  await mkdir(path.join(workspace, '.factory'), { recursive: true });
  await mkdir(path.join(workspace, 'src'), { recursive: true });
  await mkdir(path.join(workspace, 'vendor/@swhi/system-ui/src'), { recursive: true });
  await writeFile(path.join(workspace, '.factory/plan.md'),
    `# Plan\nREQ-01 covers the requested save behavior and maps to APP-01 acceptance. ${'The scenario is independently observable and has a bounded verification outcome. '.repeat(8)}`, 'utf8');
  await writeFile(path.join(workspace, '.factory/acceptance-criteria.json'), JSON.stringify(acceptanceCriteria), 'utf8');
  await writeFile(path.join(workspace, '.factory/design-decisions.md'), `# Design\n${'Readable focus order, responsive layout, accessible naming, and recovery are specified for this app. '.repeat(4)}`, 'utf8');
  await writeFile(path.join(workspace, 'src/App.tsx'), `import { Button } from '@swhi/system-ui';\nexport function App() { return <main className="min-h-screen bg-background text-foreground text-body"><h1 className="text-page-title">Items</h1><Button>Save</Button></main>; }\n`, 'utf8');
  await writeFile(path.join(workspace, 'src/index.css'), '@import "@swhi/system-ui/theme.css";\n', 'utf8');
  await writeFile(path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts'), "export { Button } from './ui/button';\n", 'utf8');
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
