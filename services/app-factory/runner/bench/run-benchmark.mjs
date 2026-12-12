/**
 * End-to-end App Factory benchmark harness aligned with Factory Service API v1.
 *
 * Aligns with actual Factory API routes & security contract:
 *  - GET  /api/v1/app-factory/session    (fetch CSRF token)
 *  - POST /api/v1/app-factory/creations  (body: { requirement, idempotencyKey }, headers: x-csrf-token, origin)
 *  - GET  /api/v1/app-factory/jobs/:id   (poll job snapshot with deadline)
 *  - GET  /api/v1/app-factory/jobs/:id/events (extract actualExecutionMode & runtime telemetry)
 *
 * Enforces cohort isolation via per-cohort API URLs:
 *  - BENCH_API_A_BASELINE
 *  - BENCH_API_B_DIRECT
 *  - BENCH_API_C_STANDARD
 *  - BENCH_API_D_COORDINATOR
 *
 * Usage:
 *   node bench/run-benchmark.mjs --dry-run --smoke
 *   node bench/run-benchmark.mjs --dry-run --cohort C-standard --repeats 3
 *   BENCH_API_A_BASELINE=http://127.0.0.1:3104 BENCH_API_B_DIRECT=http://127.0.0.1:3204 \
 *     BENCH_API_C_STANDARD=http://127.0.0.1:3304 BENCH_API_D_COORDINATOR=http://127.0.0.1:3404 \
 *     FACTORY_SESSION_COOKIE="swhi_factory_session=..." FACTORY_ORIGIN=http://127.0.0.1:5173 \
 *     node bench/run-benchmark.mjs --smoke --jsonl bench-smoke.jsonl --output bench-smoke.json
 */

import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFile, writeFile } from 'node:fs/promises';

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
  {
    id: 'A-baseline',
    label: 'Baseline (e698a08 Isolated Runner)',
    forcedExecutionMode: 'standard',
    coordinatorEnabled: false,
    apiUrlEnv: 'BENCH_API_A_BASELINE',
  },
  {
    id: 'B-direct',
    label: 'Direct Mode (Isolated Runner)',
    forcedExecutionMode: 'direct',
    coordinatorEnabled: false,
    apiUrlEnv: 'BENCH_API_B_DIRECT',
  },
  {
    id: 'C-standard',
    label: 'Standard Mode (Isolated Runner)',
    forcedExecutionMode: 'standard',
    coordinatorEnabled: false,
    apiUrlEnv: 'BENCH_API_C_STANDARD',
  },
  {
    id: 'D-coordinator',
    label: 'Coordinator Mode (Isolated Runner)',
    forcedExecutionMode: 'coordinator',
    coordinatorEnabled: true,
    apiUrlEnv: 'BENCH_API_D_COORDINATOR',
  },
];

/**
 * 7-run Smoke Benchmark matrix recommended before running a full 60-run matrix.
 */
