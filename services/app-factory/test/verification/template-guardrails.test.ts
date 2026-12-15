import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const verifierPath = path.resolve(
  import.meta.dirname,
  '../../engineering/templates/app-template/.factory/verify.mjs'
);
const jobId = '11111111-1111-4111-8111-111111111111';
const requirementSha256 = 'a'.repeat(64);

async function createTemplateWorkspace(options: { appSource: string; cssSource?: string }) {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'swhi-tpl-guard-'));
  await mkdir(path.join(workspace, '.factory'), { recursive: true });
  await mkdir(path.join(workspace, 'src'), { recursive: true });
  await mkdir(path.join(workspace, 'vendor/@swhi/system-ui/src'), { recursive: true });

  await writeFile(
    path.join(workspace, '.factory/job-context.json'),
    JSON.stringify({ jobId, requirementSha256 }),
    'utf8'
  );
  await writeFile(
    path.join(workspace, '.factory/plan.md'),
    `# Plan\nREQ-01 covers the requested save behavior and maps to APP-01 acceptance. ${'The scenario is independently observable and has a bounded verification outcome. '.repeat(8)}`,
    'utf8'
  );
  await writeFile(
    path.join(workspace, '.factory/design-decisions.md'),
    `# Design\n${'Readable focus order, responsive layout, accessible naming, and recovery are specified for this app. '.repeat(4)}`,
    'utf8'
  );
  await writeFile(
    path.join(workspace, '.factory/acceptance-criteria.json'),
    JSON.stringify({
      schemaVersion: 2,
      jobId,
      requirementSha256,
      criteria: [
        {
          id: 'APP-01',
          statement: 'Page heading renders clearly.',
          requirementRefs: ['REQ-01'],
          severity: 'major',
          verification: {
            kind: 'browser',
            steps: [{ action: 'expectVisible', target: { by: 'role', role: 'heading', name: 'Items' } }],
          },
        },
      ],
    }),
    'utf8'
  );
  await writeFile(
    path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts'),
    [
      "export { SystemUIProvider } from './provider';",
      "export { Button, IconButton } from './ui/button';",
      "export { Input } from './ui/input';",
      "export { SearchInput } from './ui/search-input';",
      "export { SearchField, GlassSearchField } from './components/SearchField';",
      "export { AppPage, PageHeader, PageToolbar, ContentSurface } from './patterns/page';",
      "export { SelectControl } from './patterns/patterns';",
    ].join('\n') + '\n',
    'utf8'
  );
  await writeFile(
    path.join(workspace, 'src/main.tsx'),
    "import { SystemUIProvider } from '@swhi/system-ui';\nexport const root = <SystemUIProvider><div /></SystemUIProvider>;\n",
    'utf8'
  );
  await writeFile(path.join(workspace, 'src/App.tsx'), options.appSource, 'utf8');
  await writeFile(
    path.join(workspace, 'src/index.css'),
    options.cssSource ?? '@import "@swhi/system-ui/theme.css";\n',
    'utf8'
  );
  return workspace;
}

function runVerifier(workspace: string) {
  return spawnSync(process.execPath, [verifierPath, '--design'], {
    cwd: workspace,
    encoding: 'utf8',
  });
}

describe('App Factory template SDK guardrails', () => {
  it('passes for a unified AppPage + PageHeader + PageToolbar + SearchInput app', async () => {
    const workspace = await createTemplateWorkspace({
      appSource: [
        "import { AppPage, Button, ContentSurface, PageHeader, PageToolbar, SearchInput } from '@swhi/system-ui';",
        'export function App() {',
        "  useWorkspaceSession({ appTitle: 'Items' });",
        '  return (',
        '    <AppPage>',
        '      <PageHeader title="Items" actions={<Button>新建</Button>} />',
        '      <PageToolbar variant="standalone" search={<SearchInput value="" onChange={() => undefined} />} />',
        '      <ContentSurface><p className="text-body">Ready</p></ContentSurface>',
        '    </AppPage>',
        '  );',
        '}',
      ].join('\n'),
    });
    try {
      const res = runVerifier(workspace);
      expect(res.status, res.stdout + res.stderr).toBe(0);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it('rejects deprecated SearchField and desktop-only GlassSearchField', async () => {
    for (const symbol of ['SearchField', 'GlassSearchField']) {
      const workspace = await createTemplateWorkspace({
        appSource: [
          `import { AppPage, PageHeader, PageToolbar, ${symbol} } from '@swhi/system-ui';`,
          'export function App() {',
          "  useWorkspaceSession({ appTitle: 'Items' });",
          `  return <AppPage><PageHeader title="Items" /><PageToolbar search={<${symbol} value="" onChange={() => undefined} />} /></AppPage>;`,
          '}',
        ].join('\n'),
      });
      try {
        const res = runVerifier(workspace);
        expect(res.status).toBe(1);
        expect(res.stdout).toContain('SearchInput');
      } finally {
        await rm(workspace, { recursive: true, force: true });
      }
    }
  });

  it('rejects manual h-6..12 height overrides on system-ui controls', async () => {
    const workspace = await createTemplateWorkspace({
      appSource: [
        "import { AppPage, Button, PageHeader, PageToolbar, SearchInput } from '@swhi/system-ui';",
        'export function App() {',
        "  useWorkspaceSession({ appTitle: 'Items' });",
        '  return (',
        '    <AppPage>',
        '      <PageHeader title="Items" actions={<Button className="h-9">新建</Button>} />',
        '      <PageToolbar search={<SearchInput value="" onChange={() => undefined} className="h-8" />} />',
        '    </AppPage>',
        '  );',
        '}',
      ].join('\n'),
    });
    try {
      const res = runVerifier(workspace);
      expect(res.status).toBe(1);
      expect(res.stdout).toContain('ControlSizeContext');
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it('rejects raw <select>/<input> and page-level canvas bg-* overrides', async () => {
    const rawWorkspace = await createTemplateWorkspace({
      appSource: [
        "import { AppPage, PageHeader } from '@swhi/system-ui';",
        'export function App() {',
        "  useWorkspaceSession({ appTitle: 'Items' });",
        '  return <AppPage className="bg-card"><PageHeader title="Items" /><select><option>A</option></select></AppPage>;',
        '}',
      ].join('\n'),
    });
    try {
      const res = runVerifier(rawWorkspace);
      expect(res.status).toBe(1);
      expect(res.stdout).toContain('native <select>');
      expect(res.stdout).toContain('canvas bg-* override');
    } finally {
      await rm(rawWorkspace, { recursive: true, force: true });
    }
  });

  it('rejects raw <details> and hand-rolled fixed inset-0 overlays', async () => {
    const workspace = await createTemplateWorkspace({
      appSource: [
        "import { AppPage, PageHeader } from '@swhi/system-ui';",
        'export function App() {',
        "  useWorkspaceSession({ appTitle: 'Items' });",
        '  return (',
        '    <AppPage>',
        '      <PageHeader title="Items" />',
        '      <details><summary>More</summary><p className="text-body">Detail</p></details>',
        '      <div className="fixed inset-0 z-50">Custom Modal</div>',
        '    </AppPage>',
        '  );',
        '}',
      ].join('\n'),
    });
    try {
      const res = runVerifier(workspace);
      expect(res.status).toBe(1);
      expect(res.stdout).toContain('AnimatedDisclosure');
      expect(res.stdout).toContain('fixed inset-0');
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
