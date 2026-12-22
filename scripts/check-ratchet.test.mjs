import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeRatchetMetrics, runRatchetCheck } from './check-ratchet.mjs';

const tempDirs = [];

function makeLines(count) {
  return `${Array.from({ length: count }, (_, i) => `export const x${i} = ${i};`).join('\n')}\n`;
}

function createFixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-ratchet-'));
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
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('check-ratchet', () => {
  it('passes when metrics stay equal or decrease and allows new ADRs without raising doc debt', () => {
    const root = createFixture({
      'README.md': '# Repo\n',
      'docs/adr/ADR-001-init.md': '# ADR 1\n',
      'apps/web/src/big.ts': makeLines(550),
      'apps/web/src/mega.ts': makeLines(1050),
    });

    const baseline = computeRatchetMetrics(root);
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'scripts/ratchet-baseline.json'),
      JSON.stringify(baseline, null, 2),
      'utf8'
    );

    // Adding a new ADR, a new App Factory runtime prompt, an exact 500-line trailing-newline file, and shrinking mega.ts must pass
    fs.writeFileSync(path.join(root, 'docs/adr/ADR-002-next.md'), '# ADR 2\n', 'utf8');
    fs.mkdirSync(path.join(root, 'services/app-factory/engineering/prompts'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'services/app-factory/engineering/prompts/new-step.md'),
      '# Runtime prompt\n',
      'utf8'
    );
    fs.writeFileSync(path.join(root, 'apps/web/src/exact500.ts'), makeLines(500), 'utf8');
    fs.writeFileSync(path.join(root, 'apps/web/src/mega.ts'), makeLines(1020), 'utf8');

    const res = runRatchetCheck(root);
    expect(res.ok).toBe(true);
    expect(res.improvements).toContain('apps/web/src/mega.ts: 1050 -> 1020 lines');
  });

  it('fails when >500L count grows, a >1000L monolith expands, gate exemptions increase, or non-ADR Markdown proliferates', () => {
    const root = createFixture({
      'README.md': '# Repo\n',
      'apps/web/src/mega.ts': makeLines(1050),
    });

    const baseline = computeRatchetMetrics(root, 10);
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'scripts/ratchet-baseline.json'),
      JSON.stringify(baseline, null, 2),
      'utf8'
    );

    fs.writeFileSync(path.join(root, 'apps/web/src/mega.ts'), makeLines(1060), 'utf8');
    fs.writeFileSync(
      path.join(root, 'apps/web/src/new-large.ts'),
      `/** @deprecated shim */\n${makeLines(510)}`,
      'utf8'
    );
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs/extra-sprawl.md'), '# Sprawl\n', 'utf8');

    const res = runRatchetCheck(root, 'scripts/ratchet-baseline.json', 11);
    expect(res.ok).toBe(false);
    const rules = new Set(res.violations.map((v) => v.rule));
    expect(rules.has('ratchet-largeSourceFilesOver500')).toBe(true);
    expect(rules.has('ratchet-new-large-file')).toBe(true);
    expect(rules.has('ratchet-mega-file-growth')).toBe(true);
    expect(rules.has('ratchet-nonAdrMarkdownCount')).toBe(true);
    expect(rules.has('ratchet-gateExemptionCount')).toBe(true);
    expect(rules.has('ratchet-deprecatedTagCount')).toBe(true);
  });

  it('blocks new >500L files and >500L file growth even when total count stays flat, while allowing mega files to shrink into 501-1000L', () => {
    const root = createFixture({
      'README.md': '# Repo\n',
      'apps/web/src/legacy-a.ts': makeLines(550),
      'apps/web/src/legacy-b.ts': makeLines(600),
      'apps/web/src/mega.ts': makeLines(1050),
    });

    const baseline = computeRatchetMetrics(root);
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'scripts/ratchet-baseline.json'),
      JSON.stringify(baseline, null, 2),
      'utf8'
    );

    // Shrinking a mega file into 501-1000L must pass as an improvement, not a new large file
    fs.writeFileSync(path.join(root, 'apps/web/src/mega.ts'), makeLines(920), 'utf8');
    const shrinkRes = runRatchetCheck(root);
    expect(shrinkRes.ok).toBe(true);
    expect(shrinkRes.improvements).toContain('apps/web/src/mega.ts: dropped below 1000 lines');

    // Delete legacy-a and add a brand-new 510L file + grow legacy-b (scalar count stays equal!)
    fs.unlinkSync(path.join(root, 'apps/web/src/legacy-a.ts'));
    fs.writeFileSync(path.join(root, 'apps/web/src/brand-new.ts'), makeLines(510), 'utf8');
    fs.writeFileSync(path.join(root, 'apps/web/src/legacy-b.ts'), makeLines(620), 'utf8');

    const failRes = runRatchetCheck(root);
    expect(failRes.ok).toBe(false);
    const rules = new Set(failRes.violations.map((v) => v.rule));
    expect(rules.has('ratchet-largeSourceFilesOver500')).toBe(false);
    expect(rules.has('ratchet-new-large-file')).toBe(true);
    expect(rules.has('ratchet-large-file-growth')).toBe(true);
  });
});
