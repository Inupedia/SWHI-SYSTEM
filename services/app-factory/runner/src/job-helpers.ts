import { copyFile, lstat, mkdir, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';

export async function copyEvidenceTree(
  workspace: string,
  relative: string,
  target: string
): Promise<void> {
  const root = await realpath(workspace);
  const source = path.resolve(root, relative);
  const rel = path.relative(root, source);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Review input is outside the job workspace: ${relative}`);
  }
  let cursor = root;
  for (const segment of rel.split(path.sep)) {
    cursor = path.join(cursor, segment);
    if ((await lstat(cursor)).isSymbolicLink()) {
      throw new Error(`Review input contains a symbolic-link path component: ${relative}`);
    }
  }
  const sourceReal = await realpath(source);
  const realRelative = path.relative(root, sourceReal);
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
    throw new Error(`Review input resolves outside the job workspace: ${relative}`);
  }
  const visit = async (from: string, to: string): Promise<void> => {
    const info = await lstat(from);
    if (info.isSymbolicLink()) throw new Error(`Review input contains a symbolic link: ${relative}`);
    if (info.isDirectory()) {
      await mkdir(to, { recursive: true });
      for (const entry of await readdir(from, { withFileTypes: true })) {
        await visit(path.join(from, entry.name), path.join(to, entry.name));
      }
      return;
    }
    if (!info.isFile()) throw new Error(`Review input is not a regular file: ${relative}`);
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(from, to);
  };
  await visit(source, target);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function getFinalAgentJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}
