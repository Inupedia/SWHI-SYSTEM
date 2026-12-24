import { useCallback, useEffect, useRef, useState } from 'react';
import { FileApiError, readDownload, startDownload, stopDownload, type DownloadStatus, type DownloadTarget } from '../../api';

export interface DownloadTask {
  id: string;
  owner: string;
  target: DownloadTarget;
  label: string;
  serverId?: string;
  total: number | null;
  transferred: number;
  bytesPerSecond: number;
  status: DownloadStatus['status'] | 'queued';
  error?: string;
}

const maxDownloads = 2;

function pollDelay(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      window.clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 1000);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

function toDownloadError(result: DownloadStatus): string | undefined {
  if (result.status !== 'failed') return;
  if (result.failure === 410) return '该文件已按合规要求永久销毁或版本已失效，不再提供下载';
  if (result.failure === 413) return '归档包含的文件过多，请分批下载';
  if (result.failure === 403 || result.failure === 404) return '文件已变更或当前无法访问';
  return '下载连接中断或浏览器未开始下载，可重试';
}

export function useDownloads(owner: string | null) {
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const active = useRef(new Map<string, { controller: AbortController; cancel: boolean }>());
  const update = useCallback((id: string, patch: Partial<DownloadTask>) => {
    setTasks((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  }, []);

  useEffect(() => {
    const running = active.current;
    return () => { for (const entry of running.values()) entry.controller.abort(); };
  }, [owner]);
  useEffect(() => setTasks((items) => items.filter((item) => item.owner === owner)), [owner]);

  useEffect(() => {
    if (!owner) return;
    for (const task of tasks) {
      if (active.current.size >= maxDownloads) break;
      if (task.owner !== owner || task.status !== 'queued' || active.current.has(task.id)) continue;
      const entry = { controller: new AbortController(), cancel: false };
      const { signal } = entry.controller;
      active.current.set(task.id, entry);
      update(task.id, { status: 'waiting', error: undefined });
      let serverId = task.serverId;

      const transfer = async (): Promise<Partial<DownloadTask>> => {
        let status: DownloadStatus | undefined;
        if (serverId) {
          try {
            status = await readDownload(serverId, signal);
          } catch (error) {
            if (!(error instanceof FileApiError && error.code === 'DOWNLOAD_EXPIRED')) throw error;
          }
        }
        if (!serverId || !status || status.status === 'failed' || status.status === 'canceled') {
          const download = await startDownload(task.target, signal);
          serverId = download.id;
          signal.throwIfAborted();
          update(task.id, { serverId, transferred: 0 });
          const anchor = document.createElement('a');
          anchor.href = download.url;
          anchor.download = task.label;
          anchor.click();
          status = undefined;
        }

        let lastBytes = 0;
        let lastSample = performance.now();
        let lastSpeed = 0;
        for (;;) {
          signal.throwIfAborted();
          status ??= await readDownload(serverId, signal);
          if (status.status !== 'downloading' && status.status !== 'waiting') {
            return { ...status, error: toDownloadError(status), bytesPerSecond: 0 };
          }
          const current = performance.now();
          const elapsed = (current - lastSample) / 1000;
          if (elapsed >= 0.5) {
            lastSpeed = Math.max(0, Math.round((status.transferred - lastBytes) / elapsed));
            lastBytes = status.transferred;
            lastSample = current;
          }
          update(task.id, { ...status, bytesPerSecond: lastSpeed });
          status = undefined;
          await pollDelay(signal);
        }
      };

      void transfer().catch(async (error: unknown): Promise<Partial<DownloadTask>> => {
        if (entry.cancel) {
          if (!serverId) return { status: 'canceled' };
          try {
            const stopped = await stopDownload(serverId);
            if (stopped.status === 'complete') return await readDownload(serverId, AbortSignal.timeout(4000));
            return { status: stopped.status };
          } catch (reason) {
            if (reason instanceof FileApiError && reason.code === 'DOWNLOAD_EXPIRED') return { status: 'canceled' };
            return { status: 'failed', error: '暂时无法停止下载。可在浏览器下载列表中取消。' };
          }
        }
        if (signal.aborted) return { status: 'canceled' };
        return { status: 'failed', error: error instanceof Error ? error.message : '下载失败' };
      }).then((result) => {
        active.current.delete(task.id);
        update(task.id, result);
      });
    }
  }, [owner, tasks, update]);

  return {
    tasks: tasks.filter((item) => item.owner === owner),
    enqueue(target: DownloadTarget, label: string) {
      if (!owner) return;
      const id = crypto.randomUUID?.() ?? `download-${Date.now()}-${Math.random()}`;
      setTasks((items) => [...items, {
        id, owner, target, label, total: null, status: 'queued', transferred: 0, bytesPerSecond: 0,
      }]);
    },
    cancel(task: DownloadTask) {
      const entry = active.current.get(task.id);
      if (entry) {
        entry.cancel = true;
        entry.controller.abort();
      } else {
        update(task.id, { status: 'canceled' });
      }
    },
    retry: (task: DownloadTask) => update(task.id, { status: 'queued', error: undefined }),
    remove: (task: DownloadTask) => {
      const entry = active.current.get(task.id);
      if (entry) {
        entry.cancel = true;
        entry.controller.abort();
      }
      setTasks((items) => items.filter((item) => item.id !== task.id));
    },
    clearFinished: () => setTasks((items) => items.filter((item) => item.status !== 'complete' && item.status !== 'canceled')),
  };
}
