import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FILES_PICK_MAX_ITEMS,
  type FileNode,
  type FileRef,
  type FilesIntentCancelPayload,
  type FilesIntentResolvePayload,
  type FilesSubmissionHoldItem,
  type StorageLocation,
} from '@swhi/system-contracts';
import {
  createFileReference,
  fetchFileVersions,
  fetchNode,
  FileApiError,
  releaseSubmissionHold,
} from '../../api';
import {
  createReferenceIdempotencyKey,
  getPickerNodeEligibility,
  type PickerIntentRoute,
} from './files-intent';

export interface PickerVersionConflict {
  nodeId: string;
  fileName: string;
  expectedVersion: number;
  message: string;
}

export interface UseFilesPickerOptions {
  locationsById: ReadonlyMap<string, StorageLocation>;
  resolveIntent: (payload: FilesIntentResolvePayload) => Promise<void>;
  cancelIntent: (payload: FilesIntentCancelPayload) => Promise<void>;
  onNotify: (msg: string) => void;
  onRefreshNodes?: () => Promise<void>;
}

/**
 * Resolves the exact immutable UUID versionId for a node snapshot captured at selection time.
 * Uses `node.currentVersionId` directly when present, falling back to `/nodes/:id/versions`
 * for compatibility with older/partial node payloads.
 */
export async function resolveSnapshotVersionId(node: FileNode): Promise<string | null> {
  if (node.currentVersionId) return node.currentVersionId;
  const controller = new AbortController();
  const versions = await fetchFileVersions(node.id, controller.signal);
  const matching =
    versions.find((v) => v.version === node.version) ?? versions[0];
  return matching?.versionId ?? null;
}

/**
 * Manages cross-app Picker sessions with P0-2 exact `versionId` + `expectedEtag` locking,
 * `409 VERSION_CONFLICT` user re-confirmation flow, and P0-3 staged hold compensation on
 * cancellation or partial failure.
 */
