import { createHash } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  StorageError,
  type CompleteMultipartUploadInput,
  type UploadPartStreamInput,
  type UploadedPartResult,
} from './adapter.js';

/** Quotes bare 16+ digit integers outside JSON strings so RuoYi Snowflake ossIds never lose precision. */
export function parseSafeInt64Json(raw: string): unknown {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '-') {
      let j = i + 1;
      while (j < raw.length && raw[j]! >= '0' && raw[j]! <= '9') j++;
      const token = raw.slice(i, j);
      const next = raw[j] ?? '';
      if (/^-?\d{16,}$/.test(token) && next !== '.' && next !== 'e' && next !== 'E') {
        out += `"${token}"`;
        i = j - 1;
        continue;
      }
    }
    out += ch;
  }
  return JSON.parse(out);
}

export function createRangeSliceStream(start: number, end: number, onDone: () => void): Transform {
  let offset = 0;
  let finished = false;
  return new Transform({
    transform(chunk: Buffer, _enc, cb) {
      if (finished) {
        cb();
        return;
      }
      const chunkStart = offset;
      const chunkEnd = offset + chunk.byteLength - 1;
      offset += chunk.byteLength;
      if (chunkEnd < start) {
        cb();
        return;
      }
      const sliceFrom = Math.max(0, start - chunkStart);
      const sliceTo = Math.min(chunk.byteLength, end - chunkStart + 1);
      if (sliceTo > sliceFrom) {
        this.push(chunk.subarray(sliceFrom, sliceTo));
      }
      if (chunkEnd >= end) {
        finished = true;
        cb();
        onDone();
        this.push(null);
        return;
      }
      cb();
    },
  });
}

export class WgOssLocalStaging {
  constructor(readonly tempDir: string) {}

  async ensureDirs(): Promise<void> {
    await fsp.mkdir(path.join(this.tempDir, 'resumable'), { recursive: true });
    await fsp.mkdir(path.join(this.tempDir, 'multipart'), { recursive: true });
  }

  private resumableFilePath(id: string): string {
    const clean = id.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.tempDir, 'resumable', `${clean}.part`);
  }

  multipartDirPath(uploadId: string): string {
    const clean = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.tempDir, 'multipart', clean);
  }

  async putUploadChunk(id: string, offset: number, bytes: Buffer): Promise<void> {
    await this.ensureDirs();
    const target = this.resumableFilePath(id);
    const handle = await fsp
      .open(target, offset === 0 ? 'w' : 'r+')
      .catch(async () => fsp.open(target, 'w'));
    try {
      const st = await handle.stat();
      if (st.size !== offset) {
        throw new StorageError('SIZE_MISMATCH', `Expected chunk offset ${st.size}, got ${offset}`, 409);
      }
      await handle.write(bytes, 0, bytes.byteLength, offset);
    } finally {
      await handle.close();
    }
  }

  readResumableUpload(id: string): Readable {
    return fs.createReadStream(this.resumableFilePath(id));
  }

  async hasResumableUpload(id: string, expectedBytes: number): Promise<boolean> {
    try {
      const st = await fsp.stat(this.resumableFilePath(id));
      return st.size === expectedBytes;
    } catch {
      return false;
    }
  }

  async removeResumableUpload(id: string): Promise<void> {
    await fsp.unlink(this.resumableFilePath(id)).catch(() => {});
  }

  async removeStageTempFile(id: string): Promise<void> {
    const clean = id.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) return;
    await fsp.unlink(path.join(this.tempDir, `stage-${clean}.tmp`)).catch(() => {});
  }

  async pruneStaleStaging(maxAgeMs = 36 * 60 * 60 * 1000): Promise<number> {
    const cutoff = Date.now() - maxAgeMs;
    let removed = 0;
    const sweepDir = async (dir: string, matchPrefix?: string) => {
      const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (matchPrefix && !entry.name.startsWith(matchPrefix)) continue;
        const full = path.join(dir, entry.name);
        const st = await fsp.stat(full).catch(() => null);
        if (st && st.mtimeMs < cutoff) {
          await fsp.rm(full, { recursive: true, force: true }).catch(() => {});
          removed += 1;
        }
      }
    };
    await sweepDir(this.tempDir, 'stage-');
    await sweepDir(path.join(this.tempDir, 'resumable'));
    await sweepDir(path.join(this.tempDir, 'multipart'));
    return removed;
  }

  async uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    await this.ensureDirs();
    const dir = this.multipartDirPath(input.uploadId);
    await fsp.mkdir(dir, { recursive: true });
    const partPath = path.join(dir, `part-${String(input.partIndex).padStart(6, '0')}`);
    const hash = createHash('sha256');
    let sizeBytes = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > input.maxBytes) {
          cb(new StorageError('PAYLOAD_TOO_LARGE', 'Part exceeds maximum part size', 413));
          return;
        }
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    await pipeline(input.source, meter, fs.createWriteStream(partPath, { flags: 'w' }));
    if (input.expectedSize !== undefined && sizeBytes !== input.expectedSize) {
      await fsp.unlink(partPath).catch(() => {});
      throw new StorageError('SIZE_MISMATCH', 'Uploaded part size mismatch', 400);
    }
    const sha256 = hash.digest('hex');
    return { sizeBytes, sha256, etag: `"${sha256}"`, tempKey: partPath };
  }

  async verifyMultipartPartsPresent(
    uploadId: string,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean> {
    const dir = this.multipartDirPath(uploadId);
    for (const part of parts) {
      const p = part.tempKey || path.join(dir, `part-${String(part.partIndex).padStart(6, '0')}`);
      try {
        const st = await fsp.stat(p);
        if (st.size !== part.sizeBytes) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  async assembleMultipartFile(
    input: CompleteMultipartUploadInput
  ): Promise<{ assembledPath: string; totalWritten: number; sha256: string; dir: string }> {
    const dir = this.multipartDirPath(input.uploadId);
    const assembledPath = path.join(dir, 'assembled.bin');
    const ordered = [...input.parts].sort((a, b) => a.partIndex - b.partIndex);
    const hash = createHash('sha256');
    let totalWritten = 0;

    const out = fs.createWriteStream(assembledPath, { flags: 'w' });
    for (const part of ordered) {
      const partPath = part.tempKey || path.join(dir, `part-${String(part.partIndex).padStart(6, '0')}`);
      for await (const chunk of fs.createReadStream(partPath)) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        hash.update(buf);
        totalWritten += buf.byteLength;
        if (!out.write(buf)) {
          await new Promise<void>((resolve) => out.once('drain', resolve));
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.once('error', reject);
    });
    if (totalWritten !== input.totalSize) {
      throw new StorageError('SIZE_MISMATCH', 'Multipart assembled byte count mismatch', 400);
    }
    return { assembledPath, totalWritten, sha256: hash.digest('hex'), dir };
  }

  async cleanupMultipartDir(uploadId: string): Promise<void> {
    await fsp.rm(this.multipartDirPath(uploadId), { recursive: true, force: true }).catch(() => {});
  }
}
