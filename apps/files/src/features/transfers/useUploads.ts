import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createFolder,
  deleteResumableUpload,
  FileApiError,
  uploadFileMultipart,
  UploadRestartRequiredError,
} from '../../api';
import type { FileDestination } from '../file-operations/DestinationDialog';
import { filesToUpload, type UploadSource } from './directoryUploads';

export type UploadTaskStatus =
  | 'queued'
  | 'uploading'
  | 'verifying'
  | 'complete'
  | 'paused'
  | 'restartRequired'
  | 'conflict'
  | 'failed'
  | 'canceled';

export interface UploadTask {
  id: string;
  owner: string;
  label: string;
  source?: UploadSource;
  destination: FileDestination;
  resolvedParentId?: string | null;
  sizeBytes: number;
  uploadedBytes: number;
  bytesPerSecond?: number;
  status: UploadTaskStatus;
  error?: string;
  conflict?: 'fail' | 'keepBoth';
  replaceId?: string;
  ifMatch?: string;
  uploadId?: string;
  partSize?: number;
  maxConcurrency?: number;
  uploadedPartCount?: number;
  totalPartCount?: number;
  hashingBytes?: number;
  instant?: boolean;
}

export interface UseUploadsOptions {
  /** Called whenever active upload presence changes so the host window can lock/unlock close protection. */
  onDirtyChange?: (dirty: boolean, reason?: string) => void;
  /** Base retry backoff delay (ms) for retryable part failures; defaults to 300ms. */
  retryBaseDelayMs?: number;
}

const MAX_UPLOADS = 2;
const ACTIVE_UPLOAD_STATUSES: ReadonlySet<UploadTaskStatus> = new Set([
  'queued',
  'uploading',
  'verifying',
]);
export const ACTIVE_UPLOAD_DIRTY_REASON = '存在未完成文件传输';

type StopIntent = 'pause' | 'cancel' | 'logout';

export function isActiveUploadStatus(status: UploadTaskStatus): boolean {
  return ACTIVE_UPLOAD_STATUSES.has(status);
}

export function computeTransferProgressPercent(
  transferred: number,
  total: number | null,
  status: UploadTaskStatus | 'waiting' | 'downloading'
): number {
  if (status === 'complete' || status === 'verifying') return 100;
  if (total === null || !Number.isFinite(total) || total <= 0) return 0;
  const ratio = Math.round((transferred / total) * 100);
  if (!Number.isFinite(ratio)) return 0;
  return Math.max(0, Math.min(100, ratio));
}

