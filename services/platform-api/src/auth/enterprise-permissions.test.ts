import { describe, expect, it } from 'vitest';
import { hasPermission } from '@swhi/system-contracts';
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
        ],
      },
      {
        path: '/s01.production',
        meta: { perms: 'swhi:app:s01.production' },
        children: [{ path: 's01/projects', meta: { perms: 's01:projects:list' } }],
      },
      {
        path: '/files.workspace',
        meta: { perms: 'swhi:app:files.workspace' },
        children: [{ path: 'files/personal', meta: { perms: 'files:personal:view' } }],
      },
    ];

    const summary = extractEnterpriseAuthorization(routers, ['*:*:*']);
    expect(summary.isPlatformAdmin).toBe(true);
    expect(summary.appGrants).toEqual([
      { appId: 's01.production', permissions: ['*'] },
      { appId: 'files.workspace', permissions: ['*'] },
    ]);
    expect(hasPermission(summary.appGrants[0]!.permissions, 's01:tasks:dispatch')).toBe(true);
  });

  it('isolates fine-grained button permissions per App without leaking across apps', () => {
    const routers = [
      {
        path: '/system',
        meta: { perms: 'swhi:system:access' },
        children: [{ path: 'system/desktop', meta: { perms: 'swhi:desktop:view' } }],
      },
      {
        path: '/s01.production',
        meta: { perms: 'swhi:app:s01.production' },
        children: [
          { path: 's01/workbench', meta: { perms: 's01:workbench:view' } },
          { path: 's01/projects', meta: { perms: 's01:projects:list' } },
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
      'swhi:app:s01.production',
      's01:workbench:view',
      's01:projects:list',
      's01:tasks:execute',
      'swhi:app:files.workspace',
      'files:personal:view',
      'files:node:upload',
      'factory:models:manage',
    ];

    const summary = extractEnterpriseAuthorization(routers, getInfoPerms);
    expect(summary.isPlatformAdmin).toBe(false);
    expect(summary.appGrants).toEqual([
      {
        appId: 's01.production',
        permissions: ['s01:projects:list', 's01:tasks:execute', 's01:workbench:view'],
      },
      {
        appId: 'files.workspace',
        permissions: ['files:node:upload', 'files:personal:view'],
      },
    ]);

    const s01Perms = summary.appGrants[0]!.permissions;
    expect(hasPermission(s01Perms, 's01:tasks:execute')).toBe(true);
    expect(hasPermission(s01Perms, 's01:tasks:dispatch')).toBe(false);
    expect(hasPermission(s01Perms, 'files:node:upload')).toBe(false);
    expect(hasPermission(['s01:*'], 's01:tasks:dispatch')).toBe(true);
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
});
