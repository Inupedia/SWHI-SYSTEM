import { useCallback, useEffect, useRef, useState } from 'react';
import type { StorageLocation } from '@swhi/system-contracts';
import { fetchNode, resolveFileReference } from '../../api';
import type { Directory } from '../navigator/useFilesNavigation';
import type { PreviewTarget } from '../preview/types';
import {
  buildPreviewTargetFromResolvedReference,
  type AvailableReferenceResolution,
  type ReferenceIntentRoute,
} from './files-intent';
import type { ReferenceUnavailableReason } from './ReferenceDirectViews';

export type ReferenceViewState =
  | { status: 'resolving'; intent: ReferenceIntentRoute }
  | {
      status: 'unavailable';
      reason: ReferenceUnavailableReason;
      message: string;
      intent?: ReferenceIntentRoute;
    }
  | {
      status: 'reveal-restricted';
      resolved: AvailableReferenceResolution;
      intent: ReferenceIntentRoute;
    };

export interface UseReferenceIntentOptions {
  locationsById: ReadonlyMap<string, StorageLocation>;
  clearPreview: () => void;
  openDirectPreview: (target: PreviewTarget, mode?: 'quick' | 'document') => void;
  navigate: (directory: Directory) => void;
  setSelectedId: (id: string | null) => void;
  onNotify: (msg: string) => void;
}

export function useReferenceIntent({
  locationsById,
  clearPreview,
  openDirectPreview,
  navigate,
  setSelectedId,
  onNotify,
}: UseReferenceIntentOptions) {
  const [referenceView, setReferenceView] = useState<ReferenceViewState | null>(null);
  const referenceAbortRef = useRef<AbortController | null>(null);
  const locationsByIdRef = useRef(locationsById);
  locationsByIdRef.current = locationsById;
  const clearPreviewRef = useRef(clearPreview);
  clearPreviewRef.current = clearPreview;
  const openDirectPreviewRef = useRef(openDirectPreview);
  openDirectPreviewRef.current = openDirectPreview;

  const abortReference = useCallback(() => {
    referenceAbortRef.current?.abort();
  }, []);

  const clearReferenceView = useCallback(() => {
    referenceAbortRef.current?.abort();
    setReferenceView(null);
  }, []);

  const showInvalidReference = useCallback((message: string) => {
    referenceAbortRef.current?.abort();
    clearPreviewRef.current();
    setReferenceView({
      status: 'unavailable',
      reason: 'INVALID',
      message,
    });
  }, []);

  const runResolveReferenceIntent = useCallback(
    async (intent: ReferenceIntentRoute) => {
      referenceAbortRef.current?.abort();
      const controller = new AbortController();
      referenceAbortRef.current = controller;
      clearPreviewRef.current();
      setReferenceView({ status: 'resolving', intent });

      try {
        const result = await resolveFileReference(intent.ref, controller.signal);
        if (controller.signal.aborted) return;

        if (result.status === 'unavailable') {
          clearPreviewRef.current();
          setReferenceView({
            status: 'unavailable',
            reason: result.reason,
            message: result.message,
            intent,
          });
          return;
        }

        if (intent.mode === 'reveal') {
          if (result.actions.includes('reveal')) {
            const node = await fetchNode(result.metadata.id, controller.signal);
            if (controller.signal.aborted) return;
            setReferenceView(null);
            navigate({
              kind: 'location',
              locationId: node.locationId,
              parentId: node.parentId,
              focusId: node.id,
            });
            setSelectedId(node.id);
            onNotify(
              intent.ref.revision.mode === 'pinned'
                ? `已定位文件（引用锁定版本 V${result.metadata.version}）`
                : `已定位到「${node.name}」`
            );
          } else {
            setReferenceView({ status: 'reveal-restricted', resolved: result, intent });
          }
          return;
        }

        const target = buildPreviewTargetFromResolvedReference(result, locationsByIdRef.current);
        setReferenceView(null);
        openDirectPreviewRef.current(target, intent.mode === 'open' ? 'document' : 'quick');
        if (result.metadata.accessibleViaRetention) {
          onNotify(`原文件已移入回收站，当前以正式提资保留版本 V${result.metadata.version} 只读打开`);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setReferenceView({
          status: 'unavailable',
          reason: 'ERROR',
          message: err instanceof Error ? err.message : '解析文件引用失败',
          intent,
        });
      }
    },
    [navigate, onNotify, setSelectedId]
  );

  useEffect(() => {
    return () => {
      referenceAbortRef.current?.abort();
    };
  }, []);

  return {
    referenceView,
    setReferenceView,
    abortReference,
    clearReferenceView,
    showInvalidReference,
    runResolveReferenceIntent,
  };
}
