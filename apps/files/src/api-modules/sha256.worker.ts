import { hashBlobIncremental } from './sha256-core';

interface HashWorkerRequest {
  id: number;
  file: Blob;
}

export type HashWorkerMessage =
  | { id: number; type: 'progress'; hashedBytes: number; totalBytes: number }
  | { id: number; type: 'done'; sha256: string }
  | { id: number; type: 'error'; error: string };

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<HashWorkerRequest>) => void) | null;
  postMessage: (msg: HashWorkerMessage) => void;
};

workerScope.onmessage = async (event: MessageEvent<HashWorkerRequest>) => {
  const { id, file } = event.data;
  try {
    const sha256 = await hashBlobIncremental(
      file,
      undefined,
      4 * 1024 * 1024,
      (hashedBytes, totalBytes) => {
        workerScope.postMessage({ id, type: 'progress', hashedBytes, totalBytes });
      }
    );
    workerScope.postMessage({ id, type: 'done', sha256 });
  } catch (err) {
    workerScope.postMessage({
      id,
      type: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
