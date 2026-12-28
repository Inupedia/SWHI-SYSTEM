import type { Pool } from 'pg';
import {
  CLIPBOARD_MAX_PINBOARDS,
  CLIPBOARD_MAX_PINS,
  classifyClipboardContent,
  type ClipboardItemKind,
  type ClipboardPinItem,
  type ClipboardPinboard,
  type ClipboardPinboardColor,
  type ClipboardStateResponse,
  type CreateClipboardPinRequest,
  type CreateClipboardPinResponse,
  type CreateClipboardPinboardRequest,
  type UpdateClipboardPinRequest,
  type UpdateClipboardPinboardRequest,
} from '@swhi/system-contracts';
import { getUserClipboardSettingsAndHistory } from './history-repository.js';

interface PinboardRow {
  id: string;
  name: string;
  color: ClipboardPinboardColor;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

interface PinRow {
  id: string;
  pinboard_id: string;
  title: string | null;
  content_text: string;
  content_kind: ClipboardItemKind;
  source_app_id: string | null;
  source_label: string;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

export type ClipboardRepoOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; status: 404 | 409; code: string; message: string };

function mapPinboardRow(row: PinboardRow): ClipboardPinboard {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapPinRow(row: PinRow): ClipboardPinItem {
  return {
    id: row.id,
    pinboardId: row.pinboard_id,
    title: row.title,
    contentText: row.content_text,
    contentKind: row.content_kind,
    sourceAppId: row.source_app_id,
    sourceLabel: row.source_label,
    sortOrder: row.sort_order,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function getUserClipboardState(
  pool: Pool,
  userId: string
): Promise<ClipboardStateResponse> {
  const [historyAndSettings, boardsRes, pinsRes] = await Promise.all([
    getUserClipboardSettingsAndHistory(pool, userId),
    pool.query<PinboardRow>(
      `SELECT id, name, color, sort_order, created_at, updated_at
       FROM clipboard_pinboards
       WHERE user_id = $1
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [userId]
    ),
    pool.query<PinRow>(
      `SELECT id, pinboard_id, title, content_text, content_kind,
              source_app_id, source_label, sort_order, created_at, updated_at
       FROM clipboard_pins
       WHERE user_id = $1
       ORDER BY sort_order DESC, created_at DESC, id DESC`,
      [userId]
    ),
  ]);

  return {
    settings: historyAndSettings.settings,
    history: historyAndSettings.history,
    pinboards: boardsRes.rows.map(mapPinboardRow),
    pins: pinsRes.rows.map(mapPinRow),
  };
}

export async function createUserPinboard(
  pool: Pool,
  userId: string,
  input: CreateClipboardPinboardRequest
): Promise<ClipboardRepoOutcome<ClipboardPinboard>> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const countRes = await client.query<{ count: string; max_order: number | null }>(
      `SELECT COUNT(*)::text AS count, MAX(sort_order) AS max_order
       FROM clipboard_pinboards
       WHERE user_id = $1`,
      [userId]
    );
    const count = Number.parseInt(countRes.rows[0]?.count ?? '0', 10);
    if (count >= CLIPBOARD_MAX_PINBOARDS) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 409,
        code: 'QUOTA_EXCEEDED',
        message: `固定板数量已达上限（最多 ${CLIPBOARD_MAX_PINBOARDS} 个）`,
      };
    }

    const nextOrder = (countRes.rows[0]?.max_order ?? -1) + 1;
    const inserted = await client.query<PinboardRow>(
      `INSERT INTO clipboard_pinboards (user_id, name, color, sort_order)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, color, sort_order, created_at, updated_at`,
      [userId, input.name, input.color ?? 'blue', nextOrder]
    );
    await client.query('COMMIT');
    return { ok: true, data: mapPinboardRow(inserted.rows[0]!) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function updateUserPinboard(
  pool: Pool,
  userId: string,
  pinboardId: string,
  input: UpdateClipboardPinboardRequest
): Promise<ClipboardPinboard | null> {
  const res = await pool.query<PinboardRow>(
    `UPDATE clipboard_pinboards
     SET name = COALESCE($3, name),
         color = COALESCE($4, color),
         sort_order = COALESCE($5, sort_order),
         updated_at = now()
     WHERE id = $1 AND user_id = $2
     RETURNING id, name, color, sort_order, created_at, updated_at`,
    [pinboardId, userId, input.name ?? null, input.color ?? null, input.sortOrder ?? null]
  );
  return res.rows[0] ? mapPinboardRow(res.rows[0]) : null;
}

export async function deleteUserPinboard(
  pool: Pool,
  userId: string,
  pinboardId: string
): Promise<boolean> {
  const res = await pool.query<{ id: string }>(
    `DELETE FROM clipboard_pinboards WHERE id = $1 AND user_id = $2 RETURNING id`,
    [pinboardId, userId]
  );
  return Boolean(res.rows[0]);
}

export async function createUserPin(
  pool: Pool,
  userId: string,
  input: CreateClipboardPinRequest
): Promise<ClipboardRepoOutcome<CreateClipboardPinResponse>> {
  const classified = classifyClipboardContent(input.contentText);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

    let targetBoard: PinboardRow | undefined;
    if (input.pinboardId) {
      const boardRes = await client.query<PinboardRow>(
        `SELECT id, name, color, sort_order, created_at, updated_at
         FROM clipboard_pinboards
         WHERE id = $1 AND user_id = $2`,
        [input.pinboardId, userId]
      );
      targetBoard = boardRes.rows[0];
      if (!targetBoard) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, code: 'NOT_FOUND', message: '目标固定板不存在' };
      }
    } else {
      const firstBoard = await client.query<PinboardRow>(
        `SELECT id, name, color, sort_order, created_at, updated_at
         FROM clipboard_pinboards
         WHERE user_id = $1
         ORDER BY sort_order ASC, created_at ASC, id ASC
         LIMIT 1`,
        [userId]
      );
      targetBoard = firstBoard.rows[0];
      if (!targetBoard) {
        const createdBoard = await client.query<PinboardRow>(
          `INSERT INTO clipboard_pinboards (user_id, name, color, sort_order)
           VALUES ($1, '常用片段', 'blue', 0)
           RETURNING id, name, color, sort_order, created_at, updated_at`,
          [userId]
        );
        targetBoard = createdBoard.rows[0]!;
      }
    }

    const existingPin = await client.query<PinRow>(
      `SELECT id, pinboard_id, title, content_text, content_kind,
              source_app_id, source_label, sort_order, created_at, updated_at
       FROM clipboard_pins
       WHERE user_id = $1 AND pinboard_id = $2 AND content_text = $3
       LIMIT 1`,
      [userId, targetBoard.id, input.contentText]
    );

    const orderRes = await client.query<{ total: string; max_order: number | null }>(
      `SELECT COUNT(*)::text AS total, MAX(sort_order) AS max_order
       FROM clipboard_pins
       WHERE user_id = $1`,
      [userId]
    );
    const totalPins = Number.parseInt(orderRes.rows[0]?.total ?? '0', 10);
    const nextOrder = (orderRes.rows[0]?.max_order ?? 0) + 1;

    if (existingPin.rows[0]) {
      const updated = await client.query<PinRow>(
        `UPDATE clipboard_pins
         SET title = COALESCE($3, title),
             sort_order = $4,
             updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id, pinboard_id, title, content_text, content_kind,
                   source_app_id, source_label, sort_order, created_at, updated_at`,
        [existingPin.rows[0].id, userId, input.title ?? null, nextOrder]
      );
      await client.query('COMMIT');
      return {
        ok: true,
        data: { pin: mapPinRow(updated.rows[0]!), pinboard: mapPinboardRow(targetBoard) },
      };
    }

    if (totalPins >= CLIPBOARD_MAX_PINS) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        status: 409,
        code: 'QUOTA_EXCEEDED',
        message: `固定片段数量已达上限（最多 ${CLIPBOARD_MAX_PINS} 条）`,
      };
    }

    const inserted = await client.query<PinRow>(
      `INSERT INTO clipboard_pins (
         user_id, pinboard_id, title, content_text, content_kind,
         source_app_id, source_label, sort_order
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, pinboard_id, title, content_text, content_kind,
                 source_app_id, source_label, sort_order, created_at, updated_at`,
      [
        userId,
        targetBoard.id,
        input.title ?? null,
        input.contentText,
        classified.kind,
        input.sourceAppId ?? null,
        input.sourceLabel ?? '系统桌面',
        nextOrder,
      ]
    );
    await client.query('COMMIT');
    return {
      ok: true,
      data: { pin: mapPinRow(inserted.rows[0]!), pinboard: mapPinboardRow(targetBoard) },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function updateUserPin(
  pool: Pool,
  userId: string,
  pinId: string,
  input: UpdateClipboardPinRequest,
  hasTitleField: boolean
): Promise<ClipboardRepoOutcome<ClipboardPinItem>> {
  if (input.pinboardId) {
    const boardCheck = await pool.query(
      `SELECT 1 FROM clipboard_pinboards WHERE id = $1 AND user_id = $2`,
      [input.pinboardId, userId]
    );
    if (boardCheck.rowCount === 0) {
      return { ok: false, status: 404, code: 'NOT_FOUND', message: '目标固定板不存在' };
    }
  }

  const res = await pool.query<PinRow>(
    `UPDATE clipboard_pins
     SET pinboard_id = COALESCE($3, pinboard_id),
         title = CASE WHEN $4::boolean THEN $5 ELSE title END,
         sort_order = COALESCE($6, sort_order),
         updated_at = now()
     WHERE id = $1 AND user_id = $2
     RETURNING id, pinboard_id, title, content_text, content_kind,
               source_app_id, source_label, sort_order, created_at, updated_at`,
    [
      pinId,
      userId,
      input.pinboardId ?? null,
      hasTitleField,
      input.title ?? null,
      input.sortOrder ?? null,
    ]
  );
  if (!res.rows[0]) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: '固定片段不存在或已被删除' };
  }
  return { ok: true, data: mapPinRow(res.rows[0]) };
}

export async function deleteUserPin(
  pool: Pool,
  userId: string,
  pinId: string
): Promise<boolean> {
  const res = await pool.query<{ id: string }>(
    `DELETE FROM clipboard_pins WHERE id = $1 AND user_id = $2 RETURNING id`,
    [pinId, userId]
  );
  return Boolean(res.rows[0]);
}
