export const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;

export function isValidSha256(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX_REGEX.test(value);
}

/**
 * Strictly parses both URLs and compares exact Origin (`scheme://host[:port]`).
 * Prevents prefix bypasses such as `https://app.example.evil.com` matching `https://app.example`.
 */
export function hasExactOrigin(entryUrl: string, expectedOrigin: string): boolean {
  try {
    return new URL(entryUrl).origin === new URL(expectedOrigin).origin;
  } catch {
    return false;
  }
}

export function validateManifestOriginBinding(
  manifest: { id?: unknown; version?: unknown; entry?: unknown; allowedOrigins?: unknown },
  expected: { appId: string; version: string; officialOrigin: string }
): string[] {
  const errors: string[] = [];
  if (manifest.id !== expected.appId) {
    errors.push(`Manifest id 不匹配（期望 ${expected.appId}）`);
  }
  if (manifest.version !== expected.version) {
    errors.push(`Manifest version 不匹配（期望 ${expected.version}）`);
  }
  if (typeof manifest.entry !== 'string' || !hasExactOrigin(manifest.entry, expected.officialOrigin)) {
    errors.push('Manifest entry 不是合法 URL 或不在分配的正式 Origin');
  }
  if (
    !Array.isArray(manifest.allowedOrigins) ||
    manifest.allowedOrigins.length !== 1 ||
    manifest.allowedOrigins[0] !== expected.officialOrigin
  ) {
    errors.push('Manifest allowedOrigins 必须仅包含分配的正式 Origin');
  }
  return errors;
}

export function validateBuildReportBinding(
  report: Record<string, unknown>,
  expected: { sourceSha256: string | null; distSha256: string | null; manifestSha256: string | null }
): string[] {
  const errors: string[] = [];
  if (!expected.sourceSha256 || report.sourceSha256 !== expected.sourceSha256) {
    errors.push('build-report.json sourceSha256 与当前构建不一致或缺失');
  }
  if (!expected.distSha256 || report.distSha256 !== expected.distSha256) {
    errors.push('build-report.json distSha256 与当前构建不一致或缺失');
  }
  if (!expected.manifestSha256 || report.manifestSha256 !== expected.manifestSha256) {
    errors.push('build-report.json manifestSha256 与当前构建不一致或缺失');
  }
  return errors;
}

export function validateQaReportBinding(
  report: Record<string, unknown>,
  expected: { engine: 'chromium' | 'webkit'; distSha256: string | null; version?: string }
): string[] {
  const errors: string[] = [];
  const label = `qa-report-${expected.engine}.json`;
  if (report.engine !== expected.engine) {
    errors.push(`${label} engine 字段不匹配（期望 ${expected.engine}）`);
  }
  if (expected.version && report.version !== expected.version) {
    errors.push(`${label} version 与 Job 不一致`);
  }
  if (!expected.distSha256 || report.artifactSha256 !== expected.distSha256) {
    errors.push(`${label} artifactSha256 未绑定到当前 distSha256`);
  }
  if (report.failed !== 0) {
    errors.push(`${label} 存在失败用例或缺少 failed=0 字段`);
  }
  const results = report.results;
  if (!Array.isArray(results) || results.length === 0) {
    errors.push(`${label} 缺少非空 results 验收结果列表`);
  } else if (results.some((entry) => (entry as { status?: string })?.status === 'fail')) {
    errors.push(`${label} results 中包含 status=fail 的条目`);
  }
  return errors;
}
