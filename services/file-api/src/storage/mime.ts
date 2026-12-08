import path from 'node:path';

const EXTENSION_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  markdown: 'text/markdown; charset=utf-8',
  json: 'application/json; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  tsv: 'text/tab-separated-values; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  yaml: 'text/yaml; charset=utf-8',
  yml: 'text/yaml; charset=utf-8',
  ts: 'text/plain; charset=utf-8',
  tsx: 'text/plain; charset=utf-8',
  js: 'text/plain; charset=utf-8',
  sql: 'text/plain; charset=utf-8',
  log: 'text/plain; charset=utf-8',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  dwg: 'application/acad',
  dxf: 'image/vnd.dxf',
  ifc: 'application/x-step',
  geojson: 'application/geo+json',
  zip: 'application/zip',
  '7z': 'application/x-7z-compressed',
};

export function extractExtension(filename: string): string {
  const base = path.basename(filename);
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase().slice(0, 24);
}

export function inferMimeType(filename: string, providedMime?: string): string {
  const ext = extractExtension(filename);
  if (ext && EXTENSION_MIME[ext]) {
    return EXTENSION_MIME[ext]!;
  }
  const clean = providedMime?.trim().toLowerCase();
  if (clean && clean !== 'application/octet-stream' && /^[a-z0-9.+-]+\/[a-z0-9.+-]+/.test(clean)) {
    return clean.slice(0, 120);
  }
  return 'application/octet-stream';
}

export function sanitizeNodeName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (trimmed === '.' || trimmed === '..') return null;
  // Disallow path separators, NUL bytes, and ASCII control characters
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 127 || trimmed[i] === '/' || trimmed[i] === '\\') {
      return null;
    }
  }
  return trimmed;
}

const INLINE_MIME = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'text/plain', 'text/markdown', 'application/json', 'text/csv',
  'text/tab-separated-values', 'text/yaml', 'video/mp4', 'video/webm',
  'audio/mpeg', 'audio/wav', 'audio/ogg',
]);

export const inlineImageFormats = Object.entries(EXTENSION_MIME)
  .filter(([, mime]) => mime.startsWith('image/') && INLINE_MIME.has(mime))
  .map(([extension, mime]) => `${extension}:${mime}`);

export function safeInlineMime(filename: string, storedMime: string): string | null {
  const knownMime = EXTENSION_MIME[extractExtension(filename)];
  const storedType = storedMime.split(';')[0]?.trim().toLowerCase();
  if (!knownMime || storedType !== knownMime.split(';')[0] || !storedType || !INLINE_MIME.has(storedType)) {
    return null;
  }
  // Quick Look renders these as text. A direct navigation receives the same inert type.
  return storedType.startsWith('text/') || storedType === 'application/json'
    ? 'text/plain; charset=utf-8'
    : knownMime;
}
