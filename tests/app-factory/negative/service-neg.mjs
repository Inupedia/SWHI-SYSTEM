import fs from 'node:fs';
import { evaluateCompletion } from '../../../services/app-factory/dist/verification/gates.js';

const completion = JSON.parse(fs.readFileSync('.factory-dev/completion-refine.json', 'utf8'));
const qa = completion.stages.find((stage) => stage.stage === 'ship').reports.qaReports[0];
const cal01 = qa.results.find((result) => result.id === 'CAL-01');
cal01.status = 'fail';
cal01.detail = 'NEG-03 injected wrong result';
qa.passed = qa.results.filter((result) => result.status === 'pass').length;
qa.failed = qa.results.filter((result) => result.status === 'fail').length;
const release = completion.release;
const evaluation = evaluateCompletion(completion, {
  jobId: completion.jobId,
  appId: release.appId,
  version: release.version,
  officialOrigin: release.origin,
  requirementSha256: '',
  templateSha256: '',
  manifestFromDisk: completion.manifest,
  manifestSha256FromDisk: release.manifestSha256,
  distSha256: release.artifactSha256,
  artifacts: completion.artifacts.map((artifact) => ({ kind: artifact.kind, sha256: artifact.sha256 })),
});
const ok =
  evaluation.decision === 'rejected' &&
  evaluation.reasons.some((reason) => reason.includes('CAL-01') || reason.includes('QA'));
console.log(JSON.stringify({ ok, decision: evaluation.decision, reasons: evaluation.reasons.slice(0, 6) }, null, 2));
if (!ok) process.exit(1);
