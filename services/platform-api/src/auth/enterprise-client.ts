import {
  constants,
  createCipheriv,
  createPublicKey,
  publicEncrypt,
  randomBytes,
} from 'node:crypto';
import { z } from 'zod';
import { sha256Hex } from './crypto.js';

export function loadEnterpriseConfig(env: NodeJS.ProcessEnv, production: boolean) {
  if (env.AUTH_PROVIDER === undefined || env.AUTH_PROVIDER === 'local') return null;
  if (env.AUTH_PROVIDER !== 'enterprise') throw new Error('Invalid AUTH_PROVIDER');
  const settings = z
    .object({
      ENTERPRISE_BASE_URL: z.string().url(),
      ENTERPRISE_APP_ID: z.string().trim().min(1).max(128),
      ENTERPRISE_TENANT_ID: z.string().trim().min(1).max(128).default('000000'),
      ENTERPRISE_PUBLIC_KEY: z.string().trim().min(1),
    })
    .parse(env);
  const url = new URL(settings.ENTERPRISE_BASE_URL);
  if (
    (url.protocol !== 'https:' && (production || url.protocol !== 'http:')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('ENTERPRISE_BASE_URL requires a trusted HTTP(S) endpoint (HTTPS in production)');
  }
  const publicKey = createPublicKey({
    key: Buffer.from(settings.ENTERPRISE_PUBLIC_KEY, 'base64'),
    format: 'der',
    type: 'spki',
  });
  if (publicKey.asymmetricKeyType !== 'rsa') throw new Error('ENTERPRISE_PUBLIC_KEY must be RSA');
  const baseUrl = url.href.replace(/\/+$/, '');
  const tenantId = settings.ENTERPRISE_TENANT_ID;
  const appId = settings.ENTERPRISE_APP_ID;
  const realm = 'enterprise:' + sha256Hex(JSON.stringify([baseUrl, appId, tenantId]));
  return { baseUrl, tenantId, appId, publicKey, realm };
}

export type EnterpriseConfig = NonNullable<ReturnType<typeof loadEnterpriseConfig>>;

export class IdentityUnavailable extends Error {
  constructor() {
    super('Enterprise identity service unavailable');
  }
}

const envelope = z.object({ code: z.number(), data: z.unknown().optional() });
const loginData = z.object({
  loginStatus: z.literal(true),
  app_id: z.string(),
  access_token: z.string().min(1).max(16384),
  expire_in: z.coerce.number().int().positive(),
});
const profileData = z.object({
  user: z.object({
    userId: z.union([
      z.string().regex(/^[1-9]\d{0,18}$/),
      z.number().int().positive().transform(String),
    ]),
    tenantId: z.string(),
    userName: z.string().trim().min(1).max(64),
    nickName: z.string().trim().nullish(),
    status: z.string(),
    deptId: z
      .union([z.string().trim(), z.number().int().nonnegative().transform(String)])
      .nullish(),
    deptName: z.string().trim().nullish(),
    dept: z
      .object({
        deptName: z.string().trim().nullish(),
      })
      .passthrough()
      .nullish(),
    roles: z
      .array(
        z
          .object({
            roleKey: z.string().trim().nullish(),
          })
          .passthrough()
      )
      .nullish(),
  }),
  roles: z.array(z.string()).optional().default([]),
  permissions: z.array(z.string()).optional().default([]),
});

interface EnterpriseRouterNode {
  path?: string;
  meta?: { perms?: string | null } | null;
  children?: EnterpriseRouterNode[] | null;
}

const APP_PERM_PREFIX = 'swhi:app:';
const APP_ID_PATTERN = /^[a-z][a-z0-9._-]{1,63}$/;
const PLATFORM_ADMIN_MENU_PERM = 'swhi:admin:access';
const STORAGE_VIEW_MENU_PERM = 'swhi:admin:storage:view';

export interface EnterpriseAppGrant {
  appId: string;
  permissions: string[];
}

export interface EnterpriseAuthorizationSummary {
  isPlatformAdmin: boolean;
  systemPermissions: string[];
  appGrants: EnterpriseAppGrant[];
}

function collectNodePerms(node: EnterpriseRouterNode, target: Set<string>): void {
  const perm = typeof node.meta?.perms === 'string' ? node.meta.perms.trim() : '';
  if (perm) target.add(perm);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      if (child && typeof child === 'object') {
        collectNodePerms(child, target);
      }
    }
  }
}

function resolveRouterAppId(node: EnterpriseRouterNode): string | null {
  const perm = typeof node.meta?.perms === 'string' ? node.meta.perms.trim() : '';
  if (perm.startsWith(APP_PERM_PREFIX)) {
    const candidate = perm.slice(APP_PERM_PREFIX.length);
    if (APP_ID_PATTERN.test(candidate)) return candidate;
  }
  const rawPath = typeof node.path === 'string' ? node.path.trim().replace(/^\/+/, '') : '';
  if (rawPath.includes('.') && APP_ID_PATTERN.test(rawPath)) {
    return rawPath;
  }
  return null;
}

