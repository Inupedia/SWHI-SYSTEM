import { describe, expect, it } from 'vitest';
import { MockProductionRepository } from './mock-repository';

describe('MockProductionRepository isolation', () => {
  it('returns defensive clones and syncs P12 manual verdict to P11 dispatch task status', async () => {
    const repo = new MockProductionRepository();
    const list1 = await repo.listProjects();
    expect(list1.length).toBeGreaterThanOrEqual(5);

    // Mutating returned object must not pollute repository state
    list1[0]!.name = 'TAMPERED';
    const list2 = await repo.listProjects();
    expect(list2[0]!.name).not.toBe('TAMPERED');

    // Submitting P12 '可安排' updates corresponding P11 task to '核对可安排'
    await repo.submitWorkloadVerdict('p-zhao', 'dt-leaf-dam-pier', {
      verdict: '可安排',
      availableDays: 6,
      source: '例会核实',
      asOfDate: '2026-12-07',
      assignmentScopeComplete: true,
      coordinationNote: '确认可安排',
      checkedBy: '核对员',
      checkedAt: '2026-12-07 15:45',
    });
    const tasks = await repo.listDispatchTasks('wp-hyd');
    const pier = tasks.find((t) => t.id === 'dt-leaf-dam-pier');
    expect(pier?.status).toBe('核对可安排');
    expect(pier?.checkedArrangementRevision).toBe(pier?.arrangementRevision);
  });
});
