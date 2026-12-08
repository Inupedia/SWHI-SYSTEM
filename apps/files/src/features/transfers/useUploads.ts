import { useCallback, useEffect, useRef, useState } from 'react';
import { createFolder, FileApiError, uploadFile } from '../../api';
import type { FileDestination } from '../file-operations/DestinationDialog';

export interface UploadTask {
  id: string;
  file: File;
  destination: FileDestination;
  directories: string[];
  uploadedBytes: number;
  status: 'queued' | 'uploading' | 'complete' | 'canceled' | 'failed' | 'conflict';
  error?: string;
  conflict?: 'fail' | 'keepBoth';
  replaceId?: string;
}

const MAX_UPLOADS = 2;

export function useUploads(onChange: () => void) {
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const running = useRef(new Map<string, AbortController>());
  const refresh = useRef(onChange);
  const refreshTimer = useRef<number | undefined>(undefined);
  useEffect(() => { refresh.current = onChange; }, [onChange]);

  const update = useCallback((id: string, patch: Partial<UploadTask>) => {
    setTasks((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  }, []);

  const enqueue = (files: FileList | File[], destination: FileDestination, directory = false, replaceId?: string) => {
    const jobs: UploadTask[] = Array.from(files, (file) => ({
      id: crypto.randomUUID?.() ?? `upload-${Date.now()}-${Math.random()}`,
      file,
      destination,
      directories: directory ? file.webkitRelativePath.split('/').filter(Boolean).slice(0, -1) : [],
      uploadedBytes: 0,
      status: 'queued',
      replaceId,
    }));
    if (jobs.length) setTasks((current) => [...current, ...jobs]);
  };

  useEffect(() => {
    for (const task of tasks) {
      if (running.current.size === MAX_UPLOADS) break;
      if (task.status !== 'queued' || running.current.has(task.id)) continue;
      const controller = new AbortController();
      running.current.set(task.id, controller);
      const { signal } = controller;
      update(task.id, { status: 'uploading' });

      const transfer = async () => {
        let parentId = task.destination.parentId;
        const { locationId } = task.destination;
        for (const name of task.directories) {
          const folder = await createFolder({ locationId, parentId, name, reuse: true }, signal);
          parentId = folder.id;
        }
        await uploadFile({ locationId, parentId, file: task.file, conflict: task.conflict, replaceId: task.replaceId }, signal,
          (uploadedBytes) => update(task.id, { uploadedBytes }));
        update(task.id, { status: 'complete', uploadedBytes: task.file.size });
      };

      void transfer().catch((error: unknown) => {
        const status = signal.aborted ? 'canceled'
          : error instanceof FileApiError && error.code === 'DUPLICATE_NAME' ? 'conflict' : 'failed';
        update(task.id, { status, error: error instanceof Error ? error.message : '上传失败' });
      }).finally(() => {
        running.current.delete(task.id);
        window.clearTimeout(refreshTimer.current);
        refreshTimer.current = window.setTimeout(() => refresh.current(), 250);
      });
    }
  }, [tasks, update]);

  useEffect(() => {
    const active = running.current;
    return () => {
      for (const controller of active.values()) controller.abort();
      window.clearTimeout(refreshTimer.current);
    };
  }, []);

  return {
    tasks, enqueue,
    cancel: (task: UploadTask) => {
      const controller = running.current.get(task.id);
      if (controller) controller.abort();
      else update(task.id, { status: 'canceled' });
    },
    retry: (task: UploadTask, keepBoth = false) => update(task.id, {
      status: 'queued', uploadedBytes: 0, conflict: keepBoth ? 'keepBoth' : 'fail', error: undefined,
    }),
    clearFinished: () => setTasks((current) => current.filter((item) => item.status !== 'complete' && item.status !== 'canceled')),
  };
}
