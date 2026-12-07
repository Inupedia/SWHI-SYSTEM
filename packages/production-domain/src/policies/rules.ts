import type { DispatchTask } from '../entities/dispatch.js';
import type { ReviewOpinion, TaskExecutionStatus } from '../entities/execution.js';
import type { PlanNode } from '../entities/planning.js';
import type { ManualWorkloadVerdict, PersonWorkloadRecord } from '../entities/workload.js';

export const WBS_MAX_DEPTH = 3;

export interface ValidationIssue {
  code: string;
  message: string;
  targetId?: string;
}

/**
 * P02 / P05: Leaf task completion rate strictly excludes terminated leaf tasks and
 * returns `null` when denominator is 0 ("无任务"). Never conflated with physical progress.
 */
export function computeTaskCompletionRate(input: {
  activeLeafTaskCount: number;
  completedLeafTaskCount: number;
}): { ratio: number | null; label: string } {
  if (input.activeLeafTaskCount <= 0) {
    return { ratio: null, label: '无任务' };
  }
  const clamped = Math.min(input.completedLeafTaskCount, input.activeLeafTaskCount);
  const ratio = Math.round((clamped / input.activeLeafTaskCount) * 100);
  return { ratio, label: `${ratio}% (${clamped}/${input.activeLeafTaskCount})` };
}

/**
 * P09: Computes deterministic WBS numbering (`1`, `1.1`, `1.1.1`) and depth (1..3)
 * from the single `PlanNode[]` model shared by Table and Gantt views.
 */
export function buildWbsDisplayList(nodes: readonly PlanNode[]): Array<{
  node: PlanNode;
  wbsCode: string;
  depth: number;
  hasChildren: boolean;
}> {
  const byParent = new Map<string | null, PlanNode[]>();
  for (const n of nodes) {
    const list = byParent.get(n.parentId) ?? [];
    list.push(n);
    byParent.set(n.parentId, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  const out: Array<{ node: PlanNode; wbsCode: string; depth: number; hasChildren: boolean }> = [];
  const visited = new Set<string>();

  const walk = (parentId: string | null, prefix: string, depth: number) => {
    const children = byParent.get(parentId) ?? [];
    children.forEach((child, idx) => {
      if (visited.has(child.id)) return;
      visited.add(child.id);
      const code = prefix ? `${prefix}.${idx + 1}` : `${idx + 1}`;
      const grandChildren = byParent.get(child.id) ?? [];
      out.push({ node: child, wbsCode: code, depth, hasChildren: grandChildren.length > 0 });
      walk(child.id, code, depth + 1);
    });
  };

  walk(null, '', 1);
  return out;
}

/**
 * P09: Rolls up parent start/end dates from children (`min start`, `max end`)
 * without mutating the caller's array.
 */
export function rollUpWbsParentDates(nodes: readonly PlanNode[]): PlanNode[] {
  const map = new Map(nodes.map((n) => [n.id, { ...n }]));
  const childrenByParent = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parentId) {
      const list = childrenByParent.get(n.parentId) ?? [];
      list.push(n.id);
      childrenByParent.set(n.parentId, list);
    }
  }

  const memo = new Set<string>();
  const resolveRange = (id: string): { start: string; end: string } => {
    const node = map.get(id)!;
    if (memo.has(id)) return { start: node.startDate, end: node.endDate };
    memo.add(id);

    const children = childrenByParent.get(id) ?? [];
    if (children.length === 0) {
      return { start: node.startDate, end: node.endDate };
    }

    let minStart = '';
    let maxEnd = '';
    for (const cid of children) {
      const r = resolveRange(cid);
      if (!minStart || r.start < minStart) minStart = r.start;
      if (!maxEnd || r.end > maxEnd) maxEnd = r.end;
    }
    node.startDate = minStart;
    node.endDate = maxEnd;
    return { start: minStart, end: maxEnd };
  };

  for (const n of nodes) {
    resolveRange(n.id);
  }
  return nodes.map((n) => map.get(n.id)!);
}

