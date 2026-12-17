import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { extractMarkdownLinks, runDocChecks } from './check-docs.mjs';

const tempDirs = [];

function createFixtureRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-check-docs-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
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
  it('passes on a clean repository fixture and skips docs/archive/**', () => {
    const lanIp = ['10', '20', '148', '209'].join('.');
    const legacyId = ['filesystem', 'workspace'].join('.');
    const deepImport = ['@swhi/system-ui', 'patterns', 'domain'].join('/');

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
      'README.md': 'See [ops](docs/ops/guide.md) and `@swhi/system-ui/patterns` barrel.\n',
      'docs/ops/guide.md': '# Guide\nBack to [README](../../README.md).\n',
      // Archive files are exempt from dead links and blacklist checks
      'docs/archive/old.md': `[broken](./nope.md) ${lanIp} ${legacyId} ${deepImport}\n`,
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.stats.mdCount).toBe(2);
    expect(result.stats.scriptRefCount).toBe(2);
  });

  it('catches dead relative links, ghost package scripts, blacklist regressions, and docs/operations/', () => {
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
        `Host: ${lanIp}`,
        `Import: ${deepImport}`,
        `Legacy: ${legacyId}`,
      ].join('\n'),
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
  });

  it('allows exact @swhi/system-ui/patterns barrel without trailing slash', () => {
    const root = createFixtureRepo({
      'package.json': JSON.stringify({ scripts: {} }),
      'docs/design.md': 'Import `DataTable` from `@swhi/system-ui/patterns`.\n',
    });

    const result = runDocChecks(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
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
    execFileSync('git', ['add', '.gitignore', 'package.json', 'README.md', 'docs/guide.md', 'docs/to-delete.md'], {
      cwd: root,
      stdio: 'ignore',
    });

    // Simulate an unstaged deletion of a tracked file
    fs.unlinkSync(path.join(root, 'docs/to-delete.md'));

    // Clean git repo with ignored dirty directories must pass
    const cleanResult = runDocChecks(root);
    expect(cleanResult.ok).toBe(true);
    expect(cleanResult.violations).toEqual([]);

    // Adding an untracked, non-ignored dirty doc must still be caught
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
});
