/**
 * End-to-end App Factory benchmark harness.
 *
 * Defines the three standard enterprise benchmark applications across
 * execution cohorts (baseline, direct, standard, coordinator) and N repeats.
 *
 * Usage:
 *   node bench/run-benchmark.mjs --dry-run
 *   FACTORY_API_URL=http://127.0.0.1:3004 FACTORY_SESSION_COOKIE=... node bench/run-benchmark.mjs --repeats 5
 */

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
  { id: 'A-baseline', label: 'Baseline (Previous Factory)', coordinatorEnabled: false },
  { id: 'B-direct', label: 'Direct Mode', coordinatorEnabled: false },
  { id: 'C-standard', label: 'Standard Mode', coordinatorEnabled: false },
  { id: 'D-coordinator', label: 'Coordinator Mode (Artifact Workers)', coordinatorEnabled: true },
];

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const repeatsIdx = args.indexOf('--repeats');
const repeats = repeatsIdx >= 0 ? Math.max(1, Number(args[repeatsIdx + 1] ?? 5)) : 5;

const plan = EXPERIMENT_COHORTS.flatMap((cohort) =>
  BENCHMARK_CASES.flatMap((item) =>
    Array.from({ length: repeats }, (_, runIndex) => ({
      cohort: cohort.id,
      coordinatorEnabled: cohort.coordinatorEnabled,
      caseId: item.id,
      run: runIndex + 1,
      requirement: item.requirement,
    }))
  )
);

if (dryRun || !process.env.FACTORY_API_URL) {
  console.log(
    JSON.stringify(
      {
        mode: 'dry-run',
        cohorts: EXPERIMENT_COHORTS.length,
        cases: BENCHMARK_CASES.length,
        repeats,
        totalRuns: plan.length,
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
        sampleRun: plan[0],
      },
      null,
      2
    )
  );
  process.exit(0);
}

console.error(
  'Live execution requires authenticated Factory API session and runner cohort toggles. ' +
    'Run each cohort with FACTORY_DSH_COORDINATOR_ENABLED=false/true and aggregate checkpoint *.jsonl files with: ' +
    'node bench/report.mjs --aggregate <checkpoints/*.jsonl>'
);
process.exit(1);
