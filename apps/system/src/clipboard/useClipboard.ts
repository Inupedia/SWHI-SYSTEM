import { useSyncExternalStore } from 'react';
import { useWorkspace } from '../bindings/useWorkspace';
import type { ClipboardRuntimeSnapshot, ClipboardService } from './clipboard-service';

export function useClipboard(): ClipboardService {
  return useWorkspace().clipboard;
}

export function useClipboardSnapshot<T>(
  selector: (snap: ClipboardRuntimeSnapshot) => T
): T {
  const clipboard = useClipboard();
  return useSyncExternalStore(
    clipboard.subscribe,
    () => selector(clipboard.getSnapshot()),
    () => selector(clipboard.getSnapshot())
  );
}
