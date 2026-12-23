import {
  DEFAULT_BOT_AVATAR,
  isSameAvatarSpec,
  type BotAvatarSpec,
  type UserAvatarSpec,
  type WaterlineAvatarSpec,
} from '@swhi/system-contracts';

export interface AvatarEditorHistoryState {
  past: UserAvatarSpec[];
  present: UserAvatarSpec;
  future: UserAvatarSpec[];
  /** Remembers the last 2.5D Bot draft so switching modes preserves user's edits. */
  lastBot: BotAvatarSpec;
  lastWaterline: WaterlineAvatarSpec;
}

const MAX_HISTORY = 40;

export function createInitialAvatarEditorState(
  savedAvatar: UserAvatarSpec | null | undefined
): AvatarEditorHistoryState {
  const present: UserAvatarSpec = savedAvatar ?? { kind: 'monogram' };
  const lastBot: BotAvatarSpec =
    present.kind === 'bot' ? present : { ...DEFAULT_BOT_AVATAR };
  return {
    past: [],
    present,
    future: [],
    lastBot,
    lastWaterline:
      present.kind === 'waterline'
        ? present
        : { kind: 'waterline', version: 1, portrait: 'current' },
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
    lastBot: next.kind === 'bot' ? next : state.lastBot,
  };
}

export function switchAvatarMode(
  state: AvatarEditorHistoryState,
  mode: UserAvatarSpec['kind']
): AvatarEditorHistoryState {
  if (state.present.kind === mode) return state;
  if (mode === 'waterline') return pushAvatarDraft(state, state.lastWaterline);
  const next: UserAvatarSpec =
    mode === 'monogram' ? { kind: 'monogram' } : { ...state.lastBot };
  return pushAvatarDraft(state, next);
}

export function updateBotField<K extends keyof Omit<BotAvatarSpec, 'kind' | 'version'>>(
  state: AvatarEditorHistoryState,
  key: K,
  value: BotAvatarSpec[K]
): AvatarEditorHistoryState {
  const base: BotAvatarSpec =
    state.present.kind === 'bot' ? state.present : state.lastBot;
  const next: BotAvatarSpec = {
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
    lastBot: previous.kind === 'bot' ? previous : state.lastBot,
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
    lastBot: next.kind === 'bot' ? next : state.lastBot,
  };
}