export const SMOKE_PLAN = [
  { caseId: 'calculator', cohortId: 'A-baseline' },
  { caseId: 'calculator', cohortId: 'B-direct' },
  { caseId: 'calculator', cohortId: 'C-standard' },
  { caseId: 'inventory', cohortId: 'A-baseline' },
  { caseId: 'inventory', cohortId: 'C-standard' },
  { caseId: 'quantity-calc', cohortId: 'C-standard' },
  { caseId: 'quantity-calc', cohortId: 'D-coordinator' },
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveCohortApiUrl(cohort) {
  const dedicated = process.env[cohort.apiUrlEnv]?.trim();
  if (dedicated) return dedicated.replace(/\/+$/, '');
  const shared = process.env.FACTORY_API_URL?.trim();
  return shared ? shared.replace(/\/+$/, '') : '';
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const smokeMode = args.includes('--smoke');
const allowSharedRunner = args.includes('--allow-shared-runner');
const repeats = Math.max(1, Number(getArg(args, '--repeats') ?? (smokeMode ? 1 : 5)));
const cohortFilter = getArg(args, '--cohort');
const caseFilter = getArg(args, '--case');
const outputPath = getArg(args, '--output');
const jsonlPath = getArg(args, '--jsonl');
const pollIntervalMs = Math.max(1_000, Number(getArg(args, '--poll-ms') ?? 5_000));
const pollTimeoutMs = Math.max(30_000, Number(getArg(args, '--poll-timeout-ms') ?? 30 * 60_000));
const harnessGitCommit = resolveGitCommit();

const caseById = new Map(BENCHMARK_CASES.map((item) => [item.id, item]));
const cohortById = new Map(EXPERIMENT_COHORTS.map((item) => [item.id, item]));

let plan;
if (smokeMode) {
  plan = SMOKE_PLAN.filter((entry) => {
    if (cohortFilter && entry.cohortId !== cohortFilter) return false;
    if (caseFilter && entry.caseId !== caseFilter) return false;
    return true;
  }).flatMap((entry) => {
    const cohort = cohortById.get(entry.cohortId);
    const item = caseById.get(entry.caseId);
    if (!cohort || !item) return [];
    return Array.from({ length: repeats }, (_, idx) => ({
      cohort: cohort.id,
      expectedExecutionMode: cohort.forcedExecutionMode,
      coordinatorEnabled: cohort.coordinatorEnabled,
      apiUrl: resolveCohortApiUrl(cohort),
      apiUrlEnv: cohort.apiUrlEnv,
      caseId: item.id,
      harnessGitCommit,
      requirementSha256: sha256(item.requirement),
      repeatIndex: idx + 1,
      requirement: item.requirement,
    }));
  });
} else {
  const selectedCohorts = cohortFilter
    ? EXPERIMENT_COHORTS.filter((c) => c.id === cohortFilter)
    : EXPERIMENT_COHORTS;
  const selectedCases = caseFilter
    ? BENCHMARK_CASES.filter((c) => c.id === caseFilter)
    : BENCHMARK_CASES;

  plan = selectedCohorts.flatMap((cohort) =>
    selectedCases.flatMap((item) =>
      Array.from({ length: repeats }, (_, runIndex) => ({
        cohort: cohort.id,
        expectedExecutionMode: cohort.forcedExecutionMode,
        coordinatorEnabled: cohort.coordinatorEnabled,
        apiUrl: resolveCohortApiUrl(cohort),
        apiUrlEnv: cohort.apiUrlEnv,
        caseId: item.id,
        harnessGitCommit,
        requirementSha256: sha256(item.requirement),
        repeatIndex: runIndex + 1,
        requirement: item.requirement,
      }))
    )
  );
}

const distinctCohorts = [...new Set(plan.map((p) => p.cohort))];
const missingUrls = plan.filter((p) => !p.apiUrl);

if (dryRun || missingUrls.length === plan.length) {
  console.log(
    JSON.stringify(
      {
        mode: smokeMode ? 'dry-run-smoke' : 'dry-run',
        harnessGitCommit,
        apiContract: {
          sessionEndpoint: 'GET /api/v1/app-factory/session',
          createEndpoint: 'POST /api/v1/app-factory/creations',
          createBody: { requirement: '<string>', idempotencyKey: '<uuid>' },
          requiredHeaders: ['cookie', 'x-csrf-token', 'origin'],
          pollEndpoint: 'GET /api/v1/app-factory/jobs/:id',
          eventsEndpoint: 'GET /api/v1/app-factory/jobs/:id/events',
        },
        cohorts: distinctCohorts,
        totalRuns: plan.length,
        pollIntervalMs,
        pollTimeoutMs,
        isolatedCohortEnvVars: Object.fromEntries(
          EXPERIMENT_COHORTS.map((c) => [c.id, { env: c.apiUrlEnv, forcedExecutionMode: c.forcedExecutionMode, coordinatorEnabled: c.coordinatorEnabled }])
        ),
        sampleRun: plan[0] ?? null,
      },
      null,
      2
    )
  );
  process.exit(0);
}

if (missingUrls.length > 0) {
  const missingEnvs = [...new Set(missingUrls.map((m) => m.apiUrlEnv))];
  console.error(`Missing isolated API URL env var(s) for selected cohorts: ${missingEnvs.join(', ')}`);
  process.exit(1);
}

// Guard against accidentally running multiple cohorts against one shared Runner
if (distinctCohorts.length > 1 && !allowSharedRunner) {
  const urlsByCohort = new Map(plan.map((p) => [p.cohort, p.apiUrl]));
  const uniqueUrls = new Set(urlsByCohort.values());
  if (uniqueUrls.size < distinctCohorts.length) {
    console.error(
      `Refusing non-isolated multi-cohort run: ${distinctCohorts.length} cohorts share ${uniqueUrls.size} API URL(s). ` +
        `Configure dedicated BENCH_API_* URLs per cohort or pass --allow-shared-runner explicitly.`
    );
    process.exit(1);
  }
}

const cookie = process.env.FACTORY_SESSION_COOKIE?.trim() ?? '';
if (!cookie) {
  console.error('Missing FACTORY_SESSION_COOKIE for live benchmark execution.');
  process.exit(1);
}

const csrfCache = new Map();

async function resolveCsrfToken(apiUrl, originHeader) {
  if (process.env.FACTORY_CSRF_TOKEN?.trim()) return process.env.FACTORY_CSRF_TOKEN.trim();
  if (csrfCache.has(apiUrl)) return csrfCache.get(apiUrl);
  const res = await fetch(`${apiUrl}/api/v1/app-factory/session`, {
    method: 'GET',
    headers: { cookie, origin: originHeader },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.authenticated || typeof body?.csrfToken !== 'string') {
    throw new Error(`Failed to fetch CSRF token from ${apiUrl}/api/v1/app-factory/session (${res.status}): ${JSON.stringify(body).slice(0, 200)}`);
  }
  csrfCache.set(apiUrl, body.csrfToken);
  return body.csrfToken;
}

async function apiRequest(apiUrl, pathname, init = {}, maxRateLimitRetries = 3) {
  const originHeader = process.env.FACTORY_ORIGIN?.trim() || new URL(apiUrl).origin;
  const method = (init.method ?? 'GET').toUpperCase();
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const csrfToken = isMutation ? await resolveCsrfToken(apiUrl, originHeader) : undefined;

  for (let attempt = 0; attempt <= maxRateLimitRetries; attempt += 1) {
    const res = await fetch(`${apiUrl}${pathname}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        cookie,
        ...(isMutation ? { origin: originHeader, 'x-csrf-token': csrfToken } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 429 && attempt < maxRateLimitRetries) {
      const retryAfterSec = Number(res.headers.get('retry-after') ?? 10);
      await sleep(Math.max(2_000, Math.min(60_000, retryAfterSec * 1_000)));
      continue;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`API ${method} ${pathname} failed (${res.status}): ${JSON.stringify(body).slice(0, 300)}`);
    }
    return body;
  }
  throw new Error(`API ${method} ${pathname} exhausted rate-limit retries`);
}

async function pollJob(apiUrl, jobId) {
  const terminal = new Set(['succeeded', 'failed', 'blocked', 'cancelled']);
  const deadline = Date.now() + pollTimeoutMs;
  while (Date.now() < deadline) {
    const job = await apiRequest(apiUrl, `/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}`);
    const status = String(job?.status ?? 'unknown');
    if (terminal.has(status)) return { job, timedOut: false };
    await sleep(pollIntervalMs);
  }
  return { job: null, timedOut: true };
}

async function extractActualExecutionMode(apiUrl, jobId) {
  try {
    const page = await apiRequest(apiUrl, `/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}/events?after=0&limit=50`);
    const events = Array.isArray(page?.events) ? page.events : [];
    const designStart = events.find((e) => e?.type === 'stage.started' && e?.stage === 'design');
    const mode = designStart?.payload?.mode;
    return typeof mode === 'string' ? mode : null;
  } catch {
    return null;
  }
}

const runs = [];
for (const entry of plan) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const idempotencyKey = `bench-${entry.cohort}-${entry.caseId}-${entry.repeatIndex}-${randomUUID().slice(0, 8)}`;
  let record;
  try {
    const created = await apiRequest(entry.apiUrl, '/api/v1/app-factory/creations', {
      method: 'POST',
      body: JSON.stringify({
        requirement: entry.requirement,
        idempotencyKey,
      }),
    });
    const jobId = created?.jobId;
    if (!jobId) throw new Error(`Missing jobId in creation response: ${JSON.stringify(created)}`);
    const { job: finalJob, timedOut } = await pollJob(entry.apiUrl, jobId);
    const actualExecutionMode = await extractActualExecutionMode(entry.apiUrl, jobId);
    const status = timedOut ? 'poll_timeout' : String(finalJob?.status ?? 'unknown');
    record = {
      ...entry,
      idempotencyKey,
      creationId: created?.creationId ?? null,
      jobId,
      status,
      actualExecutionMode,
      modeMatched: actualExecutionMode ? actualExecutionMode === entry.expectedExecutionMode : null,
      usage: finalJob?.usage ?? null,
      error: timedOut ? { code: 'poll_timeout', message: `Exceeded ${pollTimeoutMs}ms poll deadline` } : (finalJob?.error ?? null),
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
    };
  } catch (error) {
    record = {
      ...entry,
      idempotencyKey,
      creationId: null,
      jobId: null,
      status: 'error',
      actualExecutionMode: null,
      modeMatched: null,
      error: error instanceof Error ? error.message : String(error),
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
    };
  }
  runs.push(record);
  if (jsonlPath) {
    await appendFile(jsonlPath, JSON.stringify(record) + '\n', 'utf8');
  }
}

const report = {
  mode: smokeMode ? 'live-smoke' : 'live',
  harnessGitCommit,
  generatedAt: new Date().toISOString(),
  totalRuns: runs.length,
  succeeded: runs.filter((r) => r.status === 'succeeded').length,
  modeMismatches: runs.filter((r) => r.modeMatched === false).length,
  runs,
};

if (outputPath) {
  await writeFile(outputPath, JSON.stringify(report, null, 2), 'utf8');
}
console.log(JSON.stringify(report, null, 2));
