import type { Pool } from 'pg';
import {
  CLIPBOARD_DEFAULT_RETENTION_DAYS,
  CLIPBOARD_HISTORY_MAX_ITEMS,
  classifyClipboardContent,
  type ClipboardHistoryItem,
  type ClipboardItemKind,
  type ClipboardSettings,
  type RecordClipboardHistoryRequest,
  type RecordClipboardHistoryResponse,
} from '@swhi/system-contracts';
import { sha256Hex } from '../auth/crypto.js';

interface SettingsRow {
  retention_days: number;
}

interface HistoryRow {
  id: string;
  content_text: string;
  content_kind: ClipboardItemKind;
  source_app_id: string | null;
  source_label: string;
  source_icon: string | null;
  copied_at: Date;
  expires_at: Date;
}

function mapHistoryRow(row: HistoryRow): ClipboardHistoryItem {
  return {
    id: row.id,
    contentText: row.content_text,
    contentKind: row.content_kind,
    sourceAppId: row.source_app_id,
    sourceLabel: row.source_label,
    sourceIcon: row.source_icon,
    copiedAt: new Date(row.copied_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

export async function getUserClipboardSettingsAndHistory(
  pool: Pool,
  userId: string
): Promise<{ settings: ClipboardSettings; history: ClipboardHistoryItem[] }> {
  await pool.query(
    `DELETE FROM clipboard_history_items WHERE user_id = $1 AND expires_at <= now()`,
    [userId]
  );

  const settingsRes = await pool.query<SettingsRow>(
    `SELECT retention_days FROM clipboard_settings WHERE user_id = $1`,
    [userId]
  );
  const retentionDays =
    settingsRes.rows[0]?.retention_days ?? CLIPBOARD_DEFAULT_RETENTION_DAYS;

  if (retentionDays <= 0) {
    return {
      settings: { retentionDays: 0 },
      history: [],
    };
  }

  const historyRes = await pool.query<HistoryRow>(
    `SELECT id, content_text, content_kind, source_app_id, source_label,
            source_icon, copied_at, expires_at
     FROM clipboard_history_items
     WHERE user_id = $1 AND expires_at > now()
     ORDER BY copied_at DESC, id DESC
     LIMIT $2`,
    [userId, CLIPBOARD_HISTORY_MAX_ITEMS]
  );

  return {
    settings: { retentionDays },
    history: historyRes.rows.map(mapHistoryRow),
  };
}

export async function updateUserClipboardSettings(
  pool: Pool,
  userId: string,
  retentionDays: number
): Promise<ClipboardSettings> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    await client.query(
      `INSERT INTO clipboard_settings (user_id, retention_days, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (user_id) DO UPDATE
       SET retention_days = EXCLUDED.retention_days,
           updated_at = now()`,
      [userId, retentionDays]
    );

    if (retentionDays <= 0) {
      await client.query(
        `DELETE FROM clipboard_history_items WHERE user_id = $1`,
        [userId]
      );
    } else {
      await client.query(
        `UPDATE clipboard_history_items
         SET expires_at = copied_at + make_interval(days => $2)
         WHERE user_id = $1`,
        [userId, retentionDays]
      );
      await client.query(
        `DELETE FROM clipboard_history_items
         WHERE user_id = $1 AND expires_at <= now()`,
        [userId]
      );
    }

    await client.query('COMMIT');
    return { retentionDays };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function recordUserClipboardHistoryItem(
  pool: Pool,
  userId: string,
  input: RecordClipboardHistoryRequest
): Promise<RecordClipboardHistoryResponse> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

    const settingsRes = await client.query<SettingsRow>(
      `SELECT retention_days FROM clipboard_settings WHERE user_id = $1`,
      [userId]
    );
    const retentionDays =
      settingsRes.rows[0]?.retention_days ?? CLIPBOARD_DEFAULT_RETENTION_DAYS;

    if (retentionDays <= 0) {
      await client.query('COMMIT');
      return { persisted: false, item: null };
    }

    const classified = classifyClipboardContent(input.contentText);
    const contentHash = sha256Hex(input.contentText);
    const sourceLabel = input.sourceLabel?.trim() || '系统桌面';

    const upserted = await client.query<HistoryRow>(
      `INSERT INTO clipboard_history_items (
         user_id, content_hash, content_text, content_kind,
         source_app_id, source_label, source_icon, copied_at, expires_at
       )
       VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, now(), now() + make_interval(days => $8)
       )
       ON CONFLICT (user_id, content_hash) DO UPDATE
       SET content_text = EXCLUDED.content_text,
           content_kind = EXCLUDED.content_kind,
           source_app_id = EXCLUDED.source_app_id,
           source_label = EXCLUDED.source_label,
           source_icon = EXCLUDED.source_icon,
           copied_at = now(),
           expires_at = now() + make_interval(days => $8)
       RETURNING id, content_text, content_kind, source_app_id, source_label,
                 source_icon, copied_at, expires_at`,
      [
        userId,
        contentHash,
        input.contentText,
        classified.kind,
        input.sourceAppId ?? null,
        sourceLabel,
        input.sourceIcon ?? null,
        retentionDays,
      ]
    );

    await client.query(
      `DELETE FROM clipboard_history_items
       WHERE user_id = $1
         AND (
           expires_at <= now()
           OR id IN (
             SELECT id
             FROM clipboard_history_items
             WHERE user_id = $1
             ORDER BY copied_at DESC, id DESC
             OFFSET $2
           )
         )`,
      [userId, CLIPBOARD_HISTORY_MAX_ITEMS]
    );

    await client.query('COMMIT');
    return {
      persisted: true,
      item: mapHistoryRow(upserted.rows[0]!),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteUserClipboardHistoryItem(
  pool: Pool,
  userId: string,
  historyId: string
): Promise<boolean> {
  const res = await pool.query<{ id: string }>(
    `DELETE FROM clipboard_history_items WHERE id = $1 AND user_id = $2 RETURNING id`,
    [historyId, userId]
  );
  return Boolean(res.rows[0]);
}

export async function clearUserClipboardHistory(
  pool: Pool,
  userId: string
): Promise<number> {
  const res = await pool.query(
    `DELETE FROM clipboard_history_items WHERE user_id = $1`,
    [userId]
  );
  return res.rowCount ?? 0;
}
