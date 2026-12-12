import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export interface ReleaseBundleHealth {
  ok: boolean;
  indexBytes: number;
  checkedAssets: string[];
  missingAssets: string[];
  jsAssetCount: number;
  cssAssetCount: number;
  reason?: string;
}

const SCRIPT_SRC_RE = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
const LINK_TAG_RE = /<link\b[^>]*>/gi;
const ATTR_REL_RE = /\brel\s*=\s*["']([^"']+)["']/i;
const ATTR_HREF_RE = /\bhref\s*=\s*["']([^"']+)["']/i;

function normalizeLocalAssetPath(rawRef: string): string | null {
  const trimmed = rawRef.trim();
  if (!trimmed) return null;
  if (/^(?:https?:|data:|blob:|javascript:|mailto:|\/\/)/i.test(trimmed)) {
    return null;
  }
  const withoutHash = trimmed.split('#')[0] ?? '';
  const withoutQuery = withoutHash.split('?')[0] ?? '';
  if (!withoutQuery) return null;
  let rel = withoutQuery;
  if (rel.startsWith('/__gw/app/')) {
    rel = rel.slice('/__gw/app/'.length);
  } else if (rel.startsWith('./')) {
    rel = rel.slice(2);
  } else if (rel.startsWith('/')) {
    rel = rel.slice(1);
  }
  return rel || null;
}

/**
 * Verifies that a built release directory is actually servable and complete:
 * - `index.html` exists and is non-empty HTML
 * - Every local JS/CSS/modulepreload asset referenced by `index.html` resolves
 *   inside `releaseDir`, exists on disk, and is non-empty
 * - At least one non-empty JS bundle is present and readable
 */
export async function verifyReleaseBundleHealth(releaseDir: string): Promise<ReleaseBundleHealth> {
  const root = path.resolve(releaseDir);
  const indexPath = path.join(root, 'index.html');
  const indexInfo = await stat(indexPath).catch(() => null);
  if (!indexInfo?.isFile() || indexInfo.size <= 0) {
    return {
      ok: false,
      indexBytes: 0,
      checkedAssets: [],
      missingAssets: ['index.html'],
      jsAssetCount: 0,
      cssAssetCount: 0,
      reason: '缺少非空入口文件 index.html',
    };
  }

  let html: string;
  try {
    html = await readFile(indexPath, 'utf8');
  } catch {
    return {
      ok: false,
      indexBytes: indexInfo.size,
      checkedAssets: [],
      missingAssets: ['index.html'],
      jsAssetCount: 0,
      cssAssetCount: 0,
      reason: '无法读取入口文件 index.html',
    };
  }

  if (!/<(?:!doctype\s+html|html|script|div)\b/i.test(html)) {
    return {
      ok: false,
      indexBytes: indexInfo.size,
      checkedAssets: [],
      missingAssets: [],
      jsAssetCount: 0,
      cssAssetCount: 0,
      reason: 'index.html 内容不是有效 HTML 文档',
    };
  }

  const assetRefs = new Set<string>();
  const jsRefs = new Set<string>();
  const cssRefs = new Set<string>();

  for (const match of html.matchAll(SCRIPT_SRC_RE)) {
    const normalized = normalizeLocalAssetPath(match[1] ?? '');
    if (normalized) {
      assetRefs.add(normalized);
      jsRefs.add(normalized);
    }
  }

  for (const match of html.matchAll(LINK_TAG_RE)) {
    const tag = match[0];
    const rel = (tag.match(ATTR_REL_RE)?.[1] ?? '').toLowerCase();
    const href = tag.match(ATTR_HREF_RE)?.[1] ?? '';
    if (!href) continue;
    const isStylesheet = /\bstylesheet\b/.test(rel);
    const isModulePreload = /\bmodulepreload\b/.test(rel);
    if (!isStylesheet && !isModulePreload) continue;
    const normalized = normalizeLocalAssetPath(href);
    if (normalized) {
      assetRefs.add(normalized);
      if (isStylesheet) cssRefs.add(normalized);
      if (isModulePreload) jsRefs.add(normalized);
    }
  }

  const checkedAssets: string[] = [];
  const missingAssets: string[] = [];
  let validJsCount = 0;
  let validCssCount = 0;

  for (const asset of assetRefs) {
    const resolved = path.resolve(root, asset);
    if (!resolved.startsWith(`${root}${path.sep}`)) {
      missingAssets.push(asset);
      continue;
    }
    const info = await stat(resolved).catch(() => null);
    if (!info?.isFile() || info.size <= 0) {
      missingAssets.push(asset);
      continue;
    }
    checkedAssets.push(asset);
    if (jsRefs.has(asset) || /\.(?:m?js)$/.test(asset)) validJsCount += 1;
    if (cssRefs.has(asset) || /\.css$/.test(asset)) validCssCount += 1;
  }

  if (missingAssets.length > 0) {
    return {
      ok: false,
      indexBytes: indexInfo.size,
      checkedAssets,
      missingAssets,
      jsAssetCount: validJsCount,
      cssAssetCount: validCssCount,
      reason: `入口引用的静态资源缺失或为空：${missingAssets.slice(0, 4).join(', ')}`,
    };
  }

  if (validJsCount === 0) {
    return {
      ok: false,
      indexBytes: indexInfo.size,
      checkedAssets,
      missingAssets: [],
      jsAssetCount: 0,
      cssAssetCount: validCssCount,
      reason: '入口 index.html 未引用可执行的本地 JS 产物',
    };
  }

  return {
    ok: true,
    indexBytes: indexInfo.size,
    checkedAssets,
    missingAssets: [],
    jsAssetCount: validJsCount,
    cssAssetCount: validCssCount,
  };
}
