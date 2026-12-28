const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface QueryableDb {
  query<TRow = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<{ rows: TRow[] }>;
}

export function extractValidPlanId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

export async function findActivePlanItemNodeId(
  db: QueryableDb,
  planId: string | null,
  itemKey: string
): Promise<string | null> {
  if (!planId) return null;
  const res = await db.query<{ created_node_id: string | null }>(
    `SELECT r.created_node_id
     FROM fs_ai_plan_item_receipts r
     INNER JOIN fs_nodes n ON n.id = r.created_node_id
     WHERE r.plan_id = $1::uuid
       AND r.item_key = $2
       AND n.status = 'active'
     LIMIT 1`,
    [planId, itemKey]
  );
  return res.rows[0]?.created_node_id ?? null;
}

export async function findPlanBatchReceipt(
  db: QueryableDb,
  planId: string | null,
  itemKey: string
): Promise<{ createdNodeId: string | null; resultMeta: Record<string, unknown> } | null> {
  if (!planId) return null;
  const res = await db.query<{
    created_node_id: string | null;
    result_meta: Record<string, unknown> | null;
  }>(
    `SELECT created_node_id, result_meta
     FROM fs_ai_plan_item_receipts
     WHERE plan_id = $1::uuid AND item_key = $2
     LIMIT 1`,
    [planId, itemKey]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    createdNodeId: row.created_node_id ?? null,
    resultMeta:
      row.result_meta && typeof row.result_meta === 'object' ? row.result_meta : {},
  };
}

export async function recordPlanItemReceipt(
  db: QueryableDb,
  params: {
    planId: string | null;
    itemKey: string;
    toolId: string;
    actorUserId: string;
    createdNodeId?: string | null;
    resultMeta?: Record<string, unknown>;
  }
): Promise<void> {
  if (!params.planId) return;
  const safeNodeId =
    params.createdNodeId && UUID_RE.test(params.createdNodeId) ? params.createdNodeId : null;
  await db.query(
    `INSERT INTO fs_ai_plan_item_receipts (
       plan_id, item_key, tool_id, actor_user_id, created_node_id, result_meta
     ) VALUES ($1::uuid, $2, $3, $4::uuid, $5::uuid, $6::jsonb)
     ON CONFLICT (plan_id, item_key) DO UPDATE
     SET created_node_id = COALESCE(EXCLUDED.created_node_id, fs_ai_plan_item_receipts.created_node_id),
         result_meta = EXCLUDED.result_meta`,
    [
      params.planId,
      params.itemKey,
      params.toolId,
      params.actorUserId,
      safeNodeId,
      JSON.stringify(params.resultMeta ?? {}),
    ]
  );
}