function isSystemRouterNode(node: EnterpriseRouterNode, subtreePerms: ReadonlySet<string>): boolean {
  const rawPath = typeof node.path === 'string' ? node.path.trim().replace(/^\/+/, '') : '';
  if (rawPath === 'system' || rawPath.startsWith('system/')) return true;
  for (const perm of subtreePerms) {
    if (perm.startsWith('swhi:') && !perm.startsWith(APP_PERM_PREFIX)) return true;
  }
  return false;
}

/**
 * Translates an enterprise `GET /system/menu/getRouters` tree + `getInfo.permissions`
 * into SWHI's host system permissions and App-isolated permission grants.
 */
export function extractEnterpriseAuthorization(
  routers: unknown,
  allPermissions: readonly string[]
): EnterpriseAuthorizationSummary {
  if (!Array.isArray(routers)) {
    return { isPlatformAdmin: false, systemPermissions: [], appGrants: [] };
  }

  const normalizedAll = allPermissions
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter((p) => p.length > 0 && p.length <= 100);
  const hasWildcard = normalizedAll.includes('*:*:*') || normalizedAll.includes('*');

  let isPlatformAdmin = false;
  let hasSystemRouter = false;
  const systemMenuPerms = new Set<string>();
  const grantMap = new Map<string, Set<string>>();

  for (const raw of routers) {
    if (!raw || typeof raw !== 'object') continue;
    const node = raw as EnterpriseRouterNode;
    const subtreePerms = new Set<string>();
    collectNodePerms(node, subtreePerms);
    if (subtreePerms.has(PLATFORM_ADMIN_MENU_PERM)) {
      isPlatformAdmin = true;
    }

    const appId = resolveRouterAppId(node);
    if (!appId) {
      if (isSystemRouterNode(node, subtreePerms)) {
        hasSystemRouter = true;
        for (const perm of subtreePerms) {
          if (!perm.startsWith(APP_PERM_PREFIX)) {
            systemMenuPerms.add(perm);
          }
        }
      }
      continue;
    }

    const appPerms = grantMap.get(appId) ?? new Set<string>();
    if (hasWildcard) {
      appPerms.add('*');
    } else {
      const prefixes = new Set<string>([`${appId}:`]);
      for (const perm of subtreePerms) {
        if (perm.startsWith(APP_PERM_PREFIX)) continue;
        appPerms.add(perm);
        const colonIdx = perm.indexOf(':');
        if (colonIdx > 0) {
          prefixes.add(perm.slice(0, colonIdx + 1));
        }
      }
      for (const perm of normalizedAll) {
        if (perm.startsWith(APP_PERM_PREFIX)) continue;
        for (const prefix of prefixes) {
          if (perm.startsWith(prefix)) {
            appPerms.add(perm);
            break;
          }
        }
      }
    }
    grantMap.set(appId, appPerms);
  }

  const systemPerms = new Set<string>(systemMenuPerms);
  const hasAdminMenu = systemMenuPerms.has(PLATFORM_ADMIN_MENU_PERM);
  const hasStorageMenu = systemMenuPerms.has(STORAGE_VIEW_MENU_PERM);

  if (hasWildcard) {
    if (hasStorageMenu) {
      systemPerms.add('swhi:admin:storage:*');
    }
    if (hasAdminMenu) {
      systemPerms.add('swhi:admin:apps:*');
      systemPerms.add('swhi:admin:users:*');
      systemPerms.add('swhi:admin:audit:*');
    }
    if (systemMenuPerms.has('swhi:desktop:view')) {
      systemPerms.add('swhi:preferences:*');
      systemPerms.add('swhi:widgets:*');
      systemPerms.add('swhi:notifications:*');
    }
  } else if (hasSystemRouter) {
    for (const perm of normalizedAll) {
      if (!perm.startsWith('swhi:') || perm.startsWith(APP_PERM_PREFIX)) continue;
      if (perm.startsWith('swhi:admin:storage:')) {
        if (hasStorageMenu) systemPerms.add(perm);
      } else if (perm.startsWith('swhi:admin:')) {
        if (hasAdminMenu) systemPerms.add(perm);
      } else {
        systemPerms.add(perm);
      }
    }
  }

  if (grantMap.has('factory.workspace') && !grantMap.has('ai.workspace')) {
    grantMap.set(
      'ai.workspace',
      new Set<string>(hasWildcard ? ['*'] : [...(grantMap.get('factory.workspace') ?? [])])
    );
  }

  return {
    isPlatformAdmin,
    systemPermissions: [...systemPerms].sort(),
    appGrants: [...grantMap.entries()].map(([appId, perms]) => ({
      appId,
      permissions: [...perms].sort(),
    })),
  };
}

