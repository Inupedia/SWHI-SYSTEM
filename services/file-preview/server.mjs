/* global AbortController, AbortSignal */
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const socket = process.env.FILE_PREVIEW_SOCKET || '/run/swhi-preview/office.sock';
const converter = process.env.SOFFICE_PATH || 'soffice';
const supported = new Set(['doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp']);
const maxInput = 32 * 1024 * 1024;
const maxOutput = 80 * 1024 * 1024;
const profilePolicy = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
  <item oor:path="/org.openoffice.Office.Common/Security/Scripting">
    <prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop>
  </item>
</oor:items>`;

let active = 0;
const server = http.createServer(async (request, reply) => {
  const extension = request.url?.slice(1) ?? '';
  if (request.method !== 'POST' || !supported.has(extension)) return reply.writeHead(404).end();
  const declared = Number(request.headers['content-length']);
  if (declared > maxInput) return reply.writeHead(413).end();
  if (active >= 2) return reply.writeHead(429, { 'Retry-After': '3' }).end();
  active += 1;
  const controller = new AbortController();
  const onClose = () => { if (!reply.writableFinished) controller.abort(); };
  reply.once('close', onClose);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]);
  let temporary;
  try {
    temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'files-office-'));
    const source = path.join(temporary, `input.${extension}`);
    const profile = path.join(temporary, 'profile');
    await fs.mkdir(path.join(profile, 'user'), { recursive: true });
    await fs.writeFile(path.join(profile, 'user', 'registrymodifications.xcu'), profilePolicy, 'utf-8');
    let length = 0;
    const meter = new Transform({
      transform(chunk, _encoding, callback) {
        length += chunk.byteLength;
        callback(length > maxInput ? new Error('Office preview input is too large') : null, chunk);
      },
    });
    await pipeline(request, meter, createWriteStream(source, { flags: 'wx' }), { signal });
    await execute(converter, [
      `-env:UserInstallation=${pathToFileURL(profile).href}`,
      '--headless', '--nologo', '--nodefault', '--norestore', '--convert-to', 'pdf', '--outdir', temporary, source,
    ], { signal, killSignal: 'SIGKILL', maxBuffer: 128 * 1024, cwd: temporary });
    const output = path.join(temporary, 'input.pdf');
    const stat = await fs.stat(output);
    if (!stat.isFile() || stat.size < 1 || stat.size > maxOutput) return reply.writeHead(422).end();
    reply.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': stat.size });
    await pipeline(createReadStream(output), reply, { signal });
  } catch {
    if (!reply.headersSent && !reply.destroyed) reply.writeHead(signal.aborted ? 504 : 422).end();
  } finally {
    reply.removeListener('close', onClose);
    if (temporary) await fs.rm(temporary, { recursive: true, force: true });
    active -= 1;
  }
});
server.requestTimeout = 65_000;
const oldSocket = await fs.lstat(socket).catch((err) => {
  if (err.code !== 'ENOENT') throw err;
  return null;
});
if (oldSocket?.isSocket()) await fs.unlink(socket);
server.listen(socket, () => { void fs.chmod(socket, 0o600); });
process.on('SIGTERM', () => server.close());
