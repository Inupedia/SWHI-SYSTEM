import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppManifestSchema } from '@swhi/system-contracts';
import { upsertFirstPartyAppWithGrants } from './register-official-app.js';

export interface RegisterFactoryAppInput {
  connectionString: string;
  factoryOrigin: string;
  grantLogins: string[];
}

export interface RegisterFactoryAppResult {
  appId: string;
  revision: number;
  granted: number;
}

/**
 * Registers the first-party App Factory workspace and grants it to the
 * authorized employees. Idempotent: re-running only grants newly active users
 * and bumps the revision when the manifest actually changes.
 */
export async function registerFactoryApp(
  input: RegisterFactoryAppInput
): Promise<RegisterFactoryAppResult> {
  const manifest = AppManifestSchema.parse({
    schemaVersion: 1,
    id: 'factory.workspace',
    version: '0.1.0',
    name: '应用工厂',
    description: '用自然语言创建、试用并安装系统原生应用',
    aliases: ['App Factory', 'AppFactory'],
    icon: 'icon:tools',
    accentColor: '#2f6feb',
    category: 'engineering',
    trustMode: 'trusted_internal',
    entry: `${input.factoryOrigin}/`,
    allowedOrigins: [input.factoryOrigin],
    defaultRoute: '/',
    window: {
      defaultMode: 'normal',
      defaultWidth: 1120,
      defaultHeight: 760,
      minWidth: 720,
      minHeight: 560,
      singleton: true,
      resizable: true,
      maximizable: true,
    },
    sandbox: { allowSameOrigin: true, allowForms: true },
    appearance: { support: 'full' },
    capabilities: [
      'session:summary',
      'theme:read',
      'window:title',
      'navigation:open-app',
      'ai:assist',
    ],
    widgets: [],
    sdkVersion: { min: 1, max: 1 },
  });

  return upsertFirstPartyAppWithGrants({
    connectionString: input.connectionString,
    manifest,
    originForAudit: input.factoryOrigin,
    auditAction: 'catalog.factory.workspace.register',
    grantQuery:
      input.grantLogins.length > 0
        ? {
            sql: `SELECT id, login FROM users WHERE status = 'active' AND login = ANY($1::text[])`,
            params: [input.grantLogins],
          }
        : {
            sql: `SELECT DISTINCT u.id, u.login
                  FROM users u
                  JOIN user_roles r ON r.user_id = u.id
                  WHERE u.status = 'active' AND r.role_name IN ('employee', 'platform_admin')`,
          },
  });
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  const connectionString =
    process.env.DATABASE_URL || process.env.DATABASE_MIGRATION_URL || '';
  const factoryOrigin = process.env.FACTORY_PUBLIC_ORIGIN || '';
  const grantLogins = (process.env.FACTORY_APP_GRANT_LOGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!connectionString || !factoryOrigin) {
    console.error(
      'Usage: set DATABASE_URL and FACTORY_PUBLIC_ORIGIN (optional FACTORY_APP_GRANT_LOGINS=a,b).'
    );
    process.exit(1);
  }
  registerFactoryApp({ connectionString, factoryOrigin, grantLogins })
    .then((result) => {
      console.log(
        `[register:app-factory] ${result.appId} revision=${result.revision} grants=${result.granted}`
      );
    })
    .catch((error) => {
      console.error(
        '[register:app-factory] Failed:',
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    });
}
