export const CONTENT_SEARCH_POLICY = {
  timeoutMs: 3_000,
  maxHits: 200,
  maxExtractBytes: 1_048_576,
  allowedMimePrefixes: ['text/', 'application/pdf', 'application/json'] as const,
} as const;

export function assertContentSearchAllowed(mimeType: string | undefined, extractBytes: number): void {
  if (extractBytes > CONTENT_SEARCH_POLICY.maxExtractBytes) {
    throw new Error('CONTENT_EXTRACT_TOO_LARGE');
  }
  const mime = mimeType ?? '';
  const ok = CONTENT_SEARCH_POLICY.allowedMimePrefixes.some((prefix) => mime.startsWith(prefix));
  if (!ok) {
    throw new Error('CONTENT_MIME_NOT_INDEXABLE');
  }
}
