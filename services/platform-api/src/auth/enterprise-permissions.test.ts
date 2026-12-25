import { describe, expect, it } from 'vitest';
import {
  SYSTEM_STORAGE_PERMISSIONS,
  canAccessSystemStorage,
  hasPermission,
  hasSystemPermission,
} from '@swhi/system-contracts';
import { decryptUpstreamToken, encryptUpstreamToken } from './crypto.js';
import { extractEnterpriseAuthorization } from './enterprise-client.js';

describe('extractEnterpriseAuthorization & hasPermission', () => {
  it('grants wildcard permissions and platform_admin when swhi:admin:access and *:*:* are present', () => {
    const routers = [
      {
        path: '/system',
        meta: { perms: 'swhi:system:access' },
        children: [
          { path: 'system/desktop', meta: { perms: 'swhi:desktop:view' } },
          { path: 'system/admin', meta: { perms: 'swhi:admin:access' } },
          { path: 'system/storage', meta: { perms: 'swhi:admin:storage:view' } },
        ],
      },
      {
        path: '/production.management',
        meta: { perms: 'swhi:app:production.management' },
        children: [{ path: 'pm/projects', meta: { perms: 'pm:projects:list' } }],
      },
      {
        path: '/files.workspace',
        meta: { perms: 'swhi:app:files.workspace' },
        children: [{ path: 'files/personal', meta: { perms: 'files:personal:view' } }],
      },
    ];

    const summary = extractEnterpriseAuthorization(routers, ['*:*:*']);
    expect(summary.isPlatformAdmin).toBe(true);
    expect(
      hasSystemPermission(
        { roles: ['employee', 'platform_admin'], systemPermissions: summary.systemPermissions },
        SYSTEM_STORAGE_PERMISSIONS.switchBackend
      )
    ).toBe(true);
    expect(summary.appGrants).toEqual([
      { appId: 'production.management', permissions: ['*'] },
      { appId: 'files.workspace', permissions: ['*'] },
    ]);
    expect(hasPermission(summary.appGrants[0]!.permissions, 'pm:tasks:dispatch')).toBe(true);
  });

  it('isolates fine-grained button permissions per App without leaking across apps', () => {
    const routers = [
      {
        path: '/system',
        meta: { perms: 'swhi:system:access' },
        children: [{ path: 'system/desktop', meta: { perms: 'swhi:desktop:view' } }],
      },
      {
        path: '/production.management',
        meta: { perms: 'swhi:app:production.management' },
        children: [
          { path: 'pm/workbench', meta: { perms: 'pm:workbench:view' } },
          { path: 'pm/projects', meta: { perms: 'pm:projects:list' } },
        ],
      },
      {
        path: '/files.workspace',
        meta: { perms: 'swhi:app:files.workspace' },
        children: [{ path: 'files/personal', meta: { perms: 'files:personal:view' } }],
      },
    ];

    const getInfoPerms = [
      'swhi:system:access',
      'swhi:desktop:view',
      'swhi:app:production.management',
      'pm:workbench:view',
      'pm:projects:list',
      'pm:tasks:execute',
      'swhi:app:files.workspace',
      'files:personal:view',
      'files:node:upload',
      'factory:models:manage',
    ];

    const summary = extractEnterpriseAuthorization(routers, getInfoPerms);
    expect(summary.isPlatformAdmin).toBe(false);
    expect(summary.systemPermissions).toEqual(['swhi:desktop:view', 'swhi:system:access']);
    expect(
      canAccessSystemStorage({
        roles: ['employee'],
        systemPermissions: summary.systemPermissions,
      })
    ).toBe(false);
    expect(summary.appGrants).toEqual([
      {
        appId: 'production.management',
        permissions: ['pm:projects:list', 'pm:tasks:execute', 'pm:workbench:view'],
      },
      {
        appId: 'files.workspace',
        permissions: ['files:node:upload', 'files:personal:view'],
      },
    ]);

    const pmPerms = summary.appGrants[0]!.permissions;
    expect(hasPermission(pmPerms, 'pm:tasks:execute')).toBe(true);
    expect(hasPermission(pmPerms, 'pm:tasks:dispatch')).toBe(false);
    expect(hasPermission(pmPerms, 'files:node:upload')).toBe(false);
    expect(hasPermission(['pm:*'], 'pm:tasks:dispatch')).toBe(true);
  });

  it('auto-grants companion ai.workspace when enterprise user holds factory.workspace without explicit ai.workspace menu yet', () => {
    const routers = [
      {
        path: '/factory.workspace',
        meta: { perms: 'swhi:app:factory.workspace' },
      },
    ];
    const summary = extractEnterpriseAuthorization(routers, ['*:*:*']);
    expect(summary.appGrants).toEqual([
      { appId: 'factory.workspace', permissions: ['*'] },
      { appId: 'ai.workspace', permissions: ['*'] },
    ]);
  });

  it('encrypts and decrypts upstream tokens with AES-256-GCM and rejects tampering or wrong secrets', () => {
    const secret = 'swhi-test-csrf-secret-at-least-32-chars';
    const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sample.signature';
    const enc1 = encryptUpstreamToken(secret, token);
    const enc2 = encryptUpstreamToken(secret, token);

    expect(enc1).not.toContain(token);
    expect(enc1).not.toBe(enc2);
    expect(decryptUpstreamToken(secret, enc1)).toBe(token);
    expect(decryptUpstreamToken('wrong-secret-value-at-least-32-chars', enc1)).toBeNull();
    expect(decryptUpstreamToken(secret, enc1.slice(0, -2) + 'xx')).toBeNull();
    expect(decryptUpstreamToken(secret, 'invalid')).toBeNull();
  });

  it('enforces granular system storage switch permission and strips storage buttons if storage menu is disabled', () => {
    const adminRoutersWithStorage = [
      {
        path: '/system',
        meta: { perms: 'swhi:system:access' },
        children: [
          { path: 'system/desktop', meta: { perms: 'swhi:desktop:view' } },
          { path: 'system/admin', meta: { perms: 'swhi:admin:access' } },
          { path: 'system/storage', meta: { perms: 'swhi:admin:storage:view' } },
        ],
      },
    ];
    const adminSummary = extractEnterpriseAuthorization(adminRoutersWithStorage, [
      'swhi:admin:storage:switch',
      'swhi:admin:storage:nas',
    ]);
    expect(
      hasSystemPermission(
        { roles: ['employee', 'platform_admin'], systemPermissions: adminSummary.systemPermissions },
        SYSTEM_STORAGE_PERMISSIONS.switchBackend
      )
    ).toBe(true);
    expect(
      hasSystemPermission(
        { roles: ['employee', 'platform_admin'], systemPermissions: adminSummary.systemPermissions },
        SYSTEM_STORAGE_PERMISSIONS.manageBlobs
      )
    ).toBe(false);

    // If system/storage menu is omitted from getRouters (unchecked or disabled), orphan button perms do not leak
    const routersWithoutStorage = [
      {
        path: '/system',
        meta: { perms: 'swhi:system:access' },
        children: [{ path: 'system/admin', meta: { perms: 'swhi:admin:access' } }],
      },
    ];
    const stripped = extractEnterpriseAuthorization(routersWithoutStorage, [
      'swhi:admin:storage:switch',
    ]);
    expect(
      canAccessSystemStorage({
        roles: ['employee', 'platform_admin'],
        systemPermissions: stripped.systemPermissions,
      })
    ).toBe(false);
  });
});
