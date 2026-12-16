export type JournalEventKind = 'Changed' | 'CaughtUp' | 'Lost' | 'Disconnected';

export type JournalEvent =
  | {
      kind: 'Changed';
      journalSeq: number;
      spaceId: string;
      parentId?: string | null;
      nodeIds?: string[];
      opKind?: string;
    }
  | {
      kind: 'CaughtUp';
      journalSeq: number;
    }
  | {
      kind: 'Lost';
      reason?: string;
    }
  | {
      kind: 'Disconnected';
      reason?: string;
    };

export interface JournalCursorState {
  journalSeq: number;
  lost: boolean;
}

export function createJournalCursor(journalSeq = 0): JournalCursorState {
  return { journalSeq, lost: false };
}

export function nextJournalEvent(
  state: JournalCursorState,
  incoming: JournalEvent
): { state: JournalCursorState; clientAction: 'apply' | 'rescan' | 'resubscribe' | 'noop' } {
  switch (incoming.kind) {
    case 'Changed':
      return {
        state: { journalSeq: incoming.journalSeq, lost: false },
        clientAction: 'apply',
      };
    case 'CaughtUp':
      return {
        state: { journalSeq: incoming.journalSeq, lost: false },
        clientAction: 'noop',
      };
    case 'Lost':
      return { state: { ...state, lost: true }, clientAction: 'rescan' };
    case 'Disconnected':
      return { state, clientAction: 'resubscribe' };
    default:
      return { state, clientAction: 'noop' };
  }
}
