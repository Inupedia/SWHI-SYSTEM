import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AGENTS_MD_MAX_BYTES,
  PROGRESS_MD_MAX_LINES,
  extractMarkdownLinks,
  runDocChecks,
} from './check-docs.mjs';

const tempDirs = [];

function createFixtureRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-check-docs-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, typeof content === 'string' ? 'utf8' : undefined);
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('extractMarkdownLinks', () => {
  it('ignores fenced code blocks, inline code, URLs, mailto, and pure anchors', () => {
    const md = [
      '# Title',
      'See [valid](./real.md#section) and [query](./other.md?v=1 "Title").',
      'External [web](https://example.com) and [mail](mailto:a@b.com) and [top](#title).',
      'Inline code `[ignored](./missing-inline.md)` should not be extracted.',
      '```markdown',
      '[fenced](./missing-fenced.md)',
      '```',
      '![img](./pic.png)',
    ].join('\n');

    const links = extractMarkdownLinks(md);
    expect(links).toEqual([
      { line: 2, rawTarget: './real.md#section', fileTarget: './real.md' },
      { line: 2, rawTarget: './other.md?v=1', fileTarget: './other.md' },
      { line: 8, rawTarget: './pic.png', fileTarget: './pic.png' },
    ]);
  });
});

describe('runDocChecks', () => {
  it('passes on a clean living-docs repository fixture with verified code paths', () => {
    const root = createFixtureRepo({
      'package.json': JSON.stringify(
        {
          scripts: {
            'check:docs': 'node scripts/check-docs.mjs',
            deploy: 'bash scripts/deploy.sh',
          },
        },
        null,
        2
      ),
      'scripts/check-docs.mjs': '// placeholder\n',
      'scripts/deploy.sh': '#!/usr/bin/env bash\n',
      'README.md':
        'See [ops](docs/ops/guide.md), `scripts/deploy.sh`, and `@swhi/system-ui/patterns` barrel.\n',
      'AGENTS.md': '# Rules\nKeep it concise.\n',
      'docs/progress.md': '# Progress\nConcise rolling status.\n',
      'docs/ops/guide.md': '# Guide\nBack to [README](../../README.md).\n',
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.stats.mdCount).toBe(4);
    expect(result.stats.checkedPathCount).toBe(1);
    expect(result.stats.scriptRefCount).toBe(2);
  });

  it('catches dead links, ghost scripts, blacklists, docs/operations/, docs/archive/, transient plans, binary media, stale code paths, and size budgets', () => {
    const lanIp = ['10', '20', '148', '209'].join('.');
    const legacyId = ['filesystem', 'workspace'].join('.');
    const deepImport = ['@swhi/system-ui', 'patterns', 'domain'].join('/');

    const root = createFixtureRepo({
      'package.json': JSON.stringify(
        {
          scripts: {
            ghost: 'node scripts/does-not-exist.mjs',
          },
        },
        null,
        2
      ),
      'README.md': [
        '# Broken',
        'Link: [missing](docs/missing.md#top)',
        'Stale code ref: `apps/system/src/deleted-file.ts`',
        `Host: ${lanIp}`,
        `Import: ${deepImport}`,
        `Legacy: ${legacyId}`,
      ].join('\n'),
      'AGENTS.md': 'x'.repeat(AGENTS_MD_MAX_BYTES + 10),
      'NOTES.md': '# Unauthorized root markdown\n',
      'docs/progress.md': Array.from({ length: PROGRESS_MD_MAX_LINES + 5 }, () => 'line').join('\n'),
      'docs/archive/old.md': '# Archive is forbidden\n',
      'docs/S99-plan.md': '# Transient plan doc is forbidden\n',
      'docs/screenshots/ui.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      'docs/operations/legacy.md': '# Should not exist\n',
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(false);

    const rules = new Set(result.violations.map((v) => v.rule));
    expect(rules.has('dead-link')).toBe(true);
    expect(rules.has('ghost-script')).toBe(true);
    expect(rules.has('blacklist-lan-ip')).toBe(true);
    expect(rules.has('blacklist-deep-patterns')).toBe(true);
    expect(rules.has('blacklist-legacy-app-id')).toBe(true);
    expect(rules.has('ops-dir-boundary')).toBe(true);
    expect(rules.has('archive-dir-forbidden')).toBe(true);
    expect(rules.has('transient-doc-forbidden')).toBe(true);
    expect(rules.has('docs-binary-forbidden')).toBe(true);
    expect(rules.has('doc-size-budget')).toBe(true);
    expect(rules.has('stale-code-path')).toBe(true);
  });

  it('allows exact @swhi/system-ui/patterns barrel and historical paths inside docs/adr/**', () => {
    const root = createFixtureRepo({
      'package.json': JSON.stringify({ scripts: {} }),
      'docs/design.md':
        'Import `DataTable` from `@swhi/system-ui/patterns`. Multi-tick ``foo ` bar`` stays safe.\n',
      'docs/adr/ADR-001-history.md':
        '# ADR-001\n\n- **状态**：已采纳\n- **日期**：2026-12-07\n\nReplaced historical `packages/old/src/legacy.ts`.\n',
      'docs/progress.md': `${Array.from({ length: PROGRESS_MD_MAX_LINES }, (_, i) => (i === 0 ? '# Progress (ADR-001)' : `line ${i + 1}`)).join('\n')}\n`,
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('rejects relative links that escape the repository root even if target exists on host', () => {
    const root = createFixtureRepo({
      'package.json': JSON.stringify({ scripts: {} }),
      'README.md': 'Escaping [host-file](../../../../../../etc/hosts)\n',
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(false);
    expect(result.violations[0]?.rule).toBe('dead-link');
    expect(result.violations[0]?.message).toContain('escapes repository root');
  });

  it('ignores local tool/vendor/factory-dev directories in non-git fallback mode', () => {
    const lanIp = ['10', '20', '148', '209'].join('.');
    const root = createFixtureRepo({
      'package.json': JSON.stringify({ scripts: {} }),
      'README.md': '# Clean\nSee [guide](docs/guide.md).\n',
      'docs/guide.md': '# Guide\n',
      '.factory-dev/debug.log': `host=${lanIp}\n`,
      '.factory-dev/notes.md': '[broken](./missing.md)\n',
      '.factory-runtime/session.log': `host=${lanIp}\n`,
      '.tools/node24/CHANGELOG.md': '[broken](CHANGELOG_V23.md)\n',
      'infra/template/vendor/pkg/README.md': `[broken](../../../missing.md) ${lanIp}\n`,
      'runtime/state.log': `host=${lanIp}\n`,
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.stats.mdCount).toBe(2);
  });

  it('respects .gitignore in git repos, skips unstaged deletions, and still catches untracked dirty docs', () => {
    const lanIp = ['10', '20', '148', '209'].join('.');
    const root = createFixtureRepo({
      '.gitignore': ['.factory-dev/', '.tools/', 'vendor/', 'local-scratch/'].join('\n') + '\n',
      'package.json': JSON.stringify({ scripts: {} }),
      'README.md': '# Repo\nSee [guide](docs/guide.md).\n',
      'docs/guide.md': '# Guide\n',
      'docs/to-delete.md': '# Temporary tracked doc\n',
      '.factory-dev/e2e.log': `host=${lanIp}\n`,
      '.tools/node24/README.md': '[broken](./GOVERNANCE.md)\n',
      'infra/template/vendor/reui/README.md': '[broken](../../../missing.md)\n',
      'local-scratch/notes.md': `[broken](./nope.md) ${lanIp}\n`,
    });

    execFileSync('git', ['init'], { cwd: root, stdio: 'ignore' });
    execFileSync(
      'git',
      ['add', '.gitignore', 'package.json', 'README.md', 'docs/guide.md', 'docs/to-delete.md'],
      {
        cwd: root,
        stdio: 'ignore',
      }
    );

    fs.unlinkSync(path.join(root, 'docs/to-delete.md'));

    const cleanResult = runDocChecks(root);
    expect(cleanResult.ok).toBe(true);
    expect(cleanResult.violations).toEqual([]);

    fs.writeFileSync(
      path.join(root, 'docs/untracked-dirty.md'),
      `# Dirty\n[missing](./does-not-exist.md)\nHost: ${lanIp}\n`,
      'utf8'
    );

    const dirtyResult = runDocChecks(root);
    expect(dirtyResult.ok).toBe(false);
    const rules = new Set(dirtyResult.violations.map((v) => v.rule));
    expect(rules.has('dead-link')).toBe(true);
    expect(rules.has('blacklist-lan-ip')).toBe(true);
    expect(dirtyResult.violations.every((v) => v.file === 'docs/untracked-dirty.md')).toBe(true);
  });

  it('detects undocumented apps, services, packages in AGENTS.md/ops, unstandardized ADR metadata, and stale ADR range in docs/progress.md', () => {
    const root = createFixtureRepo({
      'package.json': JSON.stringify({ scripts: {} }),
      'AGENTS.md': '# Rules\nApps: `apps/system`.\nServices: `services/platform-api`.\nPackages: `@swhi/system-core`.\n',
      'infra/apps.catalog.json': JSON.stringify({
        apps: [
          { key: 'system', dir: 'apps/system' },
          { key: 'message', dir: 'apps/message' },
        ],
      }),
      'docs/ops/deployment-and-recovery.md': '# Ops\nCovers `system` only.\n',
      'apps/system/package.json': JSON.stringify({ name: '@swhi/system' }),
      'apps/message/package.json': JSON.stringify({ name: '@swhi/message' }),
      'services/platform-api/package.json': JSON.stringify({ name: '@swhi/platform-api' }),
      'services/message-api/package.json': JSON.stringify({ name: '@swhi/message-api' }),
      'packages/system-core/package.json': JSON.stringify({ name: '@swhi/system-core' }),
      'packages/service-kit/package.json': JSON.stringify({ name: '@swhi/service-kit' }),
      'docs/adr/ADR-001-init.md': '# ADR 1\n- Status: Accepted\n',
      'docs/adr/ADR-029-message.md': '# ADR 29\n\n- **状态**：已采纳\n- **日期**：2026-12-20\n',
      'docs/progress.md': '# Progress\nCovers ADR-001 ~ ADR-027.\n',
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(false);
    const rules = new Set(result.violations.map((v) => v.rule));
    expect(rules.has('docs-missing-app')).toBe(true);
    expect(rules.has('docs-ops-missing-app')).toBe(true);
    expect(rules.has('docs-missing-service')).toBe(true);
    expect(rules.has('docs-missing-package')).toBe(true);
    expect(rules.has('adr-metadata-format')).toBe(true);
    expect(rules.has('docs-stale-adr-index')).toBe(true);

    // Fix AGENTS.md, ops doc, ADR-001, and docs/progress.md -> must pass
    fs.writeFileSync(
      path.join(root, 'AGENTS.md'),
      '# Rules\nApps: `apps/system`, `apps/message`.\nServices: `services/platform-api`, `services/message-api`.\nPackages: `@swhi/system-core`, `@swhi/service-kit`.\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'docs/ops/deployment-and-recovery.md'),
      '# Ops\nCovers `system` and `message`.\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'docs/adr/ADR-001-init.md'),
      '# ADR 1\n\n- **状态**：部分被 [ADR-029](ADR-029-message.md) 取代\n- **日期**：2026-12-07\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'docs/progress.md'),
      '# Progress\nCovers ADR-001 ~ ADR-029.\n',
      'utf8'
    );
    const fixed = runDocChecks(root);
    expect(fixed.ok).toBe(true);
    expect(fixed.violations).toEqual([]);
  });
});