export function useFilesPicker({
  locationsById,
  resolveIntent,
  cancelIntent,
  onNotify,
  onRefreshNodes,
}: UseFilesPickerOptions) {
  const [pickerSession, setPickerSession] = useState<PickerIntentRoute | null>(null);
  const [pickedNodes, setPickedNodes] = useState<FileNode[]>([]);
  const [pinReferenceRevision, setPinReferenceRevision] = useState(false);
  const [pickerSubmitting, setPickerSubmitting] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState<PickerVersionConflict | null>(null);
  const stagedHoldIdsRef = useRef<string[]>([]);

  const releaseStagedHoldsBestEffort = useCallback(async (holdIds: readonly string[]) => {
    for (const holdId of holdIds) {
      await releaseSubmissionHold(holdId).catch(() => {});
    }
  }, []);

  const resetPickerState = useCallback(() => {
    const holdsToRelease = [...stagedHoldIdsRef.current];
    stagedHoldIdsRef.current = [];
    if (holdsToRelease.length > 0) {
      void releaseStagedHoldsBestEffort(holdsToRelease);
    }
    setPickerSession(null);
    setPickedNodes([]);
    setPinReferenceRevision(false);
    setPickerSubmitting(false);
    setPickerError(null);
    setVersionConflict(null);
  }, [releaseStagedHoldsBestEffort]);

  const startPickerSession = useCallback((intent: PickerIntentRoute) => {
    stagedHoldIdsRef.current = [];
    setPickerSession(intent);
    setPickedNodes([]);
    setPinReferenceRevision(false);
    setPickerError(null);
    setVersionConflict(null);
    setPickerSubmitting(false);
  }, []);

  const handleHostCancelPicker = useCallback(
    (intentSessionId: string, reason?: string) => {
      setPickerSession((current) => {
        if (current && current.intentSessionId === intentSessionId) {
          const holds = [...stagedHoldIdsRef.current];
          stagedHoldIdsRef.current = [];
          if (holds.length > 0) void releaseStagedHoldsBestEffort(holds);
          setPickedNodes([]);
          setPickerError(null);
          setVersionConflict(null);
          setPickerSubmitting(false);
          onNotify(
            reason === 'timeout'
              ? '文件选择会话已超时取消'
              : '文件选择会话已由发起方取消'
          );
          return null;
        }
        return current;
      });
    },
    [onNotify, releaseStagedHoldsBestEffort]
  );

  const togglePickedNode = useCallback(
    (node: FileNode): boolean => {
      if (!pickerSession) return false;
      const eligibility = getPickerNodeEligibility(node, locationsById, pickerSession);
      if (!eligibility.eligible) {
        onNotify(eligibility.reason ?? '该文件当前不可选择');
        return false;
      }
      setPickerError(null);
      setVersionConflict(null);
      if (!pickerSession.multiple) {
        setPickedNodes([node]);
        return true;
      }
      setPickedNodes((prev) => {
        if (prev.some((item) => item.id === node.id)) {
          return prev.filter((item) => item.id !== node.id);
        }
        if (prev.length >= FILES_PICK_MAX_ITEMS) {
          onNotify(`单次最多选择 ${FILES_PICK_MAX_ITEMS} 个文件`);
          return prev;
        }
        return [...prev, node];
      });
      return true;
    },
    [locationsById, onNotify, pickerSession]
  );

  const removePickedNode = useCallback((nodeId: string) => {
    setPickedNodes((prev) => prev.filter((item) => item.id !== nodeId));
    setVersionConflict((current) => (current?.nodeId === nodeId ? null : current));
  }, []);

  const clearPickedNodes = useCallback(() => {
    setPickedNodes([]);
    setVersionConflict(null);
    setPickerError(null);
  }, []);

  const refreshConflictingNode = useCallback(async () => {
    if (!versionConflict) return;
    try {
      const freshNode = await fetchNode(versionConflict.nodeId);
      setPickedNodes((prev) =>
        prev.map((item) => (item.id === freshNode.id ? freshNode : item))
      );
      setVersionConflict(null);
      setPickerError(null);
      if (onRefreshNodes) {
        void onRefreshNodes();
      }
      onNotify(`已刷新「${freshNode.name}」至最新版本 V${freshNode.version}，请核对后重新确认提资`);
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : '刷新文件最新版本失败，请重试');
    }
  }, [onNotify, onRefreshNodes, versionConflict]);

  const handleConfirmPicker = useCallback(async () => {
    if (!pickerSession || pickedNodes.length === 0 || pickerSubmitting) return;
    setPickerSubmitting(true);
    setPickerError(null);
    setVersionConflict(null);

    const effectiveMode: 'latest' | 'pinned' =
      pickerSession.purpose === 'submission'
        ? 'pinned'
        : pinReferenceRevision
          ? 'pinned'
          : 'latest';

    const createdRefs: FileRef[] = [];
    const createdHoldIds: string[] = [];
    const createdHoldItems: FilesSubmissionHoldItem[] = [];

    try {
      for (const node of pickedNodes) {
        let explicitVersionId: string | undefined;
        if (effectiveMode === 'pinned') {
          const resolvedVerId = await resolveSnapshotVersionId(node);
          if (!resolvedVerId) {
            throw new Error(`无法确定文件「${node.name}」的当前版本标识，请刷新目录后重试`);
          }
          explicitVersionId = resolvedVerId;
        }

        try {
          const created = await createFileReference(
            {
              nodeId: node.id,
              purpose: pickerSession.purpose,
              mode: effectiveMode,
              ...(explicitVersionId ? { versionId: explicitVersionId } : {}),
              ...(effectiveMode === 'pinned' && node.etag ? { expectedEtag: node.etag } : {}),
              ...(pickerSession.purpose === 'submission'
                ? { intentSessionId: pickerSession.intentSessionId }
                : {}),
            },
            {
              idempotencyKey: createReferenceIdempotencyKey(
                pickerSession.intentSessionId,
                node.id,
                pickerSession.purpose,
                effectiveMode,
                explicitVersionId
              ),
            }
          );
          createdRefs.push(created.ref);
          if (created.holdId) {
            createdHoldIds.push(created.holdId);
            stagedHoldIdsRef.current = [...createdHoldIds];
            if (created.ref.revision.mode === 'pinned') {
              createdHoldItems.push({
                ref: {
                  v: 1,
                  resourceId: created.ref.resourceId,
                  revision: {
                    mode: 'pinned',
                    versionId: created.ref.revision.versionId,
                  },
                },
                holdId: created.holdId,
                ...(created.holdExpiresAt ? { holdExpiresAt: created.holdExpiresAt } : {}),
              });
            }
          }
        } catch (err) {
          // P0-2: Version advanced between user selection and confirmation -> prompt explicit re-confirmation
          if (err instanceof FileApiError && err.code === 'VERSION_CONFLICT') {
            if (createdHoldIds.length > 0) {
              stagedHoldIdsRef.current = [];
              await releaseStagedHoldsBestEffort(createdHoldIds);
            }
            setVersionConflict({
              nodeId: node.id,
              fileName: node.name,
              expectedVersion: node.version,
              message: err.message,
            });
            setPickerError(null);
            return;
          }
          throw err;
        }
      }

      await resolveIntent({
        intentSessionId: pickerSession.intentSessionId,
        refs: createdRefs,
        ...(createdHoldItems.length > 0 ? { holds: createdHoldItems } : {}),
      });

      stagedHoldIdsRef.current = [];
      setPickerSession(null);
      setPickedNodes([]);
      setPinReferenceRevision(false);
      setPickerError(null);
      setVersionConflict(null);
      onNotify(
        pickerSession.purpose === 'submission'
          ? `已锁定精确版本并回传 ${createdRefs.length} 个提资文件`
          : `已选择 ${createdRefs.length} 个文件引用`
      );
    } catch (err) {
      // P0-3: Failure compensation — release any unconfirmed submission holds staged in this failed attempt
      if (createdHoldIds.length > 0) {
        stagedHoldIdsRef.current = [];
        await releaseStagedHoldsBestEffort(createdHoldIds);
      }
      setPickerError(err instanceof Error ? err.message : '生成或回传文件引用失败，请重试或取消');
    } finally {
      setPickerSubmitting(false);
    }
  }, [
    onNotify,
    pickedNodes,
    pickerSession,
    pickerSubmitting,
    pinReferenceRevision,
    releaseStagedHoldsBestEffort,
    resolveIntent,
  ]);

  const handleCancelPicker = useCallback(async () => {
    if (!pickerSession || pickerSubmitting) return;
    const intentSessionId = pickerSession.intentSessionId;
    const holdsToRelease = [...stagedHoldIdsRef.current];
    stagedHoldIdsRef.current = [];
    setPickerSubmitting(true);
    setPickerError(null);
    setVersionConflict(null);
    try {
      await Promise.all([
        releaseStagedHoldsBestEffort(holdsToRelease),
        cancelIntent({ intentSessionId }).catch(() => {}),
      ]);
    } finally {
      setPickerSubmitting(false);
      setPickerSession(null);
      setPickedNodes([]);
      setPinReferenceRevision(false);
      setPickerError(null);
      setVersionConflict(null);
    }
  }, [cancelIntent, pickerSession, pickerSubmitting, releaseStagedHoldsBestEffort]);

  const pickedIdSet = useMemo(() => new Set(pickedNodes.map((n) => n.id)), [pickedNodes]);

  const pickerItemState = useMemo(() => {
    if (!pickerSession) return undefined;
    return (node: FileNode) => {
      const eligibility = getPickerNodeEligibility(node, locationsById, pickerSession);
      return {
        eligible: eligibility.eligible,
        selected: pickedIdSet.has(node.id),
        reason: eligibility.reason,
      };
    };
  }, [locationsById, pickedIdSet, pickerSession]);

  return {
    pickerSession,
    pickedNodes,
    pinReferenceRevision,
    setPinReferenceRevision,
    pickerSubmitting,
    pickerError,
    versionConflict,
    pickerItemState,
    startPickerSession,
    handleHostCancelPicker,
    togglePickedNode,
    removePickedNode,
    clearPickedNodes,
    refreshConflictingNode,
    handleConfirmPicker,
    handleCancelPicker,
    resetPickerState,
  };
}
