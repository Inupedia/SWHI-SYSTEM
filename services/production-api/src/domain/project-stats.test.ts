import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  queryScopedProductionStats,
  querySingleProjectTaskCompletion,
} from './project-stats.js';

describe('production-api shared domain statistics parity (business API vs AI stats tool)', () => {
  it('computes 100% completion and 0 open tasks when 8 tasks are completed and 2 are terminated', async () => {
    const fakePool = {
      async query(sql: string) {
        if (sql.includes("FILTER (WHERE state <> '已终止')")) {
          return { rows: [{ active: '8', completed: '8' }] };
        }
        if (sql.includes('FROM pm_projects p')) {
          return { rows: [{ total: '1', active: '1' }] };
        }
        if (sql.includes('GROUP BY t.state')) {
          return {
            rows: [
              { state: '已完成', cnt: '8', overdue_cnt: '0' },
              { state: '已终止', cnt: '2', overdue_cnt: '0' },
            ],
          };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
    } as unknown as Pool;

    const singleApiCompletion = await querySingleProjectTaskCompletion(fakePool, 'PRJ-01');
    const aiToolStats = await queryScopedProductionStats({
      pool: fakePool,
      scopedActor: { login: 'admin', roles: ['admin'] },
      enterprise: false,
      allowedProjectIds: ['PRJ-01'],
    });

    expect(singleApiCompletion.ratio).toBe(100);
    expect(singleApiCompletion.label).toBe('100% (8/8)');
    expect(aiToolStats.completionRatePct).toBe(100);
    expect(aiToolStats.completionRateLabel).toBe('100% (8/8)');
    expect(aiToolStats.openTaskCount).toBe(0);
    expect(aiToolStats.activeTaskCount).toBe(8);
    expect(aiToolStats.completedTaskCount).toBe(8);
    expect(aiToolStats.terminatedTaskCount).toBe(2);
  });

  it('preserves null completionRatePct and "无任务" label when a project has zero active tasks (all terminated or empty)', async () => {
    const fakePool = {
      async query(sql: string) {
        if (sql.includes("FILTER (WHERE state <> '已终止')")) {
          return { rows: [{ active: '0', completed: '0' }] };
        }
        if (sql.includes('FROM pm_projects p')) {
          return { rows: [{ total: '1', active: '1' }] };
        }
        if (sql.includes('GROUP BY t.state')) {
          return { rows: [{ state: '已终止', cnt: '2', overdue_cnt: '0' }] };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
    } as unknown as Pool;

    const singleApiCompletion = await querySingleProjectTaskCompletion(fakePool, 'PRJ-EMPTY');
    const aiToolStats = await queryScopedProductionStats({
      pool: fakePool,
      scopedActor: { login: 'admin', roles: ['admin'] },
      enterprise: false,
      allowedProjectIds: ['PRJ-EMPTY'],
    });

    expect(singleApiCompletion).toEqual({ ratio: null, label: '无任务' });
    expect(aiToolStats.completionRatePct).toBeNull();
    expect(aiToolStats.completionRateLabel).toBe('无任务');
    expect(aiToolStats.activeTaskCount).toBe(0);
    expect(aiToolStats.terminatedTaskCount).toBe(2);
  });
});
