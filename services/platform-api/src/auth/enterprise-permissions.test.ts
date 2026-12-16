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
      {
        path: '/filesystem.workspace',
        meta: { perms: 'swhi:app:filesystem.workspace' },
        children: [
          { path: 'filesystem/personal', meta: { perms: 'filesystem:personal:view' } },
          { path: 'filesystem/project', meta: { perms: 'filesystem:project:view' } },
        ],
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
      'swhi:app:filesystem.workspace',
      'filesystem:personal:view',
      'filesystem:project:view',
      'filesystem:node:upload',
      'filesystem:node:download',
      'factory:models:manage',
    ];

    const summary = extractEnterpriseAuthorization(routers, getInfoPerms);
    expect(summary.isPlatformAdmin).toBe(false);
    expect(summary.appGrants).toEqual([
      {
        appId: 'production.management',
        permissions: ['pm:projects:list', 'pm:tasks:execute', 'pm:workbench:view'],
      },
      {
        appId: 'files.workspace',
        permissions: ['files:node:upload', 'files:personal:view'],
      },
      {
        appId: 'filesystem.workspace',
        permissions: [
          'filesystem:node:download',
          'filesystem:node:upload',
          'filesystem:personal:view',
          'filesystem:project:view',
        ],
      },
    ]);

    const pmPerms = summary.appGrants[0]!.permissions;
    const fsPerms = summary.appGrants[2]!.permissions;
    expect(hasPermission(pmPerms, 'pm:tasks:execute')).toBe(true);
    expect(hasPermission(pmPerms, 'pm:tasks:dispatch')).toBe(false);
    expect(hasPermission(pmPerms, 'files:node:upload')).toBe(false);
    expect(hasPermission(fsPerms, 'filesystem:node:upload')).toBe(true);
    expect(hasPermission(fsPerms, 'filesystem:nas:view')).toBe(false);
    expect(hasPermission(fsPerms, 'files:node:upload')).toBe(false);
    expect(hasPermission(['pm:*'], 'pm:tasks:dispatch')).toBe(true);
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
