import type { ReactNode, RefObject } from 'react';
import { FsBrowseToolbar } from './FsBrowseToolbar';
import type { FsBrowserState } from '../state/useFsBrowser';

export interface FsMainPaneProps {
  browser: FsBrowserState;
  enterpriseBrowse: boolean;
  narrowInspector: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onPickUpload: (files: FileList | null) => void;
  hiddenToolbarButtons?: readonly string[];
  /** When false, only the list body (toolbar is rendered above a 拉通 split). */
  showToolbar?: boolean;
  children: ReactNode;
}

export function FsMainPane({
  browser,
  enterpriseBrowse,
  narrowInspector,
  fileInputRef,
  onPickUpload,
  hiddenToolbarButtons,
  showToolbar = true,
  children,
}: FsMainPaneProps) {
  return (
    <div
      className={
        showToolbar
          ? 'fs-pane-surface flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
          : 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
      }
    >
      {showToolbar ? (
        <FsBrowseToolbar
          browser={browser}
          enterpriseBrowse={enterpriseBrowse}
          narrowInspector={narrowInspector}
          fileInputRef={fileInputRef}
          onPickUpload={onPickUpload}
          hiddenToolbarButtons={hiddenToolbarButtons}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  );
}
