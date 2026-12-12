import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, stat, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import type { ArtifactRef } from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import { newId } from '../domain/ids.js';

export class ArtifactPathError extends Error {}

export function resolveInside(root: string, relative: string): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, relative);
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new ArtifactPathError('Artifact path escapes the trusted artifact root');
  }
  return resolved;
}

export async function hashFile(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function hashDirectory(dirPath: string): Promise<string> {
  const hash = createHash('sha256');
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(dirPath, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) {
        await walk(next);
      } else if (entry.isFile()) {
        hash.update(`${next.split(path.sep).join('/')}\0`);
        hash.update(await readFile(path.join(dirPath, next)));
      }
    }
  };
  await walk('');
  return hash.digest('hex');
}

export async function directorySize(dirPath: string): Promise<number> {
  let total = 0;
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(dirPath, relative), { withFileTypes: true });
    for (const entry of entries) {
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) total += (await stat(path.join(dirPath, next))).size;
    }
  };
  await walk('');
  return total;
}

export async function assertArtifactFile(
  artifactRoot: string,
  ref: ArtifactRef
): Promise<{ absolutePath: string; sha256: string; size: number }> {
  const absolutePath = resolveInside(artifactRoot, ref.relativePath);
  const info = await stat(absolutePath).catch(() => null);
  if (!info?.isFile()) throw new ArtifactPathError(`Missing artifact file: ${ref.relativePath}`);
  const sha256 = await hashFile(absolutePath);
  if (sha256 !== ref.sha256) {
    throw new ArtifactPathError(`Artifact digest mismatch: ${ref.relativePath}`);
  }
  return { absolutePath, sha256, size: info.size };
}

export async function recordArtifact(
  pool: Pool,
  config: AppFactoryConfig,
  input: {
    jobId: string;
    creationId: string;
    versionId?: string | null;
    ref: ArtifactRef;
  }
): Promise<void> {
  const verified = await assertArtifactFile(config.artifactRoot, input.ref);
  await pool.query(
    `INSERT INTO factory_artifacts (
       id, job_id, creation_id, version_id, kind, sha256, size, relative_path, media_type
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (job_id, kind, sha256) DO NOTHING`,
    [
      newId(),
      input.jobId,
      input.creationId,
      input.versionId ?? null,
      input.ref.kind,
      verified.sha256,
      verified.size,
      input.ref.relativePath,
      input.ref.mediaType,
    ]
  );
}

export async function copyDirectory(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  const entries = await readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDirectory(source, target);
    else if (entry.isFile()) {
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    }
  }
}

export async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temp, filePath);
}
