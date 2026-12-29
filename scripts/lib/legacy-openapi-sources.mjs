import fs from 'node:fs';
import path from 'node:path';

import {
  compareCodeUnit,
  isPlainObject,
  missingTokenMessage,
  redactSecrets,
} from './legacy-openapi-cli.mjs';
import { extractOpenApiDocument, validateSourceDocument } from './legacy-openapi-sanitize.mjs';

export const DEFAULT_PROJECT_ID = '9116383';
export const DEFAULT_API_BASE = 'https://api.apifox.com';
const APIFOX_API_VERSION = '2024-03-28';

// ============================================================================
// Source Adapter 1: Direct Swagger / SpringDoc OpenAPI URLs
// ============================================================================

function resolveSwaggerAuthHeader(authHeader, bearerToken) {
  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    return authHeader.trim();
  }
  if (typeof bearerToken === 'string' && bearerToken.trim().length > 0) {
    const trimmed = bearerToken.trim();
    return /^bearer\s+/i.test(trimmed) ? trimmed : `Bearer ${trimmed}`;
  }
  return null;
}

function isSpringDocSwaggerConfig(payload) {
  return (
    isPlainObject(payload) &&
    !isPlainObject(payload.paths) &&
    Array.isArray(payload.urls) &&
    payload.urls.some(
      (item) => isPlainObject(item) && typeof item.url === 'string' && item.url.trim().length > 0
    )
  );
}

async function fetchJsonFromUrl(url, { authorization, fetchImpl }) {
  const headers = { Accept: 'application/json' };
  if (authorization) headers.Authorization = authorization;

  let response;
  try {
    response = await fetchImpl(url, { method: 'GET', headers });
  } catch (error) {
    throw new Error(
      `❌ 拉取 Swagger / OpenAPI 失败 (${url}): ${redactSecrets(
        error instanceof Error ? error.message : String(error),
        authorization
      )}`
    );
  }

  const text = await response.text();
  const ok =
    typeof response.ok === 'boolean'
      ? response.ok
      : response.status >= 200 && response.status < 300;
  if (!ok) {
    const snippet = redactSecrets(text.trim().slice(0, 500), authorization);
    throw new Error(
      `❌ 拉取 Swagger / OpenAPI 失败 (${url}, HTTP ${String(response.status)})${snippet ? `: ${snippet}` : ''}`
    );
  }

  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`❌ Swagger / OpenAPI 响应不是有效 JSON (${url})`);
  }
}

/**
 * Fetches one or more Swagger / OpenAPI 3.x endpoints.
 * Automatically expands SpringDoc / Knife4j `swagger-config` payloads (`{ urls: [{ name, url }] }`).
 */
export async function fetchOpenApiFromSwaggerUrls({
  urls,
  authHeader,
  bearerToken,
  fetchImpl = globalThis.fetch,
}) {
  const normalizedUrls = (Array.isArray(urls) ? urls : [urls])
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean);
  if (normalizedUrls.length === 0) {
    throw new Error('❌ 未提供有效的 --swagger-url 地址');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('❌ 当前 Node 运行时不支持 fetch，请使用 Node 22 或更高版本');
  }

  const authorization = resolveSwaggerAuthHeader(authHeader, bearerToken);
  const documents = [];
  const visitedUrls = new Set();

  for (const rawUrl of normalizedUrls) {
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw new Error(`❌ 无效的 Swagger URL: ${rawUrl}`);
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error(`❌ 仅支持 http/https 协议的 Swagger URL: ${rawUrl}`);
    }
    const canonicalUrl = parsedUrl.toString();
    if (visitedUrls.has(canonicalUrl)) continue;
    visitedUrls.add(canonicalUrl);

    const payload = await fetchJsonFromUrl(canonicalUrl, { authorization, fetchImpl });

    if (isSpringDocSwaggerConfig(payload)) {
      for (const entry of payload.urls) {
        if (!isPlainObject(entry) || typeof entry.url !== 'string' || !entry.url.trim()) continue;
        const resolvedChildUrl = new URL(entry.url.trim(), canonicalUrl).toString();
        if (visitedUrls.has(resolvedChildUrl)) continue;
        visitedUrls.add(resolvedChildUrl);
        const childPayload = await fetchJsonFromUrl(resolvedChildUrl, { authorization, fetchImpl });
        const doc = extractOpenApiDocument(childPayload);
        documents.push({
          id: resolvedChildUrl,
          name:
            typeof entry.name === 'string' && entry.name.trim()
              ? entry.name.trim()
              : resolvedChildUrl,
          doc,
        });
      }
      continue;
    }

    const doc = extractOpenApiDocument(payload);
    documents.push({
      id: canonicalUrl,
      name: doc.info?.title || canonicalUrl,
      doc,
    });
  }

  if (documents.length === 0) {
    throw new Error('❌ 未从 Swagger URL 获取到任何有效的 OpenAPI 3.x 文档');
  }
  return documents;
}

// ============================================================================
// Source Adapter 2: Local JSON Files
// ============================================================================

