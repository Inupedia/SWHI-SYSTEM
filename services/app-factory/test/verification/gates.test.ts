import { describe, expect, it } from 'vitest';
import type { AcceptanceCriteria, RunnerCompletion, RunnerStageResult } from '@swhi/app-factory-contracts';
import { AcceptanceCriteriaSchema } from '@swhi/app-factory-contracts';
import { evaluateCompletion, type CompletionEvaluationInput } from '../../src/verification/gates.js';

const jobId = '11111111-1111-4111-8111-111111111111';
const requirementSha256 = 'a'.repeat(64);
const templateSha256 = 'b'.repeat(64);
const frozenCriteriaSha256 = 'c'.repeat(64);
const distSha256 = 'd'.repeat(64);
const timestamp = '2026-12-10T00:00:00.000Z';

function criteria(requirementHash = requirementSha256): AcceptanceCriteria {
  return AcceptanceCriteriaSchema.parse({
    schemaVersion: 2,
    jobId,
    requirementSha256: requirementHash,
    criteria: [{
      id: 'APP-01',
      statement: 'The requested action is available.',
      requirementRefs: ['REQ-01'],
      severity: 'major',
      verification: {
        kind: 'browser',
        steps: [{ action: 'expectVisible', target: { by: 'role', role: 'button', name: 'Save' } }],
      },
    }],
  });
}

function input(acceptanceCriteria: AcceptanceCriteria, overrides: Partial<CompletionEvaluationInput> = {}): CompletionEvaluationInput {
  return {
    jobId,
    appId: 'factory.generated.example',
    version: '1.0.0',
    attempt: 1,
    officialOrigin: 'https://example.swhi.local',
    requirementSha256,
    templateSha256,
    manifestFromDisk: null,
    manifestSha256FromDisk: '',
    distSha256,
    artifacts: [{ kind: 'acceptance_criteria', sha256: frozenCriteriaSha256 }],
    acceptanceCriteria,
    acceptanceCriteriaSha256: frozenCriteriaSha256,
    ...overrides,
  };
}

function completion(stages: RunnerStageResult[]): RunnerCompletion {
  return {
    jobId,
    status: 'succeeded',
    stages,
    artifacts: [],
    release: null,
    build: null,
    manifest: null,
    usage: { modelCalls: 0, inputTokens: 0, outputTokens: 0, subagents: 0 },
    error: null,
  } as unknown as RunnerCompletion;
}

describe('Acceptance criteria v2 contract', () => {
  it('rejects a criterion that performs actions without an assertion', () => {
    expect(() => AcceptanceCriteriaSchema.parse({
      schemaVersion: 2,
      jobId,
      requirementSha256,
      criteria: [{
        id: 'APP-01',
        statement: 'The user can submit the form.',
        requirementRefs: ['REQ-01'],
        severity: 'blocker',
        verification: {
          kind: 'browser',
          steps: [
            { action: 'fill', target: { by: 'testId', value: 'name' }, value: 'Milk' },
            { action: 'click', target: { by: 'role', role: 'button', name: 'Save' } },
          ],
        },
      }],
    })).toThrow(/at least one assertion/);
  });

  it('accepts exact and numeric assertions for business results', () => {
    const parsed = AcceptanceCriteriaSchema.parse({
      schemaVersion: 2,
      jobId,
      requirementSha256,
      criteria: [{
        id: 'APP-02',
        statement: 'The total equals the sum of the items.',
        requirementRefs: ['REQ-01'],
        severity: 'blocker',
        verification: {
          kind: 'browser',
          steps: [
            { action: 'expectEqual', target: { by: 'testId', value: 'total' }, value: '14' },
            { action: 'expectNumber', target: { by: 'testId', value: 'total' }, value: 14, tolerance: 0.01 },
          ],
        },
      }],
    });
    expect(parsed.criteria[0]!.verification.steps).toHaveLength(2);
  });
});

