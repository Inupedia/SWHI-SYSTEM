import { describe, expect, it } from 'vitest';
import { FILESYSTEM_PERMISSIONS, resolveFilesystemAccess } from './permissions';

describe('resolveFilesystemAccess', () => {
  it('allows full access when permissions are null or empty (standalone / local mode)', () => {
    for (const input of [null, undefined, [] as string[]]) {
      const access = resolveFilesystemAccess(input);
      expect(access.restricted).toBe(false);
      expect(access.canViewSection('personal')).toBe(true);
      expect(access.canViewSection('nas')).toBe(true);
      expect(access.canViewSection('local')).toBe(true);
      expect(access.canUpload).toBe(true);
      expect(access.canDownload).toBe(true);
      expect(access.canEdit).toBe(true);
      expect(access.canDelete).toBe(true);
    }
  });

  it('grants full access when wildcard permission is present', () => {
    const access = resolveFilesystemAccess(['*']);
    expect(access.restricted).toBe(true);
    expect(access.canViewSection('nas')).toBe(true);
    expect(access.canUpload).toBe(true);
    expect(access.canDelete).toBe(true);
  });

  it('enforces fine-grained section and action permissions in enterprise mode', () => {
    const access = resolveFilesystemAccess([
      FILESYSTEM_PERMISSIONS.personalView,
      FILESYSTEM_PERMISSIONS.projectView,
      FILESYSTEM_PERMISSIONS.sharedView,
      FILESYSTEM_PERMISSIONS.localView,
      FILESYSTEM_PERMISSIONS.trashView,
      FILESYSTEM_PERMISSIONS.nodeUpload,
      FILESYSTEM_PERMISSIONS.nodeDownload,
    ]);

    expect(access.restricted).toBe(true);
    expect(access.canViewSection('home')).toBe(true);
    expect(access.canViewSection('personal')).toBe(true);
    expect(access.canViewSection('project')).toBe(true);
    expect(access.canViewSection('shared')).toBe(true);
    expect(access.canViewSection('local')).toBe(true);
    expect(access.canViewSection('trash')).toBe(true);
    expect(access.canViewSection('nas')).toBe(false);
    expect(access.canUpload).toBe(true);
    expect(access.canDownload).toBe(true);
    expect(access.canEdit).toBe(false);
    expect(access.canDelete).toBe(false);
  });
});
