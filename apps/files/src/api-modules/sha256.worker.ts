import { hashBlobIncremental } from './sha256-core';

interface HashWorkerRequest {
  id: number;
  file: Blob;
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<HashWorkerRequest>) => void) | null;
  postMessage: (msg: { id: number; sha256?: string; error?: string }) => void;
};

workerScope.onmessage = async (event: MessageEvent<HashWorkerRequest>) => {
  const { id, file } = event.data;
  try {
    const sha256 = await hashBlobIncremental(file);
    workerScope.postMessage({ id, sha256 });
  } catch (err) {
    workerScope.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
