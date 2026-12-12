import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

if (!process.argv[2]) throw new Error('Usage: node bench/report.mjs <checkpoint.jsonl> [...]');
for (const file of process.argv.slice(2)) {
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  const summary = {
    attempts: 0, requests: 0, missingUsage: 0, retries: 0, tokens: 0, tools: 0, repairs: 0, handoffs: 0,
    cacheRead: 0, cacheWrite: 0, reportedCost: 0,
    stageMs: {}, byModel: Object.create(null), status: 'incomplete',
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.kind === 'start') {
      summary.attempts++;
      summary.requirementSha256 = event.requirementSha256;
      summary.status = 'incomplete';
      delete summary.code;
    }
    summary.mode = event.mode;
    if (event.kind === 'request') {
      summary.requests++;
      if (!event.usageReported) summary.missingUsage++;
      summary.tokens += event.totalTokens;
      for (const key of ['cacheRead', 'cacheWrite', 'reportedCost']) {
        if (event[key] == null) summary[key] = null;
        else if (summary[key] !== null) summary[key] += event[key];
      }
      const model = summary.byModel[event.model] ?? { requests: 0, tokens: 0 };
      model.requests++;
      model.tokens += event.totalTokens;
      summary.byModel[event.model] = model;
    }
    if (event.kind === 'stage') summary.stageMs[event.stage] = (summary.stageMs[event.stage] ?? 0) + event.elapsedMs;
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
  console.log(JSON.stringify(summary));
}
