import { hasPermission } from '@swhi/system-sdk';
import type { BrowserSection } from '../state/useFsBrowser';

export const FILESYSTEM_PERMISSIONS = {
  personalView: 'filesystem:personal:view',
  projectView: 'filesystem:project:view',
  sharedView: 'filesystem:shared:view',
  nasView: 'filesystem:nas:view',
  localView: 'filesystem:local:view',
  trashView: 'filesystem:trash:view',
  nodeUpload: 'filesystem:node:upload',
  nodeDownload: 'filesystem:node:download',
  nodeEdit: 'filesystem:node:edit',
  nodeDelete: 'filesystem:node:delete',
} as const;

export type FilesystemPermissionCode =
  (typeof FILESYSTEM_PERMISSIONS)[keyof typeof FILESYSTEM_PERMISSIONS];

export interface FilesystemAccess {
  /** True when enterprise fine-grained permission list is active; false in local/standalone mode. */
  restricted: boolean;
  canViewSection(section: BrowserSection): boolean;
  canUpload: boolean;
  canDownload: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

const SECTION_PERMISSION: Partial<Record<BrowserSection, FilesystemPermissionCode>> = {
  personal: FILESYSTEM_PERMISSIONS.personalView,
  project: FILESYSTEM_PERMISSIONS.projectView,
  shared: FILESYSTEM_PERMISSIONS.sharedView,
  nas: FILESYSTEM_PERMISSIONS.nasView,
  local: FILESYSTEM_PERMISSIONS.localView,
  trash: FILESYSTEM_PERMISSIONS.trashView,
};

export function resolveFilesystemAccess(
  grantedPermissions: readonly string[] | null | undefined
): FilesystemAccess {
  if (!grantedPermissions || grantedPermissions.length === 0) {
    return {
      restricted: false,
      canViewSection: () => true,
      canUpload: true,
      canDownload: true,
      canEdit: true,
      canDelete: true,
    };
  }

  const check = (perm: FilesystemPermissionCode) => hasPermission(grantedPermissions, perm);

  return {
    restricted: true,
    canViewSection: (section) => {
      const required = SECTION_PERMISSION[section];
      return required ? check(required) : true;
    },
    canUpload: check(FILESYSTEM_PERMISSIONS.nodeUpload),
    canDownload: check(FILESYSTEM_PERMISSIONS.nodeDownload),
    canEdit: check(FILESYSTEM_PERMISSIONS.nodeEdit),
    canDelete: check(FILESYSTEM_PERMISSIONS.nodeDelete),
  };
}
