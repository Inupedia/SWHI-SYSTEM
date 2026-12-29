import { randomUUID } from 'node:crypto';
import type { AiActorProofHeaders, QueryableDb } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAgentToolStep,
  AiAudienceScope,
  AiCallerId,
  AiChatMessage,
  AiCollabTaskBoardPayload,
  AiEvidenceReceipt,
  AiTeamPendingQuestion,
  AiTeamRunResponse,
  AiTeamRunStatus,
  AiTeamTaskBoardItem,
  AiTeamTaskStatus,
  AiToolRichOutput,
  AiUsageCounters,
} from '@swhi/system-contracts';
import type { LockedTeamRosterMap } from './roster-lock.js';

export interface TeamRunRow {
  id: string;
  conversation_id: string;
  caller_app_id: AiCallerId;
  actor_user_id: string;
  actor_login: string | null;
  coordinator_agent_slug: string;
  participant_agent_slugs: string[];
  goal: string;
  status: AiTeamRunStatus;
  audience_scope: AiAudienceScope;
  root_mcp_run_id: string | null;
  card_message_id: string | null;
  synthesis_markdown: string | null;
  pending_question: AiTeamPendingQuestion | null;
  pending_plan_token: string | null;
  error_message: string | null;
  usage: AiUsageCounters;
  actor_proof?: AiActorProofHeaders | null;
  locked_roster?: LockedTeamRosterMap | null;
  base_messages?: AiChatMessage[] | null;
  active_context?: AiActiveWorkspaceContext | null;
  lease_owner?: string | null;
  lease_expires_at?: Date | string | null;
  version: number;
  deadline_at: Date | string;
}

export interface TeamTaskRow {
  id: string;
  team_run_id: string;
  task_key: string;
  sort_order: number;
  title: string;
  instruction: string;
  assigned_agent_slug: string;
  assigned_agent_name: string;
  depends_on_keys: string[];
  status: AiTeamTaskStatus;
  summary: string | null;
  result_markdown: string | null;
  child_mcp_run_id: string | null;
  steps: AiAgentToolStep[];
  outputs: AiToolRichOutput[];
  evidence: AiEvidenceReceipt[];
  plan_token: string | null;
  question_prompt: string | null;
  human_answer: string | null;
  answered_by_user_id?: string | null;
  answered_by_login?: string | null;
  version: number;
  lease_expires_at: Date | string | null;
}

export interface PlannedTeamTaskInput {
  taskKey: string;
  title: string;
  instruction: string;
  assignedAgentSlug: string;
  assignedAgentName: string;
  dependsOnKeys: string[];
}

export async function createTeamRunWithTasks(
  db: QueryableDb,
  params: {
    conversationId: string;
    cardMessageId?: string;
    callerAppId: AiCallerId;
    actorUserId: string;
    actorLogin?: string;
    actorProof?: AiActorProofHeaders;
    lockedRoster?: LockedTeamRosterMap;
    baseMessages?: readonly AiChatMessage[];
    activeContext?: AiActiveWorkspaceContext | null;
    coordinatorAgentSlug: string;
    participantAgentSlugs: string[];
    goal: string;
    audienceScope: AiAudienceScope;
    deadlineAt: Date;
    tasks: readonly PlannedTeamTaskInput[];
  }
): Promise<{ run: TeamRunRow; tasks: TeamTaskRow[] }> {
  const teamRunId = randomUUID();
  const initialUsage: AiUsageCounters = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };

  await db.query(
    `INSERT INTO ai_team_runs (
       id, conversation_id, caller_app_id, actor_user_id, actor_login,
       coordinator_agent_slug, participant_agent_slugs, goal, status,
       audience_scope, card_message_id, usage, actor_proof, locked_roster,
       base_messages, active_context, version, deadline_at
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7::jsonb, $8, 'running',
       $9::jsonb, $10, $11::jsonb, $12::jsonb, $13::jsonb,
       $14::jsonb, $15::jsonb, 1, $16
     )`,
    [
      teamRunId,
      params.conversationId,
      params.callerAppId,
      params.actorUserId,
      params.actorLogin ?? null,
      params.coordinatorAgentSlug,
      JSON.stringify(params.participantAgentSlugs),
      params.goal.slice(0, 2000),
      JSON.stringify(params.audienceScope),
      params.cardMessageId ?? null,
      JSON.stringify(initialUsage),
      params.actorProof ? JSON.stringify(params.actorProof) : null,
      params.lockedRoster ? JSON.stringify(params.lockedRoster) : null,
      JSON.stringify((params.baseMessages ?? []).slice(-12)),
      params.activeContext ? JSON.stringify(params.activeContext) : null,
      params.deadlineAt,
    ]
  );

  for (let i = 0; i < params.tasks.length; i += 1) {
    const t = params.tasks[i]!;
    await db.query(
      `INSERT INTO ai_team_tasks (
         id, team_run_id, task_key, sort_order, title, instruction,
         assigned_agent_slug, assigned_agent_name, depends_on_keys, status, version
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 'pending', 1)`,
      [
        randomUUID(),
        teamRunId,
        t.taskKey,
        i,
        t.title.slice(0, 160),
        t.instruction.slice(0, 4000),
        t.assignedAgentSlug,
        t.assignedAgentName.slice(0, 80),
        JSON.stringify(t.dependsOnKeys),
      ]
    );
  }

  const loaded = await getTeamRunWithTasks(db, teamRunId);
  return loaded!;
}

