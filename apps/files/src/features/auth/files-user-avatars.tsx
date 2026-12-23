import { useSyncExternalStore } from 'react';
import { parseUserAvatarSpec, type UserAvatarSpec } from '@swhi/system-contracts';
import {
  UserAvatar,
  type BotAvatarInteractiveMode,
  type UserAvatarSize,
} from '@swhi/system-ui';

type AvatarMap = Readonly<Record<string, UserAvatarSpec | null>>;

let store: Record<string, UserAvatarSpec | null> = {};
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): AvatarMap {
  return store;
}

function normalizeKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function upsertFilesUserAvatar(
  keys: readonly (string | null | undefined)[],
  rawAvatar: unknown
): void {
  const parsed = rawAvatar === null ? null : parseUserAvatarSpec(rawAvatar);
  let changed = false;
  const next = { ...store };
  for (const rawKey of keys) {
    const key = normalizeKey(rawKey);
    if (!key) continue;
    if (next[key] !== parsed) {
      next[key] = parsed;
      changed = true;
    }
  }
  if (changed) {
    store = next;
    emit();
  }
}

export function upsertFilesDirectoryAvatars(
  entries: ReadonlyArray<{
    id?: string | null;
    login?: string | null;
    enterpriseLogin?: string | null;
    avatar?: unknown;
  }>
): void {
  let changed = false;
  const next = { ...store };
  for (const entry of entries) {
    if (entry.avatar === undefined) continue;
    const parsed = entry.avatar === null ? null : parseUserAvatarSpec(entry.avatar);
    for (const rawKey of [entry.id, entry.login, entry.enterpriseLogin]) {
      const key = normalizeKey(rawKey);
      if (!key) continue;
      if (next[key] !== parsed) {
        next[key] = parsed;
        changed = true;
      }
    }
  }
  if (changed) {
    store = next;
    emit();
  }
}

export function resolveFilesUserAvatar(
  map: AvatarMap,
  userId?: string | null,
  login?: string | null
): UserAvatarSpec | null {
  const idKey = normalizeKey(userId);
  if (idKey && idKey in map) return map[idKey] ?? null;
  const loginKey = normalizeKey(login);
  if (loginKey && loginKey in map) return map[loginKey] ?? null;
  return null;
}

export function FilesUserAvatar({
  userId,
  login,
  displayName,
  size = '2xs',
  interactive = 'static',
  className,
}: {
  userId?: string | null;
  login?: string | null;
  displayName: string;
  size?: UserAvatarSize;
  interactive?: BotAvatarInteractiveMode;
  className?: string;
}) {
  const map = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const avatar = resolveFilesUserAvatar(map, userId, login);
  return (
    <UserAvatar
      avatar={avatar}
      displayName={displayName}
      seed={userId || login || displayName}
      size={size}
      interactive={interactive}
      decorative
      className={className}
    />
  );
}
