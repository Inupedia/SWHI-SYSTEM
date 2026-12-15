import { CONTENT_SEARCH_LIMITS } from '@swhi/file-system-contracts';

export const CONTENT_SEARCH_POLICY = CONTENT_SEARCH_LIMITS;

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
