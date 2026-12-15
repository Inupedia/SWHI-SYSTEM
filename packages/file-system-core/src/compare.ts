import type { FsEntry } from '@swhi/file-system-contracts';

export const TIME_TOLERANCE_MS = 2000;

export type CompareMark = 'Unique' | 'Newer' | 'Older' | 'Differs' | 'Same';

export function compareFolders(
  left: readonly FsEntry[],
  right: readonly FsEntry[]
): Map<string, CompareMark> {
  const rightByName = new Map(right.map((e) => [e.name.toLowerCase(), e]));
  const marks = new Map<string, CompareMark>();
  const seenRight = new Set<string>();

  for (const l of left) {
    const key = l.name.toLowerCase();
    const r = rightByName.get(key);
    if (!r) {
      marks.set(l.id, 'Unique');
      continue;
    }
    seenRight.add(key);
    const lt = l.modifiedAt ? Date.parse(l.modifiedAt) : 0;
    const rt = r.modifiedAt ? Date.parse(r.modifiedAt) : 0;
    if (Math.abs(lt - rt) <= TIME_TOLERANCE_MS && (l.sizeBytes ?? 0) === (r.sizeBytes ?? 0)) {
      marks.set(l.id, 'Same');
    } else if (lt - rt > TIME_TOLERANCE_MS) {
      marks.set(l.id, 'Newer');
    } else if (rt - lt > TIME_TOLERANCE_MS) {
      marks.set(l.id, 'Older');
    } else {
      marks.set(l.id, 'Differs');
    }
  }

  for (const r of right) {
    if (!seenRight.has(r.name.toLowerCase())) marks.set(r.id, 'Unique');
  }
  return marks;
}