export function useUploads(
  owner: string | null,
  onChange: () => void,
  options: UseUploadsOptions = {}
) {
  const { onDirtyChange, retryBaseDelayMs } = options;
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const running = useRef(new Map<string, AbortController>());
  const stopIntents = useRef(new Map<string, StopIntent>());
  const sessionIds = useRef(new Map<string, string>());
  const refresh = useRef(onChange);
  const dirtyCallback = useRef(onDirtyChange);
  const refreshTimer = useRef<number | undefined>(undefined);
  const lastReportedDirty = useRef<boolean>(false);

  useEffect(() => {
    refresh.current = onChange;
  }, [onChange]);

  useEffect(() => {
    dirtyCallback.current = onDirtyChange;
  }, [onDirtyChange]);

  const update = useCallback((id: string, patch: Partial<UploadTask>) => {
    setTasks((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const enqueueSources = useCallback(
    (sources: UploadSource[], destination: FileDestination, replaceId?: string, ifMatch?: string) => {
      if (!owner) return;
      const jobs: UploadTask[] = sources.map((source) => ({
        id: crypto.randomUUID?.() ?? `upload-${Date.now()}-${Math.random()}`,
        owner,
        label: [...source.directories, ...(source.file ? [source.file.name] : [])].join('/'),
        source,
        destination,
        sizeBytes: source.file?.size ?? 0,
        uploadedBytes: 0,
        status: 'queued',
        replaceId,
        ifMatch,
      }));
      if (jobs.length) setTasks((current) => [...current, ...jobs]);
    },
    [owner]
  );

  const enqueue = useCallback(
    (
      files: FileList | File[],
      destination: FileDestination,
      directory = false,
      replaceId?: string,
      ifMatch?: string
    ) => enqueueSources(filesToUpload(files, directory), destination, replaceId, ifMatch),
    [enqueueSources]
  );

  const ownedTasks = tasks.filter((item) => item.owner === owner);
  const hasActiveUploads = Boolean(owner) && ownedTasks.some((task) => isActiveUploadStatus(task.status));

  // Window beforeunload & Host SDK setDirty protection while active uploads exist
  useEffect(() => {
    if (lastReportedDirty.current !== hasActiveUploads) {
      lastReportedDirty.current = hasActiveUploads;
      dirtyCallback.current?.(
        hasActiveUploads,
        hasActiveUploads ? ACTIVE_UPLOAD_DIRTY_REASON : undefined
      );
    }

    if (!hasActiveUploads || typeof window === 'undefined') return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasActiveUploads]);

  // Reset dirty flag on unmount
  useEffect(() => {
    return () => {
      if (lastReportedDirty.current) {
        lastReportedDirty.current = false;
        dirtyCallback.current?.(false);
      }
    };
  }, []);

  // Scheduler: keep at most MAX_UPLOADS (2) files uploading concurrently;
  // each file uploads up to server-returned maxConcurrency (default 4) parts in parallel.
  useEffect(() => {
    if (!owner) return;
    for (const task of tasks) {
      if (running.current.size >= MAX_UPLOADS) break;
      const source = task.source;
      if (task.owner !== owner || !source || task.status !== 'queued' || running.current.has(task.id)) continue;

      const controller = new AbortController();
      running.current.set(task.id, controller);
      stopIntents.current.delete(task.id);
      if (task.uploadId) {
        sessionIds.current.set(task.id, task.uploadId);
      }
      const { signal } = controller;
      update(task.id, { status: 'uploading', hashingBytes: undefined, error: undefined });

      let preparingFolders = true;
      const transfer = async () => {
        let parentId = task.resolvedParentId ?? task.destination.parentId;
        const { locationId } = task.destination;
        if (task.resolvedParentId === undefined) {
          for (const name of source.directories) {
            const folder = await createFolder({ locationId, parentId, name, reuse: true }, signal);
            parentId = folder.id;
          }
          update(task.id, { resolvedParentId: parentId });
        }
        preparingFolders = false;
        const { file } = source;
        if (!file) return;

        let lastBytes = task.uploadedBytes;
        let lastSample = performance.now();
        let lastSpeed = 0;

        const onProgress = (
          uploadedBytes: number,
          uploadedPartCount: number,
          totalPartCount: number
        ) => {
          const now = performance.now();
          const elapsed = (now - lastSample) / 1000;
          if (elapsed >= 0.5) {
            lastSpeed = Math.max(0, Math.round((uploadedBytes - lastBytes) / elapsed));
            lastBytes = uploadedBytes;
            lastSample = now;
          }
          update(task.id, {
            uploadedBytes,
            bytesPerSecond: lastSpeed,
            uploadedPartCount,
            totalPartCount,
          });
        };

        return uploadFileMultipart(
          {
            locationId,
            parentId,
            file,
            conflict: task.conflict,
            replaceId: task.replaceId,
            ifMatch: task.ifMatch,
          },
          {
            signal,
            uploadId: task.uploadId,
            retryBaseDelayMs,
            onHashing: (hashedBytes) => {
              update(task.id, { hashingBytes: hashedBytes });
            },
            onSession: (session) => {
              sessionIds.current.set(task.id, session.id);
              update(task.id, {
                uploadId: session.id,
                partSize: session.partSize,
                maxConcurrency: session.maxConcurrency,
                totalPartCount: session.totalParts,
                hashingBytes: undefined,
              });
            },
            onProgress,
            onVerifying: () => {
              update(task.id, {
                status: 'verifying',
                uploadedBytes: file.size,
                bytesPerSecond: 0,
                hashingBytes: undefined,
              });
            },
          }
        );
      };

      void transfer()
        .then<Partial<UploadTask> | null, Partial<UploadTask> | null>(
          (completion) => {
            sessionIds.current.delete(task.id);
            return {
              status: 'complete',
              uploadedBytes: task.sizeBytes,
              bytesPerSecond: 0,
              hashingBytes: undefined,
              instant: Boolean(completion?.instant),
              source: undefined,
              error: undefined,
            };
          },
          (error: unknown) => {
            const intent = stopIntents.current.get(task.id);
            if (intent === 'logout') return null;
            if (intent === 'pause') {
              return {
                status: 'paused',
                bytesPerSecond: 0,
                hashingBytes: undefined,
                error: undefined,
              };
            }
            if (intent === 'cancel' || signal.aborted) {
              return {
                status: 'canceled',
                bytesPerSecond: 0,
                hashingBytes: undefined,
                error: undefined,
              };
            }
            if (error instanceof UploadRestartRequiredError) {
              sessionIds.current.delete(task.id);
              return {
                status: 'restartRequired',
                bytesPerSecond: 0,
                hashingBytes: undefined,
                error: error.message,
              };
            }
            if (!preparingFolders && error instanceof FileApiError && error.code === 'DUPLICATE_NAME') {
              return {
                status: 'conflict',
                bytesPerSecond: 0,
                hashingBytes: undefined,
                error: error.message,
              };
            }
            return {
              status: 'failed',
              bytesPerSecond: 0,
              hashingBytes: undefined,
              error:
                preparingFolders && error instanceof FileApiError && error.code === 'DUPLICATE_NAME'
                  ? '目标位置已有同名文件，请处理重名后重试'
                  : error instanceof Error
                    ? error.message
                    : '上传失败',
            };
          }
        )
        .then((result) => {
          running.current.delete(task.id);
          stopIntents.current.delete(task.id);
          if (!result) return;
          update(task.id, result);
          if (result.status === 'complete') {
            window.clearTimeout(refreshTimer.current);
            refreshTimer.current = window.setTimeout(() => refresh.current(), 250);
          }
        });
    }
  }, [owner, retryBaseDelayMs, tasks, update]);

  // Account switch / logout isolation: immediately abort all in-flight transfers, purge queue, clear dirty
  useEffect(() => {
    const active = running.current;
    const intents = stopIntents.current;
    const sessions = sessionIds.current;
    return () => {
      for (const [id, controller] of active.entries()) {
        intents.set(id, 'logout');
        controller.abort();
      }
      active.clear();
      sessions.clear();
      window.clearTimeout(refreshTimer.current);
      if (lastReportedDirty.current) {
        lastReportedDirty.current = false;
        dirtyCallback.current?.(false);
      }
    };
  }, [owner]);

  useEffect(() => {
    setTasks((items) => items.filter((item) => item.owner === owner));
  }, [owner]);

  const pause = useCallback(
    (task: UploadTask) => {
      const controller = running.current.get(task.id);
      if (controller) {
        stopIntents.current.set(task.id, 'pause');
        controller.abort();
      } else if (task.status === 'queued') {
        update(task.id, { status: 'paused', bytesPerSecond: 0 });
      }
    },
    [update]
  );

  const resume = useCallback(
    (task: UploadTask) => {
      if (task.status !== 'paused') return;
      stopIntents.current.delete(task.id);
      update(task.id, { status: 'queued', error: undefined });
    },
    [update]
  );

  const restart = useCallback(
    (task: UploadTask) => {
      stopIntents.current.delete(task.id);
      sessionIds.current.delete(task.id);
      update(task.id, {
        status: 'queued',
        uploadId: undefined,
        uploadedBytes: 0,
        uploadedPartCount: 0,
        bytesPerSecond: 0,
        hashingBytes: undefined,
        error: undefined,
      });
    },
    [update]
  );

  const cancel = useCallback(
    (task: UploadTask) => {
      const uploadId = sessionIds.current.get(task.id) ?? task.uploadId;
      sessionIds.current.delete(task.id);
      const controller = running.current.get(task.id);
      if (controller) {
        stopIntents.current.set(task.id, 'cancel');
        controller.abort();
      } else {
        update(task.id, {
          status: 'canceled',
          bytesPerSecond: 0,
          hashingBytes: undefined,
          error: undefined,
        });
      }
      if (uploadId && task.status !== 'complete') {
        void deleteResumableUpload(uploadId).catch(() => {});
      }
    },
    [update]
  );

  const retry = useCallback(
    (task: UploadTask, keepBoth = false) => {
      stopIntents.current.delete(task.id);
      if (task.status === 'restartRequired') {
        sessionIds.current.delete(task.id);
        update(task.id, {
          status: 'queued',
          uploadId: undefined,
          uploadedBytes: 0,
          uploadedPartCount: 0,
          hashingBytes: undefined,
          conflict: keepBoth ? 'keepBoth' : task.conflict,
          error: undefined,
        });
        return;
      }
      update(task.id, {
        status: 'queued',
        uploadedBytes: task.uploadId ? task.uploadedBytes : 0,
        hashingBytes: undefined,
        conflict: keepBoth ? 'keepBoth' : task.conflict,
        error: undefined,
      });
    },
    [update]
  );

  const remove = useCallback((task: UploadTask) => {
    const uploadId = sessionIds.current.get(task.id) ?? task.uploadId;
    sessionIds.current.delete(task.id);
    const controller = running.current.get(task.id);
    if (controller) {
      stopIntents.current.set(task.id, 'cancel');
      controller.abort();
    }
    if (uploadId && task.status !== 'complete' && task.status !== 'canceled') {
      void deleteResumableUpload(uploadId).catch(() => {});
    }
    setTasks((current) => current.filter((item) => item.id !== task.id));
  }, []);

  const clearFinished = useCallback(() => {
    setTasks((current) =>
      current.filter((item) => item.status !== 'complete' && item.status !== 'canceled')
    );
  }, []);

  return {
    tasks: ownedTasks,
    hasActiveUploads,
    enqueue,
    enqueueSources,
    pause,
    resume,
    restart,
    cancel,
    retry,
    remove,
    clearFinished,
  };
}