describe('App Factory completion evidence binding', () => {
  it('rejects a frozen criteria artifact bound to a different requirement hash', () => {
    const frozen = criteria('e'.repeat(64));
    const designReview = {
      schemaVersion: 1,
      jobId,
      stage: 'design',
      attempt: 1,
      producer: 'dsh-reviewer',
      startedAt: timestamp,
      finishedAt: timestamp,
      inputs: {
        requirementSha256,
        templateSha256,
        sourceSha256: null,
        manifestSha256: null,
        artifactSha256: null,
      },
      gates: [{ id: 'REQ-01', status: 'pass' }],
      decision: 'pass',
      artifacts: [],
      reviewer: {
        kind: 'design',
        sessionId: 'reviewer-session-1',
        parentSessionId: null,
        independent: true,
        model: 'test-model',
      },
      findings: [],
      supplementalCriteria: [],
    };
    const designStage = {
      stage: 'design',
      decision: 'pass',
      gates: [{ id: 'DESIGN-REVIEW', status: 'pass' }],
      evidence: [],
      artifacts: [],
      reports: { designReview, frozenCriteriaSha256 },
      attempts: 1,
      reworkReasons: [],
    } as unknown as RunnerStageResult;

    const evaluation = evaluateCompletion(completion([designStage]), input(frozen));

    expect(evaluation.decision).toBe('rejected');
    expect(evaluation.reasons).toContain('冻结验收标准需求摘要与服务端不一致');
  });

  it('rejects Chromium and WebKit QA reports that do not bind to the trusted dist digest', () => {
    const frozen = criteria();
    const makeReport = (engine: 'chromium' | 'webkit') => ({
      schemaVersion: 1,
      engine,
      browserVersion: 'test',
      viewport: { width: 960, height: 680, deviceScaleFactor: 1 },
      origin: 'http://127.0.0.1:43121/',
      version: '1.0.0',
      artifactSha256: 'f'.repeat(64),
      startedAt: timestamp,
      finishedAt: timestamp,
      results: [{ id: 'APP-01', title: 'Requested action', status: 'pass', durationMs: 1, detail: '' }],
      passed: 1,
      failed: 0,
      skipped: 0,
      screenshots: [],
    });
    const shipStage = {
      stage: 'ship',
      decision: 'pass',
      gates: [],
      evidence: [],
      artifacts: [],
      reports: { qaReports: [makeReport('chromium'), makeReport('webkit')] },
      attempts: 1,
      reworkReasons: [],
    } as unknown as RunnerStageResult;

    const evaluation = evaluateCompletion(completion([shipStage]), input(frozen));

    expect(evaluation.decision).toBe('rejected');
    expect(evaluation.reasons).toContain('chromium QA 报告未绑定可信 dist 摘要');
    expect(evaluation.reasons).toContain('webkit QA 报告未绑定可信 dist 摘要');
  });
});

describe('App Factory fail-closed release verification', () => {
  it.each(['failed', 'blocked', 'cancelled'] as const)('rejects a %s completion even when its reports claim success', (status) => {
    const result = evaluateCompletion({ ...completion([]), status }, input(criteria()));
    expect(result.decision).toBe('rejected');
    expect(result.reasons).toContain(`Runner 最终状态不是 succeeded：${status}`);
  });

  it('rejects contradictory duplicate gate IDs and unpassed extra gates', () => {
    const stage = {
      stage: 'design', decision: 'pass',
      gates: [{ id: 'AF-05', status: 'fail' }, { id: 'AF-05', status: 'pass' }, { id: 'EXTRA', status: 'blocked' }],
      evidence: [], artifacts: [], reports: {}, attempts: 1, reworkReasons: [],
    } as unknown as RunnerStageResult;
    const result = evaluateCompletion(completion([stage]), input(criteria()));
    expect(result.reasons).toContain('design 阶段含重复门禁 ID');
    expect(result.reasons).toContain('design 阶段门禁 EXTRA 未通过（blocked）');
  });

  it('reports the failing Ship gate before the generic Runner status', () => {
    const ship = {
      stage: 'ship', decision: 'fail',
      gates: [{ id: 'SHIP-EVIDENCE', status: 'fail', detail: 'Ship 未加载全部必需技能' }],
      evidence: [], artifacts: [], reports: {}, attempts: 1, reworkReasons: [],
    } as unknown as RunnerStageResult;
    const result = evaluateCompletion({ ...completion([ship]), status: 'failed' }, input(criteria()));
    expect(result.decision).toBe('rejected');
    expect(result.reasons.indexOf('ship 阶段门禁 SHIP-EVIDENCE 未通过（fail）：Ship 未加载全部必需技能'))
      .toBeLessThan(result.reasons.indexOf('Runner 最终状态不是 succeeded：failed'));
    expect(result.reasons).toContain('ship 阶段门禁 SHIP-EVIDENCE 未通过（fail）：Ship 未加载全部必需技能');
  });

  it('requires the fixed system matrix in each browser report in addition to dynamic cases', () => {
    const makeReport = (engine: 'chromium' | 'webkit') => ({
      schemaVersion: 1, engine, browserVersion: 'test',
      viewport: { width: 960, height: 680, deviceScaleFactor: 1 },
      origin: 'http://127.0.0.1:43121/', version: '1.0.0', artifactSha256: distSha256,
      startedAt: timestamp, finishedAt: timestamp,
      results: [{ id: 'APP-01', title: 'Requested action', status: 'pass', durationMs: 1, detail: '' }],
      passed: 1, failed: 0, skipped: 0, screenshots: [],
    });
    const stage = {
      stage: 'ship', decision: 'pass', gates: [], evidence: [], artifacts: [],
      reports: { qaReports: [makeReport('chromium'), makeReport('webkit')] }, attempts: 1, reworkReasons: [],
    } as unknown as RunnerStageResult;
    const result = evaluateCompletion(completion([stage]), input(criteria()));
    expect(result.reasons).toContain('chromium 验收项 SYS-01 未通过');
    expect(result.reasons).toContain('webkit 验收项 SYS-06 未通过');
    expect(result.reasons).toContain('webkit 验收项 SDK-01 未通过');
  });
});