export async function getTeamRunWithTasks(
  db: QueryableDb,
  teamRunId: string
): Promise<{ run: TeamRunRow; tasks: TeamTaskRow[] } | null> {
  const runRes = await db.query<TeamRunRow>(
    `SELECT * FROM ai_team_runs WHERE id = $1`,
    [teamRunId]
  );
  const run = runRes.rows[0];
  if (!run) return null;
  const tasksRes = await db.query<TeamTaskRow>(
    `SELECT * FROM ai_team_tasks WHERE team_run_id = $1 ORDER BY sort_order ASC`,
    [teamRunId]
  );
  return { run, tasks: tasksRes.rows };
}

export async function claimTeamRunExecutionLease(
  db: QueryableDb,
  teamRunId: string,
  leaseOwner: string,
  leaseDurationMs = 90_000
): Promise<boolean> {
  const leaseExpiresAt = new Date(Date.now() + leaseDurationMs);
  const res = await db.query(
    `UPDATE ai_team_runs
     SET lease_owner = $2,
         lease_expires_at = $3,
         updated_at = now()
     WHERE id = $1
       AND status = 'running'
       AND (lease_expires_at IS NULL OR lease_expires_at < now() OR lease_owner = $2)`,
    [teamRunId, leaseOwner, leaseExpiresAt]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function renewRunningTeamWaveLeases(
  db: QueryableDb,
  teamRunId: string,
  leaseOwner: string,
  runLeaseMs = 90_000,
  taskLeaseMs = 120_000
): Promise<boolean> {
  const stillOwned = await claimTeamRunExecutionLease(db, teamRunId, leaseOwner, runLeaseMs);
  if (!stillOwned) return false;
  await db.query(
    `UPDATE ai_team_tasks
     SET lease_expires_at = $2,
         updated_at = now()
     WHERE team_run_id = $1
       AND status = 'running'`,
    [teamRunId, new Date(Date.now() + taskLeaseMs)]
  );
  return true;
}

export async function releaseTeamRunExecutionLease(
  db: QueryableDb,
  teamRunId: string,
  leaseOwner: string
): Promise<void> {
  await db.query(
    `UPDATE ai_team_runs
     SET lease_owner = NULL,
         lease_expires_at = NULL,
         updated_at = now()
     WHERE id = $1 AND lease_owner = $2`,
    [teamRunId, leaseOwner]
  );
}

export async function listRecoverableRunningTeamRunIds(
  db: QueryableDb,
  limit = 8
): Promise<string[]> {
  const res = await db.query<{ id: string }>(
    `SELECT id
     FROM ai_team_runs
     WHERE status = 'running'
       AND deadline_at > now()
       AND (lease_expires_at IS NULL OR lease_expires_at < now())
     ORDER BY updated_at ASC
     LIMIT $1`,
    [limit]
  );
  return res.rows.map((r) => r.id);
}

export async function updateTeamRunActorProof(
  db: QueryableDb,
  teamRunId: string,
  actorProof: AiActorProofHeaders
): Promise<void> {
  await db.query(
    `UPDATE ai_team_runs
     SET actor_proof = $2::jsonb,
         updated_at = now()
     WHERE id = $1`,
    [teamRunId, JSON.stringify(actorProof)]
  );
}

export async function releaseExpiredRunningTeamTasks(
  db: QueryableDb,
  teamRunId: string
): Promise<number> {
  const res = await db.query(
    `UPDATE ai_team_tasks
     SET status = 'pending',
         lease_expires_at = NULL,
         version = version + 1,
         updated_at = now()
     WHERE team_run_id = $1
       AND status = 'running'
       AND lease_expires_at IS NOT NULL
       AND lease_expires_at < now()`,
    [teamRunId]
  );
  return res.rowCount ?? 0;
}

export async function claimReadyTeamTask(
  db: QueryableDb,
  taskId: string,
  expectedVersion: number,
  leaseDurationMs = 120_000
): Promise<boolean> {
  const leaseExpiresAt = new Date(Date.now() + leaseDurationMs);
  const res = await db.query(
    `UPDATE ai_team_tasks
     SET status = 'running',
         lease_expires_at = $3,
         version = version + 1,
         updated_at = now()
     WHERE id = $1 AND version = $2 AND status = 'pending'`,
    [taskId, expectedVersion, leaseExpiresAt]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function updateTeamTaskOutcome(
  db: QueryableDb,
  taskId: string,
  patch: {
    status: AiTeamTaskStatus;
    expectedStatus?: AiTeamTaskStatus;
    summary?: string | null;
    resultMarkdown?: string | null;
    steps?: readonly AiAgentToolStep[];
    outputs?: readonly AiToolRichOutput[];
    evidence?: readonly AiEvidenceReceipt[];
    planToken?: string | null;
    questionPrompt?: string | null;
    humanAnswer?: string | null;
    answeredByUserId?: string | null;
    answeredByLogin?: string | null;
  }
): Promise<void> {
  await db.query(
    `UPDATE ai_team_tasks
     SET status = $2,
         summary = COALESCE($3, summary),
         result_markdown = COALESCE($4, result_markdown),
         steps = COALESCE($5::jsonb, steps),
         outputs = COALESCE($6::jsonb, outputs),
         evidence = COALESCE($7::jsonb, evidence),
         plan_token = $8,
         question_prompt = $9,
         human_answer = COALESCE($10, human_answer),
         answered_by_user_id = COALESCE($11, answered_by_user_id),
         answered_by_login = COALESCE($12, answered_by_login),
         lease_expires_at = NULL,
         version = version + 1,
         updated_at = now()
     WHERE id = $1
       AND ($13::text IS NULL OR status = $13)`,
    [
      taskId,
      patch.status,
      patch.summary ?? null,
      patch.resultMarkdown ?? null,
      patch.steps ? JSON.stringify(patch.steps) : null,
      patch.outputs ? JSON.stringify(patch.outputs) : null,
      patch.evidence ? JSON.stringify(patch.evidence) : null,
      patch.planToken ?? null,
      patch.questionPrompt ?? null,
      patch.humanAnswer ?? null,
      patch.answeredByUserId ?? null,
      patch.answeredByLogin ?? null,
      patch.expectedStatus ?? null,
    ]
  );
}

export async function updateTeamRunState(
  db: QueryableDb,
  teamRunId: string,
  patch: {
    status: AiTeamRunStatus;
    synthesisMarkdown?: string | null;
    pendingQuestion?: AiTeamPendingQuestion | null;
    pendingPlanToken?: string | null;
    errorMessage?: string | null;
    usage?: AiUsageCounters;
  }
): Promise<void> {
  await db.query(
    `UPDATE ai_team_runs
     SET status = $2,
         synthesis_markdown = COALESCE($3, synthesis_markdown),
         pending_question = $4::jsonb,
         pending_plan_token = $5,
         error_message = $6,
         usage = COALESCE($7::jsonb, usage),
         version = version + 1,
         updated_at = now()
     WHERE id = $1`,
    [
      teamRunId,
      patch.status,
      patch.synthesisMarkdown ?? null,
      patch.pendingQuestion ? JSON.stringify(patch.pendingQuestion) : null,
      patch.pendingPlanToken ?? null,
      patch.errorMessage ?? null,
      patch.usage ? JSON.stringify(patch.usage) : null,
    ]
  );
}

export function buildCollabBoardPayload(
  run: TeamRunRow,
  tasks: readonly TeamTaskRow[],
  coordinatorAgentName: string
): AiCollabTaskBoardPayload {
  const boardTasks: AiTeamTaskBoardItem[] = tasks.map((t) => ({
    taskKey: t.task_key,
    title: t.title,
    assignedAgentSlug: t.assigned_agent_slug,
    assignedAgentName: t.assigned_agent_name,
    dependsOnKeys: Array.isArray(t.depends_on_keys) ? t.depends_on_keys : [],
    status: t.status,
    summary: t.summary ?? null,
    planToken: t.plan_token ?? null,
    questionPrompt: t.question_prompt ?? null,
    humanAnswer: t.human_answer ?? null,
    answeredByLogin: t.answered_by_login ?? null,
  }));

  return {
    teamRunId: run.id,
    coordinatorAgentSlug: run.coordinator_agent_slug,
    coordinatorAgentName,
    goal: run.goal.slice(0, 500),
    status: run.status,
    tasks: boardTasks,
    pendingQuestion: run.pending_question ?? null,
    pendingPlanToken: run.pending_plan_token ?? null,
    synthesisMarkdown: run.synthesis_markdown ?? null,
    errorMessage: run.error_message ?? null,
  };
}

export function buildTeamRunSnapshotResponse(params: {
  run: TeamRunRow;
  tasks: readonly TeamTaskRow[];
  coordinatorAgentName: string;
  model: string;
}): AiTeamRunResponse {
  const allSteps: AiAgentToolStep[] = [];
  const allOutputs: AiToolRichOutput[] = [];
  const allEvidence: AiEvidenceReceipt[] = [];
  for (const t of params.tasks) {
    for (const s of t.steps ?? []) if (allSteps.length < 16) allSteps.push(s);
    for (const o of t.outputs ?? []) if (allOutputs.length < 12) allOutputs.push(o);
    for (const e of t.evidence ?? []) if (allEvidence.length < 24) allEvidence.push(e);
  }
  return {
    teamRunId: params.run.id,
    status: params.run.status,
    model: params.model,
    board: buildCollabBoardPayload(params.run, params.tasks, params.coordinatorAgentName),
    steps: allSteps,
    outputs: allOutputs,
    ...(allEvidence.length > 0 ? { evidence: allEvidence } : {}),
    usage: params.run.usage ?? {
      modelCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    },
  };
}
