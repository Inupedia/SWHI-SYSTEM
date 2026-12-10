import type { WorkspaceClient } from '@swhi/system-sdk';

/**
 * Narrow view of the Host SDK additions owned by the System integration task.
 * `packages/system-sdk` does not declare `factory.*` yet, so every call is
 * optional-chained and unsupported Hosts receive an honest fallback message.
 */
export interface FactoryHostSdk {
  openPreview?: (input: { previewId: string }) => Promise<void>;
  refreshCatalog?: () => Promise<void>;
}

export function getFactoryHostSdk(client: WorkspaceClient | null): FactoryHostSdk | null {
  if (!client) return null;
  const candidate = (client as unknown as { factory?: unknown }).factory;
  if (typeof candidate !== 'object' || candidate === null) return null;
  return candidate as FactoryHostSdk;
}

export async function openPreviewInHost(
  client: WorkspaceClient | null,
  previewId: string
): Promise<'opened' | 'unsupported'> {
  const factory = getFactoryHostSdk(client);
  const openPreview = factory?.openPreview;
  if (typeof openPreview !== 'function') return 'unsupported';
  await openPreview.call(factory, { previewId });
  return 'opened';
}

export async function refreshCatalogInHost(
  client: WorkspaceClient | null
): Promise<'ok' | 'unsupported' | 'failed'> {
  const factory = getFactoryHostSdk(client);
  const refreshCatalog = factory?.refreshCatalog;
  if (typeof refreshCatalog !== 'function') return 'unsupported';
  try {
    await refreshCatalog.call(factory);
    return 'ok';
  } catch {
    return 'failed';
  }
}
