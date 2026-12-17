import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const NodesCursorPayloadSchema = z.object({
  v: z.literal(1),
  userId: z.uuid(),
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  sort: z.enum(['name', 'updated', 'size']),
  search: z.string().max(120),
  foldersOnly: z.boolean(),
  kind: z.enum(['file', 'folder']),
  name: z.string().max(255),
  updatedAtUs: z.string().max(64).optional(),
  sizeBytes: z.number().int().min(0).optional(),
  id: z.uuid(),
});

export type NodesCursorPayload = z.infer<typeof NodesCursorPayloadSchema>;

export interface NodesCursorScope {
  userId: string;
  locationId: string;
  parentId: string | null;
  sort: 'name' | 'updated' | 'size';
  search: string;
  foldersOnly: boolean;
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', `swhi-files-cursor-v1:${secret}`)
    .update(encodedPayload, 'utf8')
    .digest('base64url');
}

export function encodeNodesCursor(payload: NodesCursorPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded, secret);
  return `${encoded}.${sig}`;
}

export function decodeAndVerifyNodesCursor(
  cursor: string,
  expected: NodesCursorScope,
  secret: string
): NodesCursorPayload | null {
  const dotIdx = cursor.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== cursor.lastIndexOf('.')) return null;

  const encoded = cursor.slice(0, dotIdx);
  const providedSig = cursor.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded, secret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const parsed = NodesCursorPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) return null;
  const payload = parsed.data;

  // Strictly enforce cursor scope binding to prevent cross-user, cross-directory, or sort tampering
  if (
    payload.userId !== expected.userId ||
    payload.locationId !== expected.locationId ||
    payload.parentId !== expected.parentId ||
    payload.sort !== expected.sort ||
    payload.search !== expected.search ||
    payload.foldersOnly !== expected.foldersOnly
  ) {
    return null;
  }

  if (payload.sort === 'updated' && !payload.updatedAtUs) return null;
  if (payload.sort === 'size' && payload.sizeBytes === undefined) return null;

  return payload;
}

/**
 * Appends a strict keyset pagination WHERE predicate matching the exact ORDER BY directions:
 * - name:    ORDER BY n.kind DESC, n.name ASC, n.id ASC
 * - updated: ORDER BY n.kind DESC, n.updated_at DESC, n.name ASC, n.id ASC
 * - size:    ORDER BY n.kind DESC, n.size_bytes DESC, n.name ASC, n.id ASC
 *
 * Returns the SQL predicate string and pushes its bound parameter values onto `params`.
 */
export function buildKeysetPredicate(cursor: NodesCursorPayload, params: unknown[]): string {
  const nameIdx = params.push(cursor.name);
  const idIdx = params.push(cursor.id);

  if (cursor.sort === 'updated') {
    const updatedIdx = params.push(cursor.updatedAtUs!);
    const afterSameKind = `(n.updated_at < $${updatedIdx}::timestamptz OR (n.updated_at = $${updatedIdx}::timestamptz AND (n.name, n.id) > ($${nameIdx}, $${idIdx}::uuid)))`;
    if (cursor.kind === 'file') {
      return `(n.kind = 'file' AND ${afterSameKind})`;
    }
    return `((n.kind = 'folder' AND ${afterSameKind}) OR n.kind = 'file')`;
  }

  if (cursor.sort === 'size') {
    const sizeIdx = params.push(cursor.sizeBytes!);
    const afterSameKind = `(n.size_bytes < $${sizeIdx}::bigint OR (n.size_bytes = $${sizeIdx}::bigint AND (n.name, n.id) > ($${nameIdx}, $${idIdx}::uuid)))`;
    if (cursor.kind === 'file') {
      return `(n.kind = 'file' AND ${afterSameKind})`;
    }
    return `((n.kind = 'folder' AND ${afterSameKind}) OR n.kind = 'file')`;
  }

  // Default: sort === 'name'
  const afterSameKind = `(n.name, n.id) > ($${nameIdx}, $${idIdx}::uuid)`;
  if (cursor.kind === 'file') {
    return `(n.kind = 'file' AND ${afterSameKind})`;
  }
  return `((n.kind = 'folder' AND ${afterSameKind}) OR n.kind = 'file')`;
}
