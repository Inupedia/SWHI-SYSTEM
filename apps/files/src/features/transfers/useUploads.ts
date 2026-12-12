import { useCallback, useEffect, useRef, useState } from 'react';
import { createFolder, FileApiError, uploadFile, uploadFileInChunks } from '../../api';
import type { FileDestination } from '../file-operations/DestinationDialog';
import { filesToUpload, type UploadSource } from './directoryUploads';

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
  status: 'queued' | 'uploading' | 'complete' | 'canceled' | 'failed' | 'conflict';
  error?: string;
  conflict?: 'fail' | 'keepBoth';
  replaceId?: string;
  uploadId?: string;
}

const MAX_UPLOADS = 2;
const resumableThreshold = 8 * 1024 * 1024;

export function useUploads(owner: string | null, onChange: () => void) {
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const running = useRef(new Map<string, AbortController>());
  const refresh = useRef(onChange);
  const refreshTimer = useRef<number | undefined>(undefined);
  useEffect(() => { refresh.current = onChange; }, [onChange]);

  const update = useCallback((id: string, patch: Partial<UploadTask>) => {
    setTasks((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  }, []);

  const enqueueSources = (sources: UploadSource[], destination: FileDestination, replaceId?: string) => {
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
    }));
    if (jobs.length) setTasks((current) => [...current, ...jobs]);
  };
  const enqueue = (files: FileList | File[], destination: FileDestination, directory = false, replaceId?: string) =>
    enqueueSources(filesToUpload(files, directory), destination, replaceId);

  useEffect(() => {
    if (!owner) return;
    for (const task of tasks) {
      if (running.current.size >= MAX_UPLOADS) break;
      const source = task.source;
      if (task.owner !== owner || !source || task.status !== 'queued' || running.current.has(task.id)) continue;
      const controller = new AbortController();
      running.current.set(task.id, controller);
      const { signal } = controller;
      update(task.id, { status: 'uploading' });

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
        const input = { locationId, parentId, file, conflict: task.conflict, replaceId: task.replaceId };
        let lastBytes = task.uploadedBytes;
        let lastSample = performance.now();
        let lastSpeed = 0;
        const onProgress = (uploadedBytes: number) => {
          const now = performance.now();
          const elapsed = (now - lastSample) / 1000;
          if (elapsed >= 0.5) {
            lastSpeed = Math.max(0, Math.round((uploadedBytes - lastBytes) / elapsed));
            lastBytes = uploadedBytes;
            lastSample = now;
          }
          update(task.id, { uploadedBytes, bytesPerSecond: lastSpeed });
        };
        if (file.size >= resumableThreshold) {
          await uploadFileInChunks(input, {
            signal, uploadId: task.uploadId, onSession: (uploadId) => update(task.id, { uploadId }), onProgress,
          });
        } else {
          await uploadFile(input, signal, onProgress);
        }
      };

      void transfer().then<Partial<UploadTask>, Partial<UploadTask>>(
        () => ({ status: 'complete', uploadedBytes: task.sizeBytes, bytesPerSecond: 0, source: undefined }),
        (error: unknown) => ({
          status: signal.aborted ? 'canceled' : !preparingFolders && error instanceof FileApiError &&
            error.code === 'DUPLICATE_NAME' ? 'conflict' : 'failed',
          bytesPerSecond: 0,
          error: preparingFolders && error instanceof FileApiError && error.code === 'DUPLICATE_NAME'
            ? '目标位置已有同名文件，请处理重名后重试' : error instanceof Error ? error.message : '上传失败',
        })
      ).then((result) => {
        running.current.delete(task.id);
        update(task.id, result);
        window.clearTimeout(refreshTimer.current);
        refreshTimer.current = window.setTimeout(() => refresh.current(), 250);
      });
    }
  }, [owner, tasks, update]);

  useEffect(() => {
    const active = running.current;
    return () => {
      for (const controller of active.values()) controller.abort();
      window.clearTimeout(refreshTimer.current);
    };
  }, [owner]);

  useEffect(() => setTasks((items) => items.filter((item) => item.owner === owner)), [owner]);

  return {
    tasks: tasks.filter((item) => item.owner === owner), enqueue, enqueueSources,
    cancel: (task: UploadTask) => {
      const controller = running.current.get(task.id);
      if (controller) controller.abort();
      else update(task.id, { status: 'canceled' });
    },
    retry: (task: UploadTask, keepBoth = false) => update(task.id, {
      status: 'queued', uploadedBytes: task.uploadId ? task.uploadedBytes : 0,
      conflict: keepBoth ? 'keepBoth' : task.conflict, error: undefined,
    }),
    remove: (task: UploadTask) => {
      const controller = running.current.get(task.id);
      if (controller) controller.abort();
      setTasks((current) => current.filter((item) => item.id !== task.id));
    },
    clearFinished: () => setTasks((current) => current.filter((item) => item.status !== 'complete' && item.status !== 'canceled')),
  };
}
