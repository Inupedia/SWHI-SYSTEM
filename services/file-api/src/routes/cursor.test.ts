import { describe, expect, it } from 'vitest';
import {
  buildKeysetPredicate,
  decodeAndVerifyNodesCursor,
  encodeNodesCursor,
  type NodesCursorScope,
} from './cursor.js';

describe('Keyset cursor signing, scope binding, and SQL predicate builder', () => {
  const secret = 'test-service-secret-at-least-32-chars-long';
  const scope: NodesCursorScope = {
    userId: '11111111-1111-4111-8111-111111111111',
    locationId: 'space.project',
    parentId: '22222222-2222-4222-8222-222222222222',
    sort: 'name',
    search: '',
    foldersOnly: false,
  };

  it('round-trips a valid cursor and rejects tampered, malformed, cross-user, cross-directory, or mismatched-sort cursors', () => {
    const cursor = encodeNodesCursor(
      {
        v: 1,
        ...scope,
        kind: 'file',
        name: 'report-001.pdf',
        id: '33333333-3333-4333-8333-333333333333',
      },
      secret
    );

    const decoded = decodeAndVerifyNodesCursor(cursor, scope, secret);
    expect(decoded).not.toBeNull();
    expect(decoded?.name).toBe('report-001.pdf');

    // Tampered signature / payload
    expect(decodeAndVerifyNodesCursor(`${cursor}x`, scope, secret)).toBeNull();
    expect(decodeAndVerifyNodesCursor('not-a-cursor', scope, secret)).toBeNull();
    expect(decodeAndVerifyNodesCursor(cursor, scope, 'wrong-secret')).toBeNull();

    // Cross-user binding rejected
    expect(
      decodeAndVerifyNodesCursor(
        cursor,
        { ...scope, userId: '99999999-9999-4999-8999-999999999999' },
        secret
      )
    ).toBeNull();

    // Cross-location / cross-parent / sort / search mismatch rejected
    expect(decodeAndVerifyNodesCursor(cursor, { ...scope, locationId: 'space.personal' }, secret)).toBeNull();
    expect(decodeAndVerifyNodesCursor(cursor, { ...scope, parentId: null }, secret)).toBeNull();
    expect(decodeAndVerifyNodesCursor(cursor, { ...scope, sort: 'updated' }, secret)).toBeNull();
    expect(decodeAndVerifyNodesCursor(cursor, { ...scope, search: 'abc' }, secret)).toBeNull();
    expect(decodeAndVerifyNodesCursor(cursor, { ...scope, foldersOnly: true }, secret)).toBeNull();
  });

  it('builds exact keyset predicates for name, updated, and size sorts', () => {
    const p1: unknown[] = ['space.project'];
    const sql1 = buildKeysetPredicate(
      {
        v: 1,
        ...scope,
        kind: 'file',
        name: 'a.pdf',
        id: '33333333-3333-4333-8333-333333333333',
      },
      p1
    );
    expect(sql1).toContain("n.kind = 'file'");
    expect(sql1).toContain('(n.name, n.id) > ($2, $3::uuid)');
    expect(p1).toHaveLength(3);

    const p2: unknown[] = ['space.project'];
    const sql2 = buildKeysetPredicate(
      {
        v: 1,
        ...scope,
        sort: 'updated',
        kind: 'folder',
        name: 'Subfolder',
        updatedAtUs: '2026-12-17T08:00:00.123456Z',
        id: '33333333-3333-4333-8333-333333333333',
      },
      p2
    );
    expect(sql2).toContain("n.kind = 'folder'");
    expect(sql2).toContain("OR n.kind = 'file'");
    expect(sql2).toContain('n.updated_at < $4::timestamptz');

    const p3: unknown[] = ['space.project'];
    const sql3 = buildKeysetPredicate(
      {
        v: 1,
        ...scope,
        sort: 'size',
        kind: 'file',
        name: 'big.dwg',
        sizeBytes: 102400,
        id: '33333333-3333-4333-8333-333333333333',
      },
      p3
    );
    expect(sql3).toContain('n.size_bytes < $4::bigint');
  });
});
