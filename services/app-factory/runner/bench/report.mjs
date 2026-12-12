import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
const aggregateMode = args.includes('--aggregate');
const files = args.filter((arg) => !arg.startsWith('--'));

if (files.length === 0) {
  throw new Error('Usage: node bench/report.mjs [--aggregate] <checkpoint.jsonl> [...]');
}

const perRun = [];

for (const file of files) {
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  const summary = {
    file,
    attempts: 0,
    requests: 0,
    missingUsage: 0,
    retries: 0,
    tokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    tools: 0,
    repairs: 0,
    handoffs: 0,
    manualInterventions: 0,
    cacheRead: 0,
    cacheWrite: 0,
    reportedCost: 0,
    totalMs: 0,
    stageMs: {},
    byModel: Object.create(null),
    status: 'incomplete',
    mode: 'standard',
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.kind === 'start') {
      summary.attempts++;
      if (event.resume) summary.manualInterventions++;
      summary.requirementSha256 = event.requirementSha256;
      summary.status = 'incomplete';
      delete summary.code;
    }
    if (event.mode) summary.mode = event.mode;
    if (event.kind === 'request') {
      summary.requests++;
      if (!event.usageReported) summary.missingUsage++;
      summary.tokens += event.totalTokens ?? 0;
      summary.inputTokens += event.inputTokens ?? 0;
      summary.outputTokens += event.outputTokens ?? 0;
      for (const key of ['cacheRead', 'cacheWrite', 'reportedCost']) {
        if (event[key] == null) summary[key] = null;
        else if (summary[key] !== null) summary[key] += event[key];
      }
      const model = summary.byModel[event.model] ?? { requests: 0, tokens: 0 };
      model.requests++;
      model.tokens += event.totalTokens ?? 0;
      summary.byModel[event.model] = model;
    }
    if (event.kind === 'stage') {
      summary.stageMs[event.stage] = (summary.stageMs[event.stage] ?? 0) + event.elapsedMs;
      summary.totalMs += event.elapsedMs;
    }
    if (event.kind === 'tool') summary.tools++;
    if (event.kind === 'retry') summary.retries++;
    if (event.kind === 'repair') summary.repairs++;
    if (event.kind === 'handoff') summary.handoffs++;
    if (event.kind === 'completion') {
      summary.status = event.status;
      summary.code = event.code;
    }
  }
  if (!summary.requests) summary.cacheRead = summary.cacheWrite = summary.reportedCost = null;
  perRun.push(summary);
  if (!aggregateMode) console.log(JSON.stringify(summary));
}

if (aggregateMode) {
  const byMode = Object.create(null);
  for (const run of perRun) {
    const group = byMode[run.mode] ?? {
      mode: run.mode,
      runs: 0,
      succeeded: 0,
      failed: 0,
      totalTokens: 0,
      totalRequests: 0,
      totalRepairs: 0,
      totalManualInterventions: 0,
      totalMs: 0,
      totalReportedCost: 0,
      hasCost: true,
    };
    group.runs += 1;
    if (run.status === 'succeeded') group.succeeded += 1;
    else group.failed += 1;
    group.totalTokens += run.tokens;
    group.totalRequests += run.requests;
    group.totalRepairs += run.repairs;
    group.totalManualInterventions += run.manualInterventions;
    group.totalMs += run.totalMs;
    if (run.reportedCost == null) group.hasCost = false;
    else group.totalReportedCost += run.reportedCost;
    byMode[run.mode] = group;
  }

  const cohorts = Object.values(byMode).map((g) => ({
    mode: g.mode,
    runs: g.runs,
    successRate: Number((g.succeeded / g.runs).toFixed(4)),
    avgRequests: Number((g.totalRequests / g.runs).toFixed(2)),
    avgTokens: Math.round(g.totalTokens / g.runs),
    tokensPerSuccess: g.succeeded > 0 ? Math.round(g.totalTokens / g.succeeded) : null,
    costPerSuccess: g.hasCost && g.succeeded > 0 ? Number((g.totalReportedCost / g.succeeded).toFixed(6)) : null,
    avgDurationMs: Math.round(g.totalMs / g.runs),
    avgRepairs: Number((g.totalRepairs / g.runs).toFixed(2)),
    avgManualInterventions: Number((g.totalManualInterventions / g.runs).toFixed(2)),
  }));
  console.log(JSON.stringify({ cohorts, runs: perRun }, null, 2));
}