// Match the existing enterprise @ApiEncrypt wire format. Never send plaintext as a fallback.
function encryptedRequest(config: EnterpriseConfig, username: string, password: string) {
  const key = Buffer.from(randomBytes(24).toString('base64'), 'ascii');
  const wrapped = publicEncrypt(
    { key: config.publicKey, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(key.toString('base64'), 'ascii')
  );
  const cipher = createCipheriv('aes-256-ecb', key, null);
  const payload = JSON.stringify({
    username,
    password,
    appId: config.appId,
    tenantId: config.tenantId,
    grantType: 'password',
    deviceType: 'pc',
    checkType: 1,
    extendStr: {},
  });
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'encrypt-key': wrapped.toString('base64') },
    body: Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]).toString('base64'),
  };
}

async function request(url: string, options: RequestInit) {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new IdentityUnavailable();
  const result = envelope.parse(await response.json());
  if (result.code === 401 || result.code === 403) return null;
  if (result.code !== 200) {
    // The identity service also uses business error 500 for failed password verification.
    if (result.code === 500 && options.method === 'POST') return null;
    throw new IdentityUnavailable();
  }
  return result.data;
}

export interface EnterpriseIdentitySnapshot {
  subject: string;
  login: string;
  displayName: string;
  deptId?: string | null;
  deptName?: string | null;
  enterpriseRoles: string[];
  isPlatformAdmin: boolean;
  systemPermissions: string[];
  appGrants: EnterpriseAppGrant[];
}

export async function fetchEnterpriseAuthorization(
  config: EnterpriseConfig,
  accessToken: string,
  expected?: { login?: string; subject?: string }
): Promise<EnterpriseIdentitySnapshot | null> {
  try {
    const authHeaders = {
      authorization: 'Bearer ' + accessToken,
      appid: config.appId,
    };
    const data = await request(config.baseUrl + '/system/user/getInfo', {
      headers: authHeaders,
    });
    if (data === null) return null;
    const { user, roles, permissions } = profileData.parse(data);
    if (
      user.tenantId !== config.tenantId ||
      user.status !== '0' ||
      (expected?.login !== undefined && user.userName.toLowerCase() !== expected.login.toLowerCase()) ||
      (expected?.subject !== undefined && user.userId !== expected.subject)
    )
      return null;
    const routers = await request(config.baseUrl + '/system/menu/getRouters', {
      headers: authHeaders,
    });
    if (routers === null) return null;
    const authorization = extractEnterpriseAuthorization(routers, permissions);
    const name = user.nickName || user.userName;
    const cleanDeptId = user.deptId?.trim() || null;
    const rawDeptName = user.deptName?.trim() || user.dept?.deptName?.trim() || null;
    const cleanDeptName = rawDeptName ? rawDeptName.slice(0, 160) : null;
    const rawRoleKeys = [
      ...roles,
      ...(Array.isArray(user.roles) ? user.roles.map((r) => r.roleKey ?? '') : []),
    ];
    const cleanRoles = [
      ...new Set(
        rawRoleKeys
          .map((r) => (typeof r === 'string' ? r.trim() : ''))
          .filter((r) => r.length > 0 && r.length <= 120)
      ),
    ]
      .sort()
      .slice(0, 64);
    return {
      subject: user.userId,
      login: user.userName,
      displayName: name.slice(0, 80).replace(/[\uD800-\uDBFF]$/, ''),
      deptId: cleanDeptId,
      deptName: cleanDeptName,
      enterpriseRoles: cleanRoles,
      isPlatformAdmin: authorization.isPlatformAdmin,
      systemPermissions: authorization.systemPermissions,
      appGrants: authorization.appGrants,
    };
  } catch {
    // Never propagate upstream response bodies, token headers or validation inputs.
    throw new IdentityUnavailable();
  }
}

export async function authenticateEnterprise(config: EnterpriseConfig, login: string, password: string) {
  const started = Date.now();
  try {
    const response = await request(
      config.baseUrl + '/auth/login',
      encryptedRequest(config, login, password)
    );
    if (
      response === null ||
      z.object({ loginStatus: z.literal(false) }).safeParse(response).success
    )
      return null;
    const token = loginData.parse(response);
    if (token.app_id !== config.appId) throw new IdentityUnavailable();
    const snapshot = await fetchEnterpriseAuthorization(config, token.access_token, { login });
    if (!snapshot) return null;
    const expiresAt = started + token.expire_in * 1000;
    if (expiresAt <= Date.now()) throw new IdentityUnavailable();
    return {
      ...snapshot,
      expiresAt,
      upstreamToken: token.access_token,
    };
  } catch {
    // Never propagate upstream response bodies, token headers or validation inputs.
    throw new IdentityUnavailable();
  }
}
