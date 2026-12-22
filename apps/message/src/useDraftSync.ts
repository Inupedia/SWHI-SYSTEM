import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { DraftUpdatedEvent, ServerConversationDraft } from '@swhi/system-contracts';
import { listConversationDrafts, saveConversationDraft } from './api';
import { segmentsToPlainText } from './chat-format';
import { EMPTY_DRAFT, type ConversationDraft } from './useMessageDispatch';

function draftFingerprint(draft: {
  segments: ConversationDraft['segments'];
  attachments: ConversationDraft['attachments'];
  replyToMessageId: string | null;
}): string {
  return JSON.stringify({
    s: draft.segments,
    a: draft.attachments,
    r: draft.replyToMessageId ?? null,
  });
}

function isLocalDraftEmpty(draft: ConversationDraft | undefined): boolean {
  if (!draft) return true;
  if (draft.attachments.length > 0 || draft.replyToMessageId) return false;
  return !draft.segments.some((s) => s.kind !== 'text' || s.text.trim().length > 0);
}

const DRAFT_SAVE_DEBOUNCE_MS = 650;

export function useDraftSync(params: {
  bootState: 'loading' | 'ready' | 'locked' | 'error';
  activeConvRef: MutableRefObject<string | null>;
  isEditingMessageRef: MutableRefObject<boolean>;
  draftsByConv: Record<string, ConversationDraft>;
  setDraftsByConv: Dispatch<SetStateAction<Record<string, ConversationDraft>>>;
  setEditorSyncNonce: Dispatch<SetStateAction<number>>;
}) {
  const {
    bootState,
    activeConvRef,
    isEditingMessageRef,
    draftsByConv,
    setDraftsByConv,
    setEditorSyncNonce,
  } = params;

  const timersByConvRef = useRef<Record<string, number>>({});
  const lastSyncedFingerprintRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const timers = timersByConvRef.current;
    return () => {
      for (const t of Object.values(timers)) window.clearTimeout(t);
    };
  }, []);

  // Load persisted cross-device drafts once authenticated session is ready
  useEffect(() => {
    if (bootState !== 'ready') return;
    let cancelled = false;
    void listConversationDrafts()
      .then((serverDrafts: ServerConversationDraft[]) => {
        if (cancelled || serverDrafts.length === 0) return;
        let touchedActive = false;
        setDraftsByConv((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const d of serverDrafts) {
            const fp = draftFingerprint({
              segments: d.segments,
              attachments: d.attachments,
              replyToMessageId: d.replyToMessageId,
            });
            lastSyncedFingerprintRef.current[d.conversationId] = fp;
            // Never overwrite a conversation where the user already typed locally before bootstrap resolved
            if (!isLocalDraftEmpty(prev[d.conversationId])) continue;
            next[d.conversationId] = {
              segments: d.segments,
              attachments: d.attachments,
              replyToMessageId: d.replyToMessageId,
              revision: (prev[d.conversationId]?.revision ?? 0) + 1,
            };
            changed = true;
            if (d.conversationId === activeConvRef.current) touchedActive = true;
          }
          return changed ? next : prev;
        });
        if (touchedActive && !isEditingMessageRef.current) {
          setEditorSyncNonce((n) => n + 1);
        }
      })
      .catch(() => {
        // Non-blocking: local drafts continue working even if draft hydration transiently fails
      });
    return () => {
      cancelled = true;
    };
  }, [activeConvRef, bootState, isEditingMessageRef, setDraftsByConv, setEditorSyncNonce]);

  const scheduleDraftSync = useCallback(
    (convId: string, draft: Omit<ConversationDraft, 'revision'>) => {
      if (isEditingMessageRef.current) return;
      const fp = draftFingerprint(draft);
      if (lastSyncedFingerprintRef.current[convId] === fp) return;

      const existingTimer = timersByConvRef.current[convId];
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }

      timersByConvRef.current[convId] = window.setTimeout(() => {
        delete timersByConvRef.current[convId];
        lastSyncedFingerprintRef.current[convId] = fp;
        void saveConversationDraft(convId, {
          segments: draft.segments,
          attachments: draft.attachments,
          replyToMessageId: draft.replyToMessageId,
        }).catch(() => {
          if (lastSyncedFingerprintRef.current[convId] === fp) {
            delete lastSyncedFingerprintRef.current[convId];
          }
        });
      }, DRAFT_SAVE_DEBOUNCE_MS);
    },
    [isEditingMessageRef]
  );

  const markDraftClearedLocally = useCallback((convId: string) => {
    const existingTimer = timersByConvRef.current[convId];
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      delete timersByConvRef.current[convId];
    }
    lastSyncedFingerprintRef.current[convId] = draftFingerprint(EMPTY_DRAFT);
  }, []);

  const applyRemoteDraftUpdate = useCallback(
    (ev: DraftUpdatedEvent) => {
      const incoming = ev.draft
        ? {
            segments: ev.draft.segments,
            attachments: ev.draft.attachments,
            replyToMessageId: ev.draft.replyToMessageId,
          }
        : EMPTY_DRAFT;
      const fp = draftFingerprint(incoming);
      if (lastSyncedFingerprintRef.current[ev.conversationId] === fp) return;
      lastSyncedFingerprintRef.current[ev.conversationId] = fp;

      setDraftsByConv((prev) => ({
        ...prev,
        [ev.conversationId]: {
          ...incoming,
          revision: (prev[ev.conversationId]?.revision ?? 0) + 1,
        },
      }));
      if (ev.conversationId === activeConvRef.current && !isEditingMessageRef.current) {
        setEditorSyncNonce((n) => n + 1);
      }
    },
    [activeConvRef, isEditingMessageRef, setDraftsByConv, setEditorSyncNonce]
  );

  const draftPreviewsByConv = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [cid, d] of Object.entries(draftsByConv)) {
      const txt = segmentsToPlainText(d.segments).trim();
      if (txt) out[cid] = txt;
      else if (d.attachments.length > 0) out[cid] = `[文件 × ${d.attachments.length}]`;
    }
    return out;
  }, [draftsByConv]);

  return {
    draftPreviewsByConv,
    scheduleDraftSync,
    markDraftClearedLocally,
    applyRemoteDraftUpdate,
  };
}
