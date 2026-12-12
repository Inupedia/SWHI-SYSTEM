/**
 * End-to-end App Factory benchmark harness.
 *
 * Executes the three standard enterprise benchmark applications across
 * execution cohorts (direct, standard, coordinator) and N repeats, capturing
 * full BenchmarkRun metadata (gitCommit, requirementSha256, forcedExecutionMode,
 * repeatIndex, jobId, status, durationMs) and summarizing results.
 *
 * Usage:
 *   node bench/run-benchmark.mjs --dry-run
 *   node bench/run-benchmark.mjs --dry-run --cohort C-standard --repeats 3
 *   FACTORY_API_URL=http://127.0.0.1:3004 FACTORY_SESSION_COOKIE=... \
 *     node bench/run-benchmark.mjs --cohort C-standard --repeats 3 --output bench-results.json
 */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

export const BENCHMARK_CASES = [
  {
    id: 'calculator',
    title: '四则与常用工程计算器',
    requirement:
      '制作一个桌面端计算器应用，支持加减乘除、百分比、正负号切换、退格与清零，保留最近 10 条计算历史记录并支持点击回填。',
  },
  {
    id: 'inventory',
    title: '工程物资库存管理',
    requirement:
      '制作一个工程物资库存管理应用，支持物资入库/出库登记、安全库存预警筛选、按分类与关键词搜索、库存汇总指标卡以及 CSV 导出。',
  },
  {
    id: 'quantity-calc',
    title: '水利工程量计算工具',
    requirement:
      '制作一个工程量计算应用，支持混凝土体积、土方开挖梯形断面与钢筋重量三类计算模块，支持多行明细汇总表、参数校验与计算清单导出。',
  },
];

export const EXPERIMENT_COHORTS = [
  { id: 'A-baseline', label: 'Baseline (Previous Factory)', forcedExecutionMode: 'standard', coordinatorEnabled: false },
  { id: 'B-direct', label: 'Direct Mode', forcedExecutionMode: 'direct', coordinatorEnabled: false },
  { id: 'C-standard', label: 'Standard Mode', forcedExecutionMode: 'standard', coordinatorEnabled: false },
  { id: 'D-coordinator', label: 'Coordinator Mode (Artifact Workers)', forcedExecutionMode: 'coordinator', coordinatorEnabled: true },
];

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function resolveGitCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function getArg(args, flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const repeats = Math.max(1, Number(getArg(args, '--repeats') ?? 5));
const cohortFilter = getArg(args, '--cohort');
const caseFilter = getArg(args, '--case');
const outputPath = getArg(args, '--output');
const pollIntervalMs = Math.max(1_000, Number(getArg(args, '--poll-ms') ?? 5_000));
const gitCommit = resolveGitCommit();

const selectedCohorts = cohortFilter
  ? EXPERIMENT_COHORTS.filter((c) => c.id === cohortFilter)
  : EXPERIMENT_COHORTS;
const selectedCases = caseFilter
  ? BENCHMARK_CASES.filter((c) => c.id === caseFilter)
  : BENCHMARK_CASES;

const plan = selectedCohorts.flatMap((cohort) =>
  selectedCases.flatMap((item) =>
    Array.from({ length: repeats }, (_, runIndex) => ({
      cohort: cohort.id,
      forcedExecutionMode: cohort.forcedExecutionMode,
      coordinatorEnabled: cohort.coordinatorEnabled,
      caseId: item.id,
      gitCommit,
      requirementSha256: sha256(item.requirement),
      repeatIndex: runIndex + 1,
      requirement: item.requirement,
    }))
  )
);

if (dryRun || !process.env.FACTORY_API_URL) {
  console.log(
    JSON.stringify(
      {
        mode: 'dry-run',
        gitCommit,
        cohorts: selectedCohorts.length,
        cases: selectedCases.length,
        repeats,
        totalRuns: plan.length,
        runnerEnvHint: {
          FACTORY_BENCHMARK_MODE: 'true',
          FACTORY_DSH_FORCED_MODE: selectedCohorts[0]?.forcedExecutionMode ?? 'standard',
          FACTORY_DSH_COORDINATOR_ENABLED: String(Boolean(selectedCohorts[0]?.coordinatorEnabled)),
        },
        metricsTracked: [
          'successRate',
          'costPerSuccess',
          'tokensPerSuccess',
          'avgRequests',
          'cacheRead',
          'avgDurationMs',
          'avgRepairs',
          'avgManualInterventions',
        ],
        sampleRun: plan[0] ?? null,
      },
      null,
      2
    )
  );
  process.exit(0);
}

const apiUrl = process.env.FACTORY_API_URL.replace(/\/+$/, '');
const cookie = process.env.FACTORY_SESSION_COOKIE?.trim() ?? '';
if (!cookie) {
  console.error('Missing FACTORY_SESSION_COOKIE for live benchmark execution.');
  process.exit(1);
}

async function apiRequest(pathname, init = {}) {
  const res = await fetch(`${apiUrl}${pathname}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      cookie,
      ...(init.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`API ${pathname} failed (${res.status}): ${JSON.stringify(body).slice(0, 300)}`);
  }
  return body;
}

async function pollJob(jobId) {
  const terminal = new Set(['succeeded', 'failed', 'blocked', 'cancelled']);
  while (true) {
    const job = await apiRequest(`/api/factory/jobs/${encodeURIComponent(jobId)}`);
    const status = String(job?.status ?? job?.job?.status ?? 'unknown');
    if (terminal.has(status)) return job;
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
}

const runs = [];
for (const entry of plan) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  try {
    const created = await apiRequest('/api/factory/creations', {
      method: 'POST',
      body: JSON.stringify({
        requirement: entry.requirement,
        title: `[bench:${entry.cohort}:${entry.caseId}#${entry.repeatIndex}]`,
      }),
    });
    const jobId = created?.jobId ?? created?.job?.id ?? created?.latestJobId;
    if (!jobId) throw new Error(`Missing jobId in creation response: ${JSON.stringify(created)}`);
    const finalJob = await pollJob(jobId);
    const status = String(finalJob?.status ?? finalJob?.job?.status ?? 'unknown');
    runs.push({
      ...entry,
      jobId,
      status,
      usage: finalJob?.usage ?? finalJob?.job?.usage ?? null,
      error: finalJob?.error ?? finalJob?.job?.error ?? null,
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
    });
  } catch (error) {
    runs.push({
      ...entry,
      jobId: null,
      status: 'error',
      error: error instanceof Error ? error.message : String(error),
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
    });
  }
}

const report = {
  mode: 'live',
  gitCommit,
  generatedAt: new Date().toISOString(),
  totalRuns: runs.length,
  succeeded: runs.filter((r) => r.status === 'succeeded').length,
  runs,
};

if (outputPath) {
  await writeFile(outputPath, JSON.stringify(report, null, 2), 'utf8');
}
console.log(JSON.stringify(report, null, 2));
