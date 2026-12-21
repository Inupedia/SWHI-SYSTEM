import {
  DEFAULT_PINECONE_AVATAR,
  isSameAvatarSpec,
  type PineconeAvatarSpec,
  type UserAvatarSpec,
  type WaterlineAvatarSpec,
} from '@swhi/system-contracts';

export interface AvatarEditorHistoryState {
  past: UserAvatarSpec[];
  present: UserAvatarSpec;
  future: UserAvatarSpec[];
  /** Remembers the last Pinecone draft so switching Monogram -> Pinecone restores user's edits. */
  lastPinecone: PineconeAvatarSpec;
  lastWaterline: WaterlineAvatarSpec;
}

const MAX_HISTORY = 40;

export function createInitialAvatarEditorState(
  savedAvatar: UserAvatarSpec | null | undefined
): AvatarEditorHistoryState {
  const present: UserAvatarSpec = savedAvatar ?? { kind: 'monogram' };
  const lastPinecone: PineconeAvatarSpec =
    present.kind === 'pinecone' ? present : { ...DEFAULT_PINECONE_AVATAR };
  return {
    past: [],
    present,
    future: [],
    lastPinecone,
    lastWaterline: present.kind === 'waterline' ? present : { kind: 'waterline', version: 1, portrait: 'current' },
  };
}

export function pushAvatarDraft(
  state: AvatarEditorHistoryState,
  next: UserAvatarSpec
): AvatarEditorHistoryState {
  if (isSameAvatarSpec(state.present, next)) {
    return state;
  }
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    past,
    present: next,
    future: [],
    lastWaterline: next.kind === 'waterline' ? next : state.lastWaterline,
    lastPinecone: next.kind === 'pinecone' ? next : state.lastPinecone,
  };
}

export function switchAvatarMode(
  state: AvatarEditorHistoryState,
  mode: UserAvatarSpec['kind']
): AvatarEditorHistoryState {
  if (state.present.kind === mode) return state;
  if (mode === 'waterline') return pushAvatarDraft(state, state.lastWaterline);
  const next: UserAvatarSpec =
    mode === 'monogram' ? { kind: 'monogram' } : { ...state.lastPinecone };
  return pushAvatarDraft(state, next);
}

export function updatePineconeField<K extends keyof Omit<PineconeAvatarSpec, 'kind' | 'version'>>(
  state: AvatarEditorHistoryState,
  key: K,
  value: PineconeAvatarSpec[K]
): AvatarEditorHistoryState {
  const base: PineconeAvatarSpec =
    state.present.kind === 'pinecone' ? state.present : state.lastPinecone;
  const next: PineconeAvatarSpec = {
    ...base,
    [key]: value,
  };
  return pushAvatarDraft(state, next);
}

export function undoAvatarDraft(state: AvatarEditorHistoryState): AvatarEditorHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1]!;
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, MAX_HISTORY),
    lastWaterline: previous.kind === 'waterline' ? previous : state.lastWaterline,
    lastPinecone: previous.kind === 'pinecone' ? previous : state.lastPinecone,
  };
}

export function redoAvatarDraft(state: AvatarEditorHistoryState): AvatarEditorHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0]!;
  return {
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future: state.future.slice(1),
    lastWaterline: next.kind === 'waterline' ? next : state.lastWaterline,
    lastPinecone: next.kind === 'pinecone' ? next : state.lastPinecone,
  };
}
