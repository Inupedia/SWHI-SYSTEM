import { describe, expect, it } from 'vitest';
import { assertSafeArchiveEntryPath } from './archive-safety.js';
import { resolveInsideRoot } from './path-jail.js';
import { netProbe } from './net-probe.js';
import { scoreFrecency } from './frecency.js';
import { assertContentSearchAllowed } from './content-search.js';
import { createJournalCursor, nextJournalEvent } from './journal.js';

describe('file-service-core', () => {
  it('rejects path escape and zip-slip', () => {
    expect(() => resolveInsideRoot('/data/root', '../etc/passwd')).toThrow(/PATH_ESCAPE/);
    expect(() => assertSafeArchiveEntryPath('../evil.txt', '/tmp/out')).toThrow(/ZIP_SLIP/);
    expect(() => assertSafeArchiveEntryPath('/abs.txt', '/tmp/out')).toThrow(/ZIP_SLIP/);
  });

  it('netProbe returns cached offline on timeout', async () => {
    const result = await netProbe(() => new Promise((r) => setTimeout(r, 50)), 5);
    expect(result.status).toBe('offline');
    if (result.status === 'offline') expect(result.cached).toBe(true);
  });

  it('scores frecency and gates content search', () => {
    expect(scoreFrecency({ visitCount: 10, lastVisitedAt: Date.now() })).toBeGreaterThan(1);
    expect(() => assertContentSearchAllowed('application/pdf', 100)).not.toThrow();
    expect(() => assertContentSearchAllowed('image/png', 100)).toThrow(/CONTENT_MIME/);
  });

  it('journal Lost triggers rescan', () => {
    const state = createJournalCursor(10);
    const lost = nextJournalEvent(state, { kind: 'Lost', reason: 'gap' });
    expect(lost.clientAction).toBe('rescan');
    const caught = nextJournalEvent(state, { kind: 'CaughtUp', journalSeq: 11 });
    expect(caught.clientAction).toBe('noop');
  });
});
