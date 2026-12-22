import type { UserAvatarSpec } from '@swhi/system-contracts';
import type { ConversationMemberItem } from './api';

export interface ParsedUserProfileMeta {
  leafDept: string | null;
  fullDeptPath: string | null;
  username: string | null;
}

export interface UserProfileLookupItem {
  userId: string;
  displayName: string;
  avatar?: UserAvatarSpec | null;
  subtitle?: string | null;
  departmentName?: string | null;
  departmentPath?: string | null;
  username?: string | null;
  role?: 'owner' | 'member';
}

/**
 * Extracts structured `{ leafDept, fullDeptPath, username }` from either explicit
 * backend fields or legacy `"父部门 / 子部门 · @login"` subtitle strings.
 */
export function parseMemberProfileMeta(input: {
  subtitle?: string | null;
  departmentName?: string | null;
  departmentPath?: string | null;
  username?: string | null;
}): ParsedUserProfileMeta {
  const rawSubtitle = input.subtitle?.trim() ?? '';
  let parsedDeptPath: string | null = null;
  let parsedUsername: string | null = null;

  if (rawSubtitle) {
    const splitMatch = /^(.*?)\s*·\s*@([A-Za-z0-9._-]+)$/.exec(rawSubtitle);
    if (splitMatch) {
      parsedDeptPath = splitMatch[1]?.trim() || null;
      parsedUsername = splitMatch[2]?.trim() || null;
    } else if (rawSubtitle.startsWith('@')) {
      parsedUsername = rawSubtitle.slice(1).trim() || null;
    } else {
      parsedDeptPath = rawSubtitle;
    }
  }

  const fullDeptPath = input.departmentPath?.trim() || parsedDeptPath || null;
  const derivedLeaf = fullDeptPath
    ? (fullDeptPath.split('/').pop()?.trim() || fullDeptPath)
    : null;
  const leafDept = input.departmentName?.trim() || derivedLeaf || null;
  const username = (input.username?.replace(/^@/, '').trim() || parsedUsername) ?? null;

  return { leafDept, fullDeptPath, username };
}

export function buildMemberLookupMap(
  members: readonly ConversationMemberItem[],
  avatarByUserId?: Record<string, UserAvatarSpec | null>
): Record<string, UserProfileLookupItem> {
  const out: Record<string, UserProfileLookupItem> = {};
  for (const m of members) {
    out[m.userId] = {
      userId: m.userId,
      displayName: m.displayName,
      avatar: avatarByUserId?.[m.userId] ?? m.avatar,
      subtitle: m.subtitle,
      departmentName: m.departmentName,
      departmentPath: m.departmentPath,
      username: m.username,
      role: m.role,
    };
  }
  return out;
}
