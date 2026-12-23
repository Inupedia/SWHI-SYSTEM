import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FileAccessTierSchema,
  type BusinessResourceRef,
  type FileAccessTier,
  type FileRef,
  type MessageCard,
  type MessageSegment,
} from '@swhi/system-contracts';
import { Pool } from 'pg';
import { loadMessageApiConfig, type MessageApiConfig } from '../config/env.js';
import { bindMessageFileRefs, hasMessageFileRefs } from '../routes/message-grants.js';

export interface BackfillFailureRecord {
  messageId: string;
  conversationId: string;
  seq: number;
  senderUserId: string;
  code: string;
  message: string;
}

export interface BackfillSummary {
  scanned: number;
  withFileRefs: number;
  granted: number;
  updatedMessages: number;
  failed: BackfillFailureRecord[];
  dryRun: boolean;
}

interface HistoricalMessageRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  conversation_title?: string | null;
  conversation_kind?: string | null;
  project_id: string | null;
  sender_user_id: string;
  sender_login: string | null;
  sender_display_name?: string | null;
  segments: MessageSegment[] | null;
  mentions: BusinessResourceRef[] | null;
  attachments: FileRef[] | null;
  card: MessageCard | null;
}

export async function runMessageFileGrantsBackfill(
  pool: Pick<Pool, 'query'>,
  config: MessageApiConfig,
  options: { apply: boolean; accessTier?: FileAccessTier; limit?: number }
): Promise<BackfillSummary> {
  const accessTier = options.accessTier ?? 'download_watermarked';
  const limitClause = options.limit && options.limit > 0 ? `LIMIT ${Math.floor(options.limit)}` : '';

  const res = await pool.query<HistoricalMessageRow>(
    `SELECT m.id, m.seq, m.conversation_id, c.title AS conversation_title, c.kind AS conversation_kind,
            c.project_id, m.sender_user_id, m.sender_display_name,
            (SELECT s.user_login FROM msg_business_sessions s
             WHERE s.user_id = m.sender_user_id
             ORDER BY s.created_at DESC LIMIT 1) AS sender_login,
            m.segments, m.mentions, m.attachments, m.card
     FROM msg_messages m
     INNER JOIN msg_conversations c ON c.id = m.conversation_id
     WHERE m.recalled_at IS NULL
       AND (
         jsonb_array_length(COALESCE(m.attachments, '[]'::jsonb)) > 0
         OR jsonb_array_length(COALESCE(m.mentions, '[]'::jsonb)) > 0
         OR m.segments IS NOT NULL
         OR m.card IS NOT NULL
       )
     ORDER BY m.seq ASC
     ${limitClause}`
  );

  const summary: BackfillSummary = {
    scanned: res.rows.length,
    withFileRefs: 0,
    granted: 0,
    updatedMessages: 0,
    failed: [],
    dryRun: !options.apply,
  };

  for (const row of res.rows) {
    const attachments = Array.isArray(row.attachments) ? row.attachments : [];
    const segments = Array.isArray(row.segments) ? row.segments : null;
    const mentions = Array.isArray(row.mentions) ? row.mentions : [];
    const card = row.card ?? null;

    if (!hasMessageFileRefs({ attachments, segments, mentions, card })) {
      continue;
    }
    summary.withFileRefs += 1;

    if (!options.apply) continue;

    const bound = await bindMessageFileRefs({
      db: pool,
      config,
      actor: {
        userId: row.sender_user_id,
        ...(row.sender_login ? { login: row.sender_login } : {}),
        ...(row.sender_display_name ? { displayName: row.sender_display_name } : {}),
      },
      conversationId: row.conversation_id,
      conversationTitle: row.conversation_title ?? null,
      conversationKind: row.conversation_kind ?? null,
      projectId: row.project_id,
      messageId: row.id,
      messageSeq: Number(row.seq),
      attachments,
      segments,
      mentions,
      card,
      accessTier,
    });

    if (!bound.ok) {
      summary.failed.push({
        messageId: row.id,
        conversationId: row.conversation_id,
        seq: Number(row.seq),
        senderUserId: row.sender_user_id,
        code: bound.code,
        message: bound.message,
      });
      continue;
    }

    summary.granted += 1;

    const nextAttachmentsJson = JSON.stringify(bound.attachments);
    const nextSegmentsJson = bound.segments ? JSON.stringify(bound.segments) : null;
    const nextMentionsJson = JSON.stringify(bound.mentions);
    const nextCardJson = bound.card ? JSON.stringify(bound.card) : null;

    const changed =
      nextAttachmentsJson !== JSON.stringify(attachments) ||
      nextSegmentsJson !== (segments ? JSON.stringify(segments) : null) ||
      nextMentionsJson !== JSON.stringify(mentions) ||
      nextCardJson !== (card ? JSON.stringify(card) : null);

    if (changed) {
      await pool.query(
        `UPDATE msg_messages
         SET attachments = $2::jsonb,
             segments = $3::jsonb,
             mentions = $4::jsonb,
             card = $5::jsonb
         WHERE id = $1`,
        [row.id, nextAttachmentsJson, nextSegmentsJson, nextMentionsJson, nextCardJson]
      );
      for (const m of bound.mentions) {
        if (m.versionId) {
          await pool.query(
            `UPDATE msg_message_mentions
             SET resource_version_id = $4
             WHERE message_id = $1 AND resource_type = $2 AND resource_id = $3 AND resource_version_id IS NULL`,
            [row.id, m.type, m.id, m.versionId]
          );
        }
      }
      summary.updatedMessages += 1;
    }
  }

  return summary;
}

const __filename = fileURLToPath(import.meta.url);
const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isMain) {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const tierArg = args.find((a) => a.startsWith('--tier='))?.slice('--tier='.length);
  const limitArg = args.find((a) => a.startsWith('--limit='))?.slice('--limit='.length);
  const parsedTier = tierArg ? FileAccessTierSchema.parse(tierArg) : 'download_watermarked';
  const limit = limitArg ? Number.parseInt(limitArg, 10) : undefined;

  const config = loadMessageApiConfig();
  if (apply && !config.fileApi) {
    console.error('FILE_API_PROVIDER_TOKEN (or FILES_PROVIDER_TOKEN) is required for --apply');
    process.exit(1);
  }
  const pool = new Pool({ connectionString: config.databaseUrl });
  runMessageFileGrantsBackfill(pool, config, { apply, accessTier: parsedTier, limit })
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      if (summary.failed.length > 0) {
        console.warn(
          `Completed with ${summary.failed.length} message(s) requiring manual review (e.g. deleted file or revoked sender access).`
        );
      }
    })
    .catch((err) => {
      console.error('Backfill failed:', err);
      process.exit(1);
    })
    .finally(() => pool.end());
}
