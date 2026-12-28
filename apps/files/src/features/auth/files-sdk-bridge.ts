import type { WorkspaceClient } from '@swhi/system-sdk';

let activeFilesSdk: WorkspaceClient | null = null;
const listeners = new Set<(client: WorkspaceClient | null) => void>();

export function setActiveFilesWorkspaceSdk(client: WorkspaceClient | null): void {
  activeFilesSdk = client;
  for (const listener of listeners) {
    listener(client);
  }
}

export function getActiveFilesWorkspaceSdk(): WorkspaceClient | null {
  return activeFilesSdk;
}

export function subscribeFilesWorkspaceSdk(
  listener: (client: WorkspaceClient | null) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
