import { AppManifestSchema, type AppManifest } from '@swhi/system-contracts';

/**
 * Validates and freezes a workspace application manifest at build/boot time.
 */
export function defineWorkspaceApp(manifest: AppManifest): Readonly<AppManifest> {
  const parsed = AppManifestSchema.parse(manifest);
  return Object.freeze(parsed);
}