export function loadOpenApiFromFiles(inputFiles) {
  const documents = [];
  for (const file of inputFiles) {
    const absoluteInput = path.resolve(process.cwd(), file);
    if (!fs.existsSync(absoluteInput)) {
      throw new Error(`❌ 离线输入文件不存在: ${absoluteInput}`);
    }
    const rawText = fs.readFileSync(absoluteInput, 'utf8').replace(/^\uFEFF/, '');
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      throw new Error(
        `❌ 离线输入文件不是有效 JSON: ${absoluteInput} (${
          error instanceof Error ? error.message : String(error)
        })`
      );
    }
    const doc = extractOpenApiDocument(parsed);
    documents.push({
      id: absoluteInput,
      name: path.basename(file),
      doc,
    });
  }
  return documents;
}

// ============================================================================
// Source Adapter 3: Apifox Open API (Optional Fallback)
// ============================================================================

export async function exportOpenApiFromApifox({
  token,
  projectId = DEFAULT_PROJECT_ID,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
  moduleId,
}) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error(missingTokenMessage());
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('❌ 当前 Node 运行时不支持 fetch，请使用 Node 22 或更高版本');
  }

  const base = apiBase.replace(/\/+$/, '');
  const url = `${base}/v1/projects/${encodeURIComponent(projectId)}/export-openapi`;
  const requestHeaders = {
    Authorization: `Bearer ${token.trim()}`,
    'X-Apifox-Api-Version': APIFOX_API_VERSION,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const requestBody = {
    ...(moduleId === undefined ? {} : { moduleId }),
    scope: { type: 'ALL' },
    options: {
      includeApifoxExtensionProperties: false,
      addFoldersToTags: true,
    },
    oasVersion: '3.1',
    exportFormat: 'JSON',
  };

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(requestBody),
    });
  } catch (error) {
    throw new Error(
      `❌ 调用 Apifox Open API 失败: ${redactSecrets(
        error instanceof Error ? error.message : String(error),
        token
      )}`
    );
  }

  const responseText = await response.text();
  const ok =
    typeof response.ok === 'boolean'
      ? response.ok
      : response.status >= 200 && response.status < 300;
  if (!ok) {
    const snippet = redactSecrets(responseText.trim().slice(0, 500), token);
    throw new Error(
      `❌ Apifox Open API 导出失败 (HTTP ${String(response.status)})${snippet ? `: ${snippet}` : ''}`
    );
  }

  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch {
    throw new Error('❌ Apifox Open API 返回的内容不是有效 JSON');
  }
  return extractOpenApiDocument(payload);
}

async function listApifoxModules({
  token,
  projectId = DEFAULT_PROJECT_ID,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
}) {
  const base = apiBase.replace(/\/+$/, '');
  const url = `${base}/api/v1/projects/${encodeURIComponent(projectId)}/modules`;
  const requestHeaders = {
    Authorization: `Bearer ${token.trim()}`,
    'X-Apifox-Api-Version': APIFOX_API_VERSION,
    Accept: 'application/json',
  };
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: requestHeaders,
    });
    const ok =
      typeof response.ok === 'boolean'
        ? response.ok
        : response.status >= 200 && response.status < 300;
    if (!ok) return null;
    const payload = JSON.parse(await response.text());
    if (!isPlainObject(payload) || payload.success !== true || !Array.isArray(payload.data)) {
      return null;
    }
    const modules = [];
    for (const item of payload.data) {
      if (!isPlainObject(item)) continue;
      if (typeof item.id !== 'number' && typeof item.id !== 'string') continue;
      if (String(item.id).length === 0) continue;
      modules.push({
        id: item.id,
        name: typeof item.name === 'string' ? item.name : '',
        type: typeof item.type === 'string' ? item.type : '',
      });
    }
    return modules.length > 0 ? modules : null;
  } catch {
    return null;
  }
}

export async function exportOpenApiModulesFromApifox({
  token,
  projectId = DEFAULT_PROJECT_ID,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error(missingTokenMessage());
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('❌ 当前 Node 运行时不支持 fetch，请使用 Node 22 或更高版本');
  }

  const modules = await listApifoxModules({
    token,
    projectId,
    apiBase,
    fetchImpl,
  });
  if (!modules) {
    const doc = await exportOpenApiFromApifox({
      token,
      projectId,
      apiBase,
      fetchImpl,
    });
    return [{ id: null, name: null, type: null, doc }];
  }

  const sortedModules = [...modules].sort((a, b) => {
    const aNumber = Number(a.id);
    const bNumber = Number(b.id);
    if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && aNumber !== bNumber) {
      return aNumber - bNumber;
    }
    return compareCodeUnit(String(a.id), String(b.id));
  });

  const documents = [];
  for (const mod of sortedModules) {
    let doc;
    try {
      doc = await exportOpenApiFromApifox({
        token,
        projectId,
        apiBase,
        fetchImpl,
        moduleId: mod.id,
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      throw new Error(
        `❌ Apifox 模块「${mod.name || String(mod.id)}」导出失败: ${redactSecrets(rawMessage, token)}`
      );
    }
    documents.push({
      id: mod.id,
      name: mod.name,
      type: mod.type,
      doc: validateSourceDocument(doc),
    });
  }
  return documents;
}
