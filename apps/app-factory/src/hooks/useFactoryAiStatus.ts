import { useEffect, useState } from 'react';
import type { FactoryAiStatusResponse } from '@swhi/app-factory-contracts';
import { subscribeWorkspaceSync, type WorkspaceClient } from '@swhi/system-sdk';
import { fetchFactoryAiStatus } from '../api';

export function useFactoryAiStatus(
  authenticated: boolean,
  client: WorkspaceClient | null | undefined,
  fetcher: (signal?: AbortSignal) => Promise<FactoryAiStatusResponse> = fetchFactoryAiStatus
): FactoryAiStatusResponse | null {
  const [aiStatus, setAiStatus] = useState<FactoryAiStatusResponse | null>(null);

  useEffect(() => {
    if (!authenticated) {
      setAiStatus(null);
      return;
    }

    let activeController: AbortController | null = null;
    const load = () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      void fetcher(controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setAiStatus(result);
        })
        .catch(() => {});
    };

    load();
    const unsubSync = subscribeWorkspaceSync({
      client,
      topics: ['ai.policies.changed', 'ai.models.changed'],
      focusStaleMs: 15_000,
      onRevalidate: () => load(),
    });

    return () => {
      activeController?.abort();
      unsubSync();
    };
  }, [authenticated, client, fetcher]);

  return aiStatus;
}
