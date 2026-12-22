import type { Readable } from 'node:stream';
import type {
  FileAccessTier,
  FileAccessVia,
} from '@swhi/system-contracts';
import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { sendError } from '../auth/session.js';
import { encodeContentDisposition } from '../routes/files/shared.js';
import { safeInlineMime } from './mime.js';
import {
  applyServerWatermark,
  canInlineWatermarkExtension,
} from './watermark.js';

export const MAX_WATERMARK_STREAM_BYTES = 32 * 1024 * 1024;

export async function readStreamToBuffer(
  stream: Readable,
  maxBytes = MAX_WATERMARK_STREAM_BYTES
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.length;
    if (total > maxBytes) {
      stream.destroy();
      throw new Error('WATERMARK_PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export function recordContentAccessAudit(
  pool: Pool,
  params: {
    actorUserId: string;
    actorLogin: string;
    action: 'files.file.preview' | 'files.file.download';
    resourceId: string;
    versionId?: string | null;
    requestId: string;
    accessTier: FileAccessTier;
    watermark: boolean;
    watermarkText: string | null;
    via: readonly FileAccessVia[];
  }
): void {
  void pool
    .query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1::uuid, $2, $3, 'file', $4, 'success', $5, $6::jsonb)`,
      [
        params.actorUserId,
        params.actorLogin,
        params.action,
        params.resourceId,
        params.requestId,
        JSON.stringify({
          versionId: params.versionId ?? null,
          accessTier: params.accessTier,
          watermark: params.watermark,
          ...(params.watermarkText ? { watermarkText: params.watermarkText } : {}),
          via: params.via,
        }),
      ]
    )
    .catch(() => {});
}

export async function sendWatermarkedContentBuffer(params: {
  reply: FastifyReply;
  requestId: string;
  openFullStream: () => Promise<Readable>;
  fileName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  wantsDownload: boolean;
  canDownload: boolean;
  accessTier: FileAccessTier;
  watermarkText: string;
}): Promise<FastifyReply | void> {
  const {
    reply,
    requestId,
    openFullStream,
    fileName,
    extension,
    mimeType,
    sizeBytes,
    wantsDownload,
    canDownload,
    accessTier,
    watermarkText,
  } = params;

  if (wantsDownload && !canDownload) {
    return sendError(
      reply,
      403,
      'DOWNLOAD_FORBIDDEN',
      '当前访问档位为仅预览，禁止下载原文件',
      requestId
    );
  }

  // Preview-only mode closes raw byte serving for formats that cannot be watermarked inline
  if (!canDownload && !canInlineWatermarkExtension(extension, mimeType)) {
    return sendError(
      reply,
      403,
      'PREVIEW_ONLY_RAW_BLOCKED',
      '仅预览档位已关闭原文件 Range 直出，请通过受控转换预览接口查看',
      requestId
    );
  }

  if (sizeBytes > MAX_WATERMARK_STREAM_BYTES) {
    return sendError(
      reply,
      413,
      'PREVIEW_TOO_LARGE',
      '带水印受控文件输出上限为 32 MiB',
      requestId
    );
  }

  const rawStream = await openFullStream();
  const rawBuffer = await readStreamToBuffer(rawStream);
  const watermarked = applyServerWatermark(rawBuffer, {
    extension,
    mimeType,
    watermarkText,
  });

  const inlineMime = wantsDownload ? null : safeInlineMime(fileName, mimeType);
  const disposition = inlineMime ? 'inline' : 'attachment';

  // Omit Accept-Ranges & strong original ETag so HTTP Range 206 cannot splice raw unwatermarked bytes
  reply.code(200);
  reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
  reply.header('Content-Type', inlineMime ?? (mimeType || 'application/octet-stream'));
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('Content-Disposition', encodeContentDisposition(disposition, fileName));
  reply.header('Content-Length', String(watermarked.length));
  reply.header('X-Swhi-Access-Tier', accessTier);
  reply.header('X-Swhi-Watermark', encodeURIComponent(watermarkText));
  return reply.send(watermarked);
}
