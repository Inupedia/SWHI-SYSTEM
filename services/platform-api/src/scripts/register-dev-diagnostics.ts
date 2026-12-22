import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppManifestSchema } from '@swhi/system-contracts';
import { upsertFirstPartyAppWithGrants } from './register-official-app.js';

export interface RegisterDiagnosticsAppInput {
  connectionString: string;
  diagnosticsOrigin: string;
  grantLogins: string[];
}

export interface RegisterDiagnosticsAppResult {
  appId: string;
  revision: number;
  granted: number;
}

/**
 * Registers the opt-in first-party Gateway & Integration Diagnostics app (`dev.diagnostics`).
 * Security default: grants ONLY `platform_admin` users unless explicit `grantLogins`
 * are passed via `DIAGNOSTICS_APP_GRANT_LOGINS` (never grants all regular employees by default).
 */
export async function registerDiagnosticsApp(
  input: RegisterDiagnosticsAppInput
): Promise<RegisterDiagnosticsAppResult> {
  const origin = new URL(input.diagnosticsOrigin).origin;
  const manifest = AppManifestSchema.parse({
    schemaVersion: 1,
    id: 'dev.diagnostics',
    version: '0.1.0',
    name: '网关与联调诊断',
    description: '跨团队服务转发链路自检、实时代理追踪与白名单只读契约试调',
    aliases: ['Diagnostics', 'Dev Diagnostics', '联调诊断', '网关诊断'],
    icon: 'icon:terminal',
    accentColor: '#0284c7',
    category: 'engineering',
    trustMode: 'trusted_internal',
    entry: `${origin}/`,
    allowedOrigins: [origin],
    defaultRoute: '/',
    window: {
      defaultMode: 'normal',
      defaultWidth: 1180,
      defaultHeight: 760,
      minWidth: 780,
      minHeight: 560,
      singleton: true,
      resizable: true,
      maximizable: true,
    },
    sandbox: { allowSameOrigin: true, allowForms: true },
    appearance: { support: 'full' },
    capabilities: ['session:summary', 'theme:read', 'window:title'],
    widgets: [],
    sdkVersion: { min: 1, max: 1 },
  });

  return upsertFirstPartyAppWithGrants({
    connectionString: input.connectionString,
    manifest,
    originForAudit: origin,
    auditAction: 'catalog.dev.diagnostics.register',
    grantQuery:
      input.grantLogins.length > 0
        ? {
            sql: `SELECT DISTINCT u.id, u.login
                  FROM users u
                  LEFT JOIN user_roles r ON r.user_id = u.id
                  WHERE u.status = 'active'
                    AND (r.role_name = 'platform_admin' OR u.login = ANY($1::text[]))`,
            params: [input.grantLogins],
          }
        : {
            sql: `SELECT DISTINCT u.id, u.login
                  FROM users u
                  INNER JOIN user_roles r ON r.user_id = u.id
                  WHERE u.status = 'active' AND r.role_name = 'platform_admin'`,
          },
  });
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  const connectionString =
    process.env.DATABASE_URL || process.env.DATABASE_MIGRATION_URL || '';
  const diagnosticsOrigin = process.env.DIAGNOSTICS_PUBLIC_ORIGIN || '';
  const grantLogins = (process.env.DIAGNOSTICS_APP_GRANT_LOGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!connectionString || !diagnosticsOrigin) {
    console.error(
      'Usage: set DATABASE_URL and DIAGNOSTICS_PUBLIC_ORIGIN (optional DIAGNOSTICS_APP_GRANT_LOGINS=a,b).'
    );
    process.exit(1);
  }
  registerDiagnosticsApp({ connectionString, diagnosticsOrigin, grantLogins })
    .then((result) => {
      console.log(
        `[register:dev-diagnostics] ${result.appId} revision=${result.revision} grants=${result.granted}`
      );
    })
    .catch((error) => {
      console.error(
        '[register:dev-diagnostics] Failed:',
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    });
}