/**
 * P09: Hard WBS tree validation fixing legacy drift:
 *  - Enforces MAX_DEPTH = 3
 *  - Milestones must have startDate === endDate and zero children
 *  - Valid date ordering (startDate <= endDate)
 *  - Acyclic FS dependencies with predecessor.endDate <= handoffDate <= node.startDate
 */
export function validateWbsTree(nodes: readonly PlanNode[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const display = buildWbsDisplayList(nodes);

  for (const { node, depth, hasChildren } of display) {
    if (depth > WBS_MAX_DEPTH) {
      issues.push({
        code: 'WBS_DEPTH_EXCEEDED',
        targetId: node.id,
        message: `节点「${node.title}」超过 WBS 最大 ${WBS_MAX_DEPTH} 级层级限制`,
      });
    }
    if (node.startDate > node.endDate) {
      issues.push({
        code: 'INVALID_DATE_RANGE',
        targetId: node.id,
        message: `节点「${node.title}」开始日期晚于结束日期`,
      });
    }
    if (node.isMilestone) {
      if (node.startDate !== node.endDate) {
        issues.push({
          code: 'MILESTONE_SPAN_INVALID',
          targetId: node.id,
          message: `里程碑「${node.title}」必须保持起止日期一致`,
        });
      }
      if (hasChildren) {
        issues.push({
          code: 'MILESTONE_HAS_CHILDREN',
          targetId: node.id,
          message: `里程碑「${node.title}」不允许包含子节点`,
        });
      }
    }
    for (const dep of node.dependencies) {
      const pred = byId.get(dep.predecessorId);
      if (!pred) {
        issues.push({
          code: 'MISSING_PREDECESSOR',
          targetId: node.id,
          message: `节点「${node.title}」引用的前置节点不存在`,
        });
        continue;
      }
      if (dep.predecessorId === node.id) {
        issues.push({
          code: 'DEPENDENCY_CYCLE',
          targetId: node.id,
          message: `节点「${node.title}」存在自循环前置依赖`,
        });
        continue;
      }
      if (pred.endDate > dep.handoffDate || dep.handoffDate > node.startDate) {
        issues.push({
          code: 'FS_HANDOFF_VIOLATION',
          targetId: node.id,
          message: `节点「${node.title}」FS 提资日须满足 前置结束(${pred.endDate}) ≤ 提资日(${dep.handoffDate}) ≤ 本节点开始(${node.startDate})`,
        });
      }
    }
  }

  return issues;
}

/**
 * P11: Leaf task dispatch validation fixing legacy drifts:
 *  - Parent tasks aggregate only; only leaf tasks can be dispatched
 *  - Exactly 1 Primary each for 设计主办 / 校核主办 / 审查主办
 *  - All 3 Primaries must be distinct persons unless `allowDualPrimaryException` is explicitly true
 *  - QA primaries (校核主办 / 审查主办) require valid `qualificationRef`
 *  - `estimatedDays` must match `sum(assignments.plannedDays)`
 *  - Must pass fresh P12 workload check (`checkedArrangementRevision === arrangementRevision` and status === '核对可安排')
 */
export function validateDispatchTask(
  task: DispatchTask,
  hasChildren: boolean
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (hasChildren) {
    issues.push({
      code: 'PARENT_TASK_NOT_EXECUTABLE',
      targetId: task.id,
      message: '父级汇总任务仅用于层级归集，不可直接派工执行',
    });
    return issues;
  }

  const primaries = {
    design: task.assignments.filter((a) => a.role === '设计主办'),
    checker: task.assignments.filter((a) => a.role === '校核主办'),
    reviewer: task.assignments.filter((a) => a.role === '审查主办'),
  };

  if (primaries.design.length !== 1 || primaries.checker.length !== 1 || primaries.reviewer.length !== 1) {
    issues.push({
      code: 'PRIMARY_ROLES_INCOMPLETE',
      targetId: task.id,
      message: '叶任务必须且仅能指定 1 名设计主办、1 名校核主办、1 名审查主办',
    });
  } else if (!task.allowDualPrimaryException) {
    const ids = new Set([
      primaries.design[0]!.personId,
      primaries.checker[0]!.personId,
      primaries.reviewer[0]!.personId,
    ]);
    if (ids.size < 3) {
      issues.push({
        code: 'DUPLICATE_PRIMARY_PERSONS',
        targetId: task.id,
        message: '设计、校核、审查三主办必须由不同人员担任（未经签署质量例外禁止兼岗）',
      });
    }
  }

  for (const qa of [...primaries.checker, ...primaries.reviewer]) {
    if (!qa.qualificationRef || qa.qualificationRef.trim().length === 0) {
      issues.push({
        code: 'MISSING_QA_QUALIFICATION',
        targetId: task.id,
        message: `${qa.role}「${qa.personName}」缺少有效校审资格编号`,
      });
    }
  }

  const sumDays = Number(
    task.assignments.reduce((acc, a) => acc + a.plannedDays, 0).toFixed(2)
  );
  if (Math.abs(sumDays - task.estimatedDays) > 0.01) {
    issues.push({
      code: 'ESTIMATED_DAYS_MISMATCH',
      targetId: task.id,
      message: `任务预计工日(${task.estimatedDays})必须等于成员分配工日之和(${sumDays})`,
    });
  }

  if (
    task.status !== '核对可安排' ||
    task.checkedArrangementRevision !== task.arrangementRevision
  ) {
    issues.push({
      code: 'WORKLOAD_CHECK_REQUIRED',
      targetId: task.id,
      message: '正式派工前须通过最新安排版本的 P12 跨项目负荷核对（可安排）',
    });
  }

  return issues;
}

/**
 * P12: Manual workload verification gate (TC015–TC016):
 *  - Strictly NO fabricated auto-utilization percentage
 *  - When external attendance is '未取得', approving '可安排' requires explicit
 *    manual availableDays (>= proposedDays), source, asOfDate, assignmentScopeComplete, coordinationNote
 *  - Unresolved active date overlap blocks '可安排'
 */
export function validateWorkloadVerdict(
  record: PersonWorkloadRecord,
  proposed: Pick<
    ManualWorkloadVerdict,
    'verdict' | 'availableDays' | 'source' | 'asOfDate' | 'assignmentScopeComplete' | 'coordinationNote'
  >
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (proposed.verdict === '需协调') {
    if (!proposed.coordinationNote.trim()) {
      issues.push({
        code: 'COORDINATION_NOTE_REQUIRED',
        message: '判定为「需协调」时必须填写冲突说明与协调建议',
      });
    }
    return issues;
  }

  if (proposed.verdict !== '可安排') return issues;

  const activeOverlap = record.allocations.some(
    (a) => a.state === '已派发执行中' && a.windowRelation === '时间重叠'
  );
  if (activeOverlap && !proposed.coordinationNote.trim()) {
    issues.push({
      code: 'UNRESOLVED_OVERLAP_CONFLICT',
      message: '存在与已派发任务的时间重叠，必须记录协调说明或改判「需协调」',
    });
  }

  if (record.externalAttendanceStatus === '未取得') {
    if (proposed.availableDays === null || proposed.availableDays <= 0) {
      issues.push({
        code: 'MANUAL_AVAILABLE_DAYS_REQUIRED',
        message: '外系统考勤/出差数据「未取得」，判定「可安排」前须人工登记可用工日（> 0）',
      });
    } else if (proposed.availableDays < record.proposedDays) {
      issues.push({
        code: 'INSUFFICIENT_AVAILABLE_DAYS',
        message: `人工登记可用工日(${proposed.availableDays})小于拟派工日(${record.proposedDays})，不可判定为可安排`,
      });
    }
    if (!proposed.source.trim() || !proposed.asOfDate.trim()) {
      issues.push({
        code: 'MANUAL_EVIDENCE_REQUIRED',
        message: '须填写人工核对信息来源与核对截止日期',
      });
    }
    if (!proposed.assignmentScopeComplete) {
      issues.push({
        code: 'SCOPE_CONFIRMATION_REQUIRED',
        message: '请确认已核对当前在手跨项目任务范围完整',
      });
    }
  }

  return issues;
}

export type ReviewAction =
  | 'checker_pass_no_opinion'
  | 'checker_return_with_opinions'
  | 'designer_submit_after_checker_rectification'
  | 'reviewer_reject'
  | 'designer_submit_after_reviewer_rectification'
  | 'reviewer_approve';

/**
 * P13: Quality review workflow transitions (TC020 & TC021):
 *  - Checker rectification goes DIRECTLY to `待审查` (never loops back to Checker)
 *  - Reviewer rejection returns to `审查修改中`, and rectification returns ONLY to `待审查`
 *  - Approving requires zero unresolved opinions
 */
export function resolveReviewTransition(
  currentStatus: TaskExecutionStatus,
  action: ReviewAction,
  opinions: readonly ReviewOpinion[]
): { ok: true; nextStatus: TaskExecutionStatus } | { ok: false; reason: string } {
  const openCheckerOpinions = opinions.filter(
    (o) => o.stage === '校核' && o.status === '待修改'
  );
  const openReviewerOpinions = opinions.filter(
    (o) => o.stage === '审查' && o.status === '待修改'
  );
  const unclosedOpinions = opinions.filter((o) => o.status !== '已复核关闭');

  switch (action) {
    case 'checker_pass_no_opinion':
      if (currentStatus !== '校核中') return { ok: false, reason: '仅「校核中」可执行无意见通过' };
      if (openCheckerOpinions.length > 0) {
        return { ok: false, reason: '存在未处理校核意见，请走「有意见退回修改」' };
      }
      return { ok: true, nextStatus: '待审查' };

    case 'checker_return_with_opinions':
      if (currentStatus !== '校核中') return { ok: false, reason: '仅「校核中」可退回修改' };
      if (openCheckerOpinions.length === 0) {
        return { ok: false, reason: '退回修改须至少登记 1 条具体校核意见' };
      }
      return { ok: true, nextStatus: '校核修改中' };

    case 'designer_submit_after_checker_rectification':
      if (currentStatus !== '校核修改中') return { ok: false, reason: '仅「校核修改中」可提交修改后成果' };
      if (opinions.some((o) => o.stage === '校核' && (!o.reply || !o.reply.trim()))) {
        return { ok: false, reason: '设计主办须逐条回复全部校核意见后方可提交审查（TC020）' };
      }
      // TC020: goes DIRECTLY to 待审查!
      return { ok: true, nextStatus: '待审查' };

    case 'reviewer_reject':
      if (currentStatus !== '审查中' && currentStatus !== '待审查') {
        return { ok: false, reason: '仅审查阶段可执行审查退回' };
      }
      if (openReviewerOpinions.length === 0) {
        return { ok: false, reason: '审查退回须至少登记 1 条审查意见' };
      }
      return { ok: true, nextStatus: '审查修改中' };

    case 'designer_submit_after_reviewer_rectification':
      if (currentStatus !== '审查修改中') return { ok: false, reason: '仅「审查修改中」可重新提交复审' };
      if (opinions.some((o) => o.stage === '审查' && (!o.reply || !o.reply.trim()))) {
        return { ok: false, reason: '设计主办须逐条回复审查意见后方可提交复审（TC021）' };
      }
      // TC021: returns ONLY to 待审查 (never restarts Checker)!
      return { ok: true, nextStatus: '待审查' };

    case 'reviewer_approve':
      if (currentStatus !== '审查中' && currentStatus !== '待审查') {
        return { ok: false, reason: '仅审查阶段可执行审查通过' };
      }
      if (unclosedOpinions.length > 0) {
        return { ok: false, reason: `尚有 ${unclosedOpinions.length} 条意见未复核关闭，禁止直接通过` };
      }
      return { ok: true, nextStatus: '已完成' };
  }
}
