#!/usr/bin/env node
/**
 * Anti-entropy Ratchet Gate (`pnpm check:ratchet`).
 * Ensures structural debt metrics can ONLY stay equal or decrease across iterations:
 *  - largeSourceFilesOver500: non-test, non-generated code files > 500 lines
 *  - megaSourceFilesOver1000: non-test, non-generated code files > 1000 lines
 *  - largeFileCeilings: per-file line ceiling for existing 501-1000 line files (blocks new >500L files & growth)
 *  - megaFileCeilings: per-file line ceiling for existing >1000-line monoliths (no net growth)
 *  - nonAdrMarkdownCount: living Markdown file count (excluding docs/adr/ADR-*.md & runtime engineering prompts)
 *  - gateExemptionCount: total exemption entries across boundary & doc gate allowlists
 *  - deprecatedTagCount: @deprecated compatibility shims in measured non-test source files
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARBITRARY_COLOR_ALLOW } from './check-boundaries.mjs';
import { DEEP_PATTERNS_ALLOWLIST } from './check-docs.mjs';
import { collectRepoFiles, countLines } from './lib/repo-files.mjs';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(__filename), '..');
const DEFAULT_BASELINE_REL = 'scripts/ratchet-baseline.json';

function isMeasuredSourceFile(relPosix) {
  if (!/\.(?:ts|tsx|js|mjs|cjs|sh)$/.test(relPosix)) return false;
  if (relPosix.endsWith('.d.ts')) return false;
  if (relPosix.includes('/generated/') || relPosix.includes('/vendor/')) return false;
  if (relPosix.startsWith('services/app-factory/engineering/templates/')) return false;
  if (
    /\.(?:test|spec)\.(?:ts|tsx|js|mjs|cjs)$/.test(relPosix) ||
    relPosix.includes('/__tests__/') ||
    relPosix.includes('/test-utils/') ||
    relPosix.startsWith('tests/') ||
    relPosix.startsWith('services/app-factory/runner/test/') ||
    relPosix.startsWith('services/app-factory/test/')
  ) {
    return false;
  }
  return true;
}

function isLivingNonAdrDoc(relPosix) {
  if (!relPosix.toLowerCase().endsWith('.md')) return false;
  if (/^docs\/adr\/ADR-\d+.*\.md$/.test(relPosix)) return false;
  if (
    relPosix.startsWith('services/app-factory/engineering/') ||
    relPosix.startsWith('services/ai-api/skills/') ||
    relPosix.startsWith('services/ai-api/agents/')
  ) {
    return false;
  }
  return true;
}

export function computeRatchetMetrics(
  rootDir = DEFAULT_ROOT,
  gateExemptionCount = ARBITRARY_COLOR_ALLOW.size + DEEP_PATTERNS_ALLOWLIST.size
) {
  const files = collectRepoFiles(rootDir);
  let largeSourceFilesOver500 = 0;
  let megaSourceFilesOver1000 = 0;
  let nonAdrMarkdownCount = 0;
  let deprecatedTagCount = 0;
  const largeEntries = [];
  const megaEntries = [];

  for (const { fullPath, relPosix } of files) {
    if (relPosix.toLowerCase().endsWith('.md')) {
      if (isLivingNonAdrDoc(relPosix)) {
        nonAdrMarkdownCount += 1;
      }
      continue;
    }

    if (!isMeasuredSourceFile(relPosix)) continue;
    const text = fs.readFileSync(fullPath, 'utf8');
    const deprecatedMatches = text.match(/@deprecated\b/g);
    if (deprecatedMatches) {
      deprecatedTagCount += deprecatedMatches.length;
    }
    const lines = countLines(text);
    if (lines > 1000) {
      largeSourceFilesOver500 += 1;
      megaSourceFilesOver1000 += 1;
      megaEntries.push([relPosix, lines]);
    } else if (lines > 500) {
      largeSourceFilesOver500 += 1;
      largeEntries.push([relPosix, lines]);
    }
  }

  largeEntries.sort(([a], [b]) => a.localeCompare(b));
  megaEntries.sort(([a], [b]) => a.localeCompare(b));

  return {
    schemaVersion: 2,
    largeSourceFilesOver500,
    megaSourceFilesOver1000,
    nonAdrMarkdownCount,
    gateExemptionCount,
    deprecatedTagCount,
    largeFileCeilings: Object.fromEntries(largeEntries),
    megaFileCeilings: Object.fromEntries(megaEntries),
  };
}

export function runRatchetCheck(
  rootDir = DEFAULT_ROOT,
  baselineRel = DEFAULT_BASELINE_REL,
  gateExemptionCount = ARBITRARY_COLOR_ALLOW.size + DEEP_PATTERNS_ALLOWLIST.size
) {
  const startedAt = performance.now();
  const baselinePath = path.join(rootDir, baselineRel);
  const violations = [];
  const improvements = [];
  const current = computeRatchetMetrics(rootDir, gateExemptionCount);

  if (!fs.existsSync(baselinePath)) {
    return {
      ok: false,
      violations: [
        {
          rule: 'missing-baseline',
          message: `Ratchet baseline missing at ${baselineRel}; run "node scripts/check-ratchet.mjs --init"`,
        },
      ],
      improvements: [],
      current,
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const scalarKeys = [
    ['largeSourceFilesOver500', 'non-test source files > 500 lines'],
    ['megaSourceFilesOver1000', 'non-test source files > 1000 lines'],
    ['nonAdrMarkdownCount', 'living non-ADR Markdown files'],
    ['gateExemptionCount', 'static gate allowlist exemptions'],
    ['deprecatedTagCount', '@deprecated compatibility shims'],
  ];

  for (const [key, label] of scalarKeys) {
    const curVal = current[key];
    const baseVal = baseline[key];
    if (typeof baseVal !== 'number') continue;
    if (curVal > baseVal) {
      violations.push({
        rule: `ratchet-${key}`,
        message: `${label} increased from baseline ${baseVal} to ${curVal} (split/prune instead of expanding debt)`,
      });
    } else if (curVal < baseVal) {
      improvements.push(`${key}: ${baseVal} -> ${curVal}`);
    }
  }

  const baseMegaCeilings = baseline.megaFileCeilings ?? {};
  for (const [file, lines] of Object.entries(current.megaFileCeilings)) {
    const ceiling = baseMegaCeilings[file];
    if (ceiling === undefined) {
      violations.push({
        rule: 'ratchet-new-mega-file',
        message: `New >1000-line monolith "${file}" (${lines} lines); split into focused modules (<= 500 lines)`,
      });
    } else if (lines > ceiling) {
      violations.push({
        rule: 'ratchet-mega-file-growth',
        message: `Monolith "${file}" grew from ${ceiling} to ${lines} lines; extract logic instead of expanding >1000-line files`,
      });
    } else if (lines < ceiling) {
      improvements.push(`${file}: ${ceiling} -> ${lines} lines`);
    }
  }

  for (const file of Object.keys(baseMegaCeilings)) {
    if (!(file in current.megaFileCeilings)) {
      improvements.push(`${file}: dropped below 1000 lines`);
    }
  }

  if (baseline.largeFileCeilings && typeof baseline.largeFileCeilings === 'object') {
    const baseLargeCeilings = baseline.largeFileCeilings;
    for (const [file, lines] of Object.entries(current.largeFileCeilings)) {
      const ceiling = baseLargeCeilings[file] ?? baseMegaCeilings[file];
      if (ceiling === undefined) {
        violations.push({
          rule: 'ratchet-new-large-file',
          message: `New >500-line source file "${file}" (${lines} lines); keep new modules <= 500 lines`,
        });
      } else if (lines > ceiling) {
        violations.push({
          rule: 'ratchet-large-file-growth',
          message: `Large file "${file}" grew from ${ceiling} to ${lines} lines; split instead of expanding >500-line files`,
        });
      } else if (lines < ceiling && file in baseLargeCeilings) {
        improvements.push(`${file}: ${ceiling} -> ${lines} lines`);
      }
    }

    for (const file of Object.keys(baseLargeCeilings)) {
      if (!(file in current.largeFileCeilings) && !(file in current.megaFileCeilings)) {
        improvements.push(`${file}: dropped to <= 500 lines`);
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    improvements,
    current,
    baseline,
    durationMs: Math.round(performance.now() - startedAt),
  };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const baselinePath = path.join(DEFAULT_ROOT, DEFAULT_BASELINE_REL);

  if (args.has('--init')) {
    const current = computeRatchetMetrics(DEFAULT_ROOT);
    fs.writeFileSync(baselinePath, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
    console.log(`Initialized ratchet baseline at ${DEFAULT_BASELINE_REL}.`);
    return;
  }

  if (args.has('--update')) {
    const check = runRatchetCheck(DEFAULT_ROOT, DEFAULT_BASELINE_REL);
    if (!check.ok) {
      console.error('❌ Refusing to raise ratchet baseline when metrics regressed:');
      for (const v of check.violations) {
        console.error(`  [${v.rule}] ${v.message}`);
      }
      process.exit(1);
    }
    fs.writeFileSync(baselinePath, `${JSON.stringify(check.current, null, 2)}\n`, 'utf8');
    console.log(`✅ Ratchet baseline tightened (${check.improvements.length} improvement(s) locked in).`);
    return;
  }

  const result = runRatchetCheck(DEFAULT_ROOT, DEFAULT_BASELINE_REL);
  if (!result.ok) {
    console.error(`❌ Ratchet gate failed (${result.violations.length} regression(s)):`);
    for (const v of result.violations) {
      console.error(`  [${v.rule}] ${v.message}`);
    }
    process.exit(1);
  }

  const { current, durationMs, improvements } = result;
  console.log(
    `✅ Ratchet gate passed (>500L: ${current.largeSourceFilesOver500}, >1000L: ${current.megaSourceFilesOver1000}, living docs: ${current.nonAdrMarkdownCount}, @deprecated: ${current.deprecatedTagCount}, exemptions: ${current.gateExemptionCount} in ${durationMs}ms).`
  );
  if (improvements.length > 0) {
    console.log(
      `💡 Debt decreased (${improvements.slice(0, 4).join('; ')}) — run "node scripts/check-ratchet.mjs --update" to lock in lower baseline.`
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
