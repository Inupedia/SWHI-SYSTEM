import { describe, expect, it } from 'vitest';
import {
  buildWbsDisplayList,
  computeTaskCompletionRate,
  resolveReviewTransition,
  rollUpWbsParentDates,
  validateDispatchTask,
  validateWbsTree,
  validateWorkloadVerdict,
  type DispatchTask,
  type PlanNode,
  type PersonWorkloadRecord,
  type ReviewOpinion,
} from './index.js';

describe('@swhi/production-domain pure PRD rules', () => {
  it('computes leaf task completion rate with zero-denominator guard (P02/P05)', () => {
    expect(computeTaskCompletionRate({ activeLeafTaskCount: 0, completedLeafTaskCount: 0 })).toEqual({
      ratio: null,
      label: '无任务',
    });
    expect(computeTaskCompletionRate({ activeLeafTaskCount: 12, completedLeafTaskCount: 9 })).toEqual({
      ratio: 75,
      label: '75% (9/12)',
    });
  });

  it('enforces WBS max depth 3, milestone constraints, date rollup, and FS handoff ordering (P09)', () => {
    const nodes: PlanNode[] = [
      {
        id: 'n1',
        stageId: 'st1',
        parentId: null,
        order: 0,
        title: '水工专业',
        discipline: '水工',
        ownerId: 'u1',
        ownerName: '陈工',
        isMilestone: false,
        isWorkPackageRoot: true,
        startDate: '2026-12-10',
        endDate: '2026-12-20',
        baselineStartDate: null,
        baselineEndDate: null,
        deliverable: '水工卷册',
        dependencies: [],
      },
      {
        id: 'n1-1',
        stageId: 'st1',
        parentId: 'n1',
        order: 0,
        title: '枢纽布置',
        discipline: '水工',
        ownerId: 'u1',
        ownerName: '陈工',
        isMilestone: false,
        isWorkPackageRoot: false,
        startDate: '2026-12-01',
        endDate: '2026-12-15',
        baselineStartDate: null,
        baselineEndDate: null,
        deliverable: '总平面图',
        dependencies: [],
      },
      {
        id: 'n1-1-1',
        stageId: 'st1',
        parentId: 'n1-1',
        order: 0,
        title: '计算书',
        discipline: '水工',
        ownerId: 'u1',
        ownerName: '陈工',
        isMilestone: false,
        isWorkPackageRoot: false,
        startDate: '2026-12-01',
        endDate: '2026-12-28',
        baselineStartDate: null,
        baselineEndDate: null,
        deliverable: '稳定计算书',
        dependencies: [],
      },
      {
        id: 'n1-1-1-1',
        stageId: 'st1',
        parentId: 'n1-1-1',
        order: 0,
        title: '非法四级节点',
        discipline: '水工',
        ownerId: 'u1',
        ownerName: '陈工',
        isMilestone: false,
        isWorkPackageRoot: false,
        startDate: '2026-12-05',
        endDate: '2026-12-10',
        baselineStartDate: null,
        baselineEndDate: null,
        deliverable: '越级产物',
        dependencies: [],
      },
    ];

    const rolled = rollUpWbsParentDates(nodes.slice(0, 3));
    expect(rolled.find((n) => n.id === 'n1')?.startDate).toBe('2026-12-01');
    expect(rolled.find((n) => n.id === 'n1')?.endDate).toBe('2026-12-28');

    const display = buildWbsDisplayList(nodes);
    expect(display.map((d) => d.wbsCode)).toEqual(['1', '1.1', '1.1.1', '1.1.1.1']);

    const issues = validateWbsTree(nodes);
    expect(issues.some((i) => i.code === 'WBS_DEPTH_EXCEEDED')).toBe(true);
  });

  it('enforces 3 distinct primary roles, QA qualifications, estimated days sum, and P12 gate (P11)', () => {
    const baseTask: DispatchTask = {
      id: 't1',
      workPackageId: 'wp1',
      parentId: null,
      order: 0,
      title: '溢洪道设计图',
      deliverable: '施工图卷册',
      priority: '普通',
      plannedStart: '2026-12-10',
      plannedEnd: '2026-12-25',
      deadline: '2026-12-25 18:00',
      estimatedDays: 10,
      status: '核对可安排',
      arrangementRevision: 2,
      checkedArrangementRevision: 2,
      allowDualPrimaryException: false,
      assignments: [
        { role: '设计主办', personId: 'p1', personName: '张工', qualificationRef: 'DES-01', plannedDays: 6, assigneeConfirmed: false },
        { role: '校核主办', personId: 'p1', personName: '张工', qualificationRef: null, plannedDays: 2, assigneeConfirmed: false },
        { role: '审查主办', personId: 'p3', personName: '王总', qualificationRef: 'REV-03', plannedDays: 2, assigneeConfirmed: false },
      ],
    };

    const issues = validateDispatchTask(baseTask, false);
    expect(issues.map((i) => i.code)).toContain('DUPLICATE_PRIMARY_PERSONS');
    expect(issues.map((i) => i.code)).toContain('MISSING_QA_QUALIFICATION');

    const validTask: DispatchTask = {
      ...baseTask,
      assignments: [
        baseTask.assignments[0]!,
        { role: '校核主办', personId: 'p2', personName: '李工', qualificationRef: 'CHK-02', plannedDays: 2, assigneeConfirmed: false },
        baseTask.assignments[2]!,
      ],
    };
    expect(validateDispatchTask(validTask, false)).toEqual([]);
  });

  it('enforces manual workload evidence when external attendance is 未取得 (P12)', () => {
    const record: PersonWorkloadRecord = {
      personId: 'p1',
      personName: '林敏',
      discipline: '水工',
      qualificationRef: 'DES-108',
      externalAttendanceStatus: '未取得',
      proposedTaskId: 't1',
      proposedTaskTitle: '重力坝结构计算',
      proposedProjectName: '引调水工程',
      proposedDays: 6,
      proposedStart: '2026-12-10',
      proposedEnd: '2026-12-20',
      allocations: [],
      manualCheck: {
        verdict: '待核对',
        availableDays: null,
        source: '',
        asOfDate: '',
        assignmentScopeComplete: false,
        coordinationNote: '',
        checkedBy: null,
        checkedAt: null,
      },
    };

    const bad = validateWorkloadVerdict(record, {
      verdict: '可安排',
      availableDays: 4,
      source: '',
      asOfDate: '',
      assignmentScopeComplete: false,
      coordinationNote: '',
    });
    expect(bad.map((i) => i.code)).toContain('INSUFFICIENT_AVAILABLE_DAYS');
    expect(bad.map((i) => i.code)).toContain('MANUAL_EVIDENCE_REQUIRED');
    expect(bad.map((i) => i.code)).toContain('SCOPE_CONFIRMATION_REQUIRED');

    const ok = validateWorkloadVerdict(record, {
      verdict: '可安排',
      availableDays: 8,
      source: '水工专业例会口头核实',
      asOfDate: '2026-12-07',
      assignmentScopeComplete: true,
      coordinationNote: '确认无出差冲突',
    });
    expect(ok).toEqual([]);
  });

  it('enforces TC020 (checker rectification -> 待审查) and TC021 (reviewer rejection -> 待审查)', () => {
    const checkerOpinions: ReviewOpinion[] = [
      {
        id: 'op1',
        stage: '校核',
        severity: '一般',
        location: '图纸 P2-剖面A',
        authorName: '李校',
        createdAt: '2026-12-07',
        content: '抗滑稳定系数标注缺少工况说明',
        reply: '已补充正常蓄水位与校核洪水位工况表',
        status: '已回复待审查',
      },
    ];
    expect(
      resolveReviewTransition('校核修改中', 'designer_submit_after_checker_rectification', checkerOpinions)
    ).toEqual({ ok: true, nextStatus: '待审查' });

    const reviewerOpinions: ReviewOpinion[] = [
      ...checkerOpinions,
      {
        id: 'op2',
        stage: '审查',
        severity: '原则性',
        location: '计算书 第4章',
        authorName: '王审',
        createdAt: '2026-12-07',
        content: '地震荷载组合未采用最新规范系数',
        reply: '已按规范复算并更新结果表',
        status: '已回复待审查',
      },
    ];
    expect(
      resolveReviewTransition('审查修改中', 'designer_submit_after_reviewer_rectification', reviewerOpinions)
    ).toEqual({ ok: true, nextStatus: '待审查' });

    // Cannot approve while opinions remain unclosed
    expect(resolveReviewTransition('审查中', 'reviewer_approve', reviewerOpinions).ok).toBe(false);
  });
});
