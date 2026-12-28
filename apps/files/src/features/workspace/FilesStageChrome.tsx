import React from 'react';
import type { StorageLocation } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { HardDrive } from '@swhi/system-ui/icons';

export interface FilesHiddenUploadInputsProps {
  uploadInputRef: React.RefObject<HTMLInputElement | null>;
  directoryUploadRef: React.RefObject<HTMLInputElement | null>;
  localFallbackInputRef: React.RefObject<HTMLInputElement | null>;
  onUploadFiles: (files: FileList, isDirectory?: boolean) => void;
  onFallbackDirectoryChange: (files: FileList | null) => void;
  onNotify: (message: string) => void;
}

export const FilesHiddenUploadInputs: React.FC<FilesHiddenUploadInputsProps> = ({
  uploadInputRef,
  directoryUploadRef,
  localFallbackInputRef,
  onUploadFiles,
  onFallbackDirectoryChange,
  onNotify,
}) => (
  <>
    <input
      ref={uploadInputRef}
      type="file"
      multiple
      className="hidden"
      onChange={(e) => {
        if (e.target.files) {
          onUploadFiles(e.target.files);
          e.target.value = '';
        }
      }}
    />
    <input
      ref={directoryUploadRef}
      type="file"
      multiple
      {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      className="hidden"
      onChange={(event) => {
        if (event.target.files?.length) onUploadFiles(event.target.files, true);
        else onNotify('目录选择器只能读取文件。可以将整个文件夹拖入可写目录以保留空文件夹。');
        event.target.value = '';
      }}
    />
    <input
      ref={localFallbackInputRef}
      type="file"
      multiple
      {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      className="hidden"
      onChange={(e) => {
        onFallbackDirectoryChange(e.target.files);
        e.target.value = '';
      }}
    />
  </>
);

export interface FilesRemoteAuthCardProps {
  location: StorageLocation;
  onConnect: (location: StorageLocation) => void;
}

export const FilesRemoteAuthCard: React.FC<FilesRemoteAuthCardProps> = ({
  location,
  onConnect,
}) => (
  <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-border bg-surface-secondary/50 p-8 text-center">
    <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
      <HardDrive className="size-6" />
    </div>
    <h2 className="text-detail-title font-semibold text-foreground">
      {location.connectionStatus === 'auth_failed'
        ? `${location.name} 账号认证已失效`
        : `连接 ${location.name}`}
    </h2>
    <p className="mt-2 text-body leading-relaxed text-muted-foreground">
      请使用您的个人 NAS 账号登录，以只读方式浏览授权范围内的共享目录与文件。
      凭据将加密保存，也可选择仅本次会话有效或随时解绑。
    </p>
    <Button
      type="button"
      data-testid="btn-connect-nas"
      className="mt-5"
      onClick={() => onConnect(location)}
    >
      {location.connectionStatus === 'auth_failed' ? '重新输入 NAS 账号' : '输入个人 NAS 账号'}
    </Button>
  </div>
);

export interface FilesLoadMoreFooterProps {
  loadedCount: number;
  totalCount: number;
  loading: boolean;
  onLoadPrevious?: () => void;
  onLoadNext?: () => void;
}

export const FilesLoadMoreFooter: React.FC<FilesLoadMoreFooterProps> = ({
  loadedCount,
  totalCount,
  loading,
  onLoadPrevious,
  onLoadNext,
}) => {
  if (!onLoadPrevious && !onLoadNext) return null;
  return (
    <div className="flex shrink-0 items-center justify-center gap-2 border-t border-border/80 px-3.5 py-1.5">
      {onLoadPrevious && (
        <Button type="button" variant="outline" size="xs" disabled={loading} onClick={onLoadPrevious}>
          上一页
        </Button>
      )}
      <span className="tabular text-supporting text-muted-foreground">
        已加载 {loadedCount} / {totalCount} 项
      </span>
      {onLoadNext && (
        <Button type="button" variant="outline" size="xs" disabled={loading} onClick={onLoadNext}>
          {loading ? '正在加载…' : '加载更多'}
        </Button>
      )}
    </div>
  );
};
