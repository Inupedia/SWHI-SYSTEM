import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  findActivePlanItemNodeId,
  findPlanBatchReceipt,
  recordPlanItemReceipt,
} from './plan-item-receipts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../migrations');

describe('fs_ai_plan_item_receipts migration & query alignment', () => {
  it('migrates 0021 -> 0022 to expose exact nullable created_node_id, result_meta, tool_id, actor_user_id columns and revokes swhi_app', () => {
    const sql0021 = readFileSync(
      path.join(MIGRATIONS_DIR, '0021_ai_plan_item_receipts.sql'),
      'utf8'
    );
    const sql0022 = readFileSync(
      path.join(MIGRATIONS_DIR, '0022_fix_ai_plan_item_receipts.sql'),
      'utf8'
    );

    const columns = new Map<string, { nullable: boolean }>();
    const createMatch = /CREATE TABLE IF NOT EXISTS fs_ai_plan_item_receipts\s*\(([\s\S]*?)\);/i.exec(
      sql0021
    );
    expect(createMatch).not.toBeNull();
    for (const rawLine of createMatch![1]!.split('\n')) {
      const line = rawLine.trim().replace(/,$/, '');
      if (!line || /^PRIMARY KEY/i.test(line)) continue;
      const colName = line.split(/\s+/)[0]!;
      columns.set(colName, { nullable: !/NOT NULL/i.test(line) });
    }

    // Simulate 0022 RENAME + ADD COLUMN + DROP NOT NULL
    for (const [, fromCol, toCol] of sql0022.matchAll(
      /ALTER TABLE fs_ai_plan_item_receipts RENAME COLUMN (\w+) TO (\w+);/gi
    )) {
      const prev = columns.get(fromCol!);
      if (prev) {
        columns.delete(fromCol!);
        columns.set(toCol!, prev);
      }
    }
    for (const [, colName, rest] of sql0022.matchAll(
      /ADD COLUMN IF NOT EXISTS (\w+)\s+([^,;]+)/gi
    )) {
      if (!columns.has(colName!)) {
        columns.set(colName!, { nullable: !/NOT NULL/i.test(rest!) });
      }
    }
    for (const [, colName] of sql0022.matchAll(
      /ALTER COLUMN (\w+) DROP NOT NULL/gi
    )) {
      const existing = columns.get(colName!);
      if (existing) existing.nullable = true;
    }

    expect(columns.has('plan_id')).toBe(true);
    expect(columns.has('item_key')).toBe(true);
    expect(columns.has('tool_id')).toBe(true);
    expect(columns.has('actor_user_id')).toBe(true);
    expect(columns.get('created_node_id')).toEqual({ nullable: true });
    expect(columns.has('result_meta')).toBe(true);
    expect(columns.has('result_node_id')).toBe(false);
    expect(columns.has('metadata')).toBe(false);
    expect(sql0022).toMatch(/REVOKE ALL PRIVILEGES ON TABLE fs_ai_plan_item_receipts FROM swhi_app/i);

    // Execute every SQL statement from plan-item-receipts.ts against a column-validating fake PG executor
    const rows = new Map<string, Record<string, unknown>>();
    const activeNodes = new Set<string>(['33333333-3333-4333-8333-333333333333']);
    const assertValidColumns = (sql: string) => {
      for (const [, col] of sql.matchAll(/\br\.(\w+)/g)) {
        expect(columns.has(col!)).toBe(true);
      }
      const insertMatch = /INSERT INTO fs_ai_plan_item_receipts\s*\(([\s\S]*?)\)\s*VALUES/i.exec(sql);
      if (insertMatch) {
        for (const col of insertMatch[1]!.split(',').map((c) => c.trim()).filter(Boolean)) {
          expect(columns.has(col)).toBe(true);
        }
      }
    };

    const strictDb = {
      async query<TRow = Record<string, unknown>>(sql: string, values: readonly unknown[] = []) {
        assertValidColumns(sql);
        const norm = sql.replace(/\s+/g, ' ').trim();
        if (norm.startsWith('INSERT INTO fs_ai_plan_item_receipts')) {
          const [planId, itemKey, toolId, actorUserId, createdNodeId, resultMetaJson] = values;
          if (createdNodeId === null) {
            expect(columns.get('created_node_id')?.nullable).toBe(true);
          }
          const key = `${String(planId)}:${String(itemKey)}`;
          const prev = rows.get(key);
          rows.set(key, {
            plan_id: planId,
            item_key: itemKey,
            tool_id: toolId,
            actor_user_id: actorUserId,
            created_node_id: createdNodeId ?? prev?.created_node_id ?? null,
            result_meta: JSON.parse(String(resultMetaJson ?? '{}')),
          });
          return { rows: [] as TRow[] };
        }
        if (norm.includes('INNER JOIN fs_nodes')) {
          const key = `${String(values[0])}:${String(values[1])}`;
          const found = rows.get(key);
          if (found?.created_node_id && activeNodes.has(String(found.created_node_id))) {
            return { rows: [{ created_node_id: found.created_node_id }] as unknown as TRow[] };
          }
          return { rows: [] as TRow[] };
        }
        if (norm.startsWith('SELECT created_node_id, result_meta FROM fs_ai_plan_item_receipts')) {
          for (const col of ['created_node_id', 'result_meta', 'plan_id', 'item_key']) {
            expect(columns.has(col)).toBe(true);
          }
          const key = `${String(values[0])}:${String(values[1])}`;
          const found = rows.get(key);
          return { rows: (found ? [found] : []) as unknown as TRow[] };
        }
        throw new Error(`Unexpected SQL: ${norm}`);
      },
    };

    return (async () => {
      const planId = '77777777-7777-4777-8777-777777777777';
      const actorId = '11111111-1111-4111-8111-111111111111';
      const nodeId = '33333333-3333-4333-8333-333333333333';

      // Batch receipt with null createdNodeId
      await recordPlanItemReceipt(strictDb, {
        planId,
        itemKey: 'batch:organize',
        toolId: 'files.workspace.organize',
        actorUserId: actorId,
        createdNodeId: null,
        resultMeta: { movedCount: 3 },
      });
      const batch = await findPlanBatchReceipt(strictDb, planId, 'batch:organize');
      expect(batch).toEqual({ createdNodeId: null, resultMeta: { movedCount: 3 } });

      // Per-item receipt with active node
      await recordPlanItemReceipt(strictDb, {
        planId,
        itemKey: 'convert:item-1',
        toolId: 'files.workspace.convert',
        actorUserId: actorId,
        createdNodeId: nodeId,
        resultMeta: { format: 'pdf' },
      });
      expect(await findActivePlanItemNodeId(strictDb, planId, 'convert:item-1')).toBe(nodeId);
    })();
  });
});
