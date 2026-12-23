import { parseUserAvatarSpec, type UserAvatarSpec } from '@swhi/system-contracts';

const STORAGE_KEY = 'swhi.login.avatar-hints.v1';
const MAX_ENTRIES = 12;

interface StoredHintMap {
  order: string[];
  avatars: Record<string, UserAvatarSpec | null>;
}

function normalizeLoginKey(login: string): string {
  return login.trim().toLowerCase();
}

function readMap(): StoredHintMap {
  if (typeof window === 'undefined') return { order: [], avatars: {} };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { order: [], avatars: {} };
    const parsed = JSON.parse(raw) as Partial<StoredHintMap>;
    if (!Array.isArray(parsed.order) || !parsed.avatars || typeof parsed.avatars !== 'object') {
      return { order: [], avatars: {} };
    }
    const cleanAvatars: Record<string, UserAvatarSpec | null> = {};
    const cleanOrder: string[] = [];
    for (const key of parsed.order) {
      if (typeof key !== 'string' || !key) continue;
      const spec = parsed.avatars[key];
      const valid = spec === null ? null : parseUserAvatarSpec(spec);
      cleanAvatars[key] = valid && valid.kind !== 'monogram' ? valid : null;
      cleanOrder.push(key);
    }
    return { order: cleanOrder.slice(-MAX_ENTRIES), avatars: cleanAvatars };
  } catch {
    return { order: [], avatars: {} };
  }
}

function writeMap(map: StoredHintMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readCachedLoginAvatar(login: string): {
  hit: boolean;
  avatar: UserAvatarSpec | null;
} {
  const key = normalizeLoginKey(login);
  if (!key) return { hit: false, avatar: null };
  const map = readMap();
  if (!(key in map.avatars)) return { hit: false, avatar: null };
  return { hit: true, avatar: map.avatars[key] ?? null };
}

export function writeCachedLoginAvatar(
  logins: readonly (string | undefined | null)[],
  avatar: UserAvatarSpec | null | undefined
): void {
  const keys = logins
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map(normalizeLoginKey);
  if (keys.length === 0) return;

  const value = avatar && avatar.kind !== 'monogram' ? avatar : null;
  const map = readMap();
  for (const key of keys) {
    map.avatars[key] = value;
    map.order = [...map.order.filter((k) => k !== key), key];
  }
  while (map.order.length > MAX_ENTRIES) {
    const oldest = map.order.shift();
    if (oldest) delete map.avatars[oldest];
  }
  writeMap(map);
}

export async function lookupLoginAvatarWithCache(
  login: string,
  fetcher: (login: string, signal?: AbortSignal) => Promise<UserAvatarSpec | null>,
  signal?: AbortSignal
): Promise<UserAvatarSpec | null> {
  const avatar = await fetcher(login, signal);
  writeCachedLoginAvatar([login], avatar);
  return avatar;
}
