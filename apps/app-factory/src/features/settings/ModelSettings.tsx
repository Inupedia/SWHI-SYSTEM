import { useEffect, useState } from 'react';
import type { ModelSettingsResponse } from '@swhi/app-factory-contracts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@swhi/system-ui';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { BudgetSettingsPanel } from './BudgetSettingsPanel';
import { ConnectionForm } from './ConnectionForm';
import { ConnectionSummaryView } from './ConnectionSummaryView';
import type { ModelSettingsDialogProps } from './model-settings-utils';

export type { ModelSettingsDialogProps };

export function ModelSettingsDialog({
  open,
  onOpenChange,
  status,
  loadError,
  onReload,
  onSaved,
  restoreFocus,
}: ModelSettingsDialogProps) {
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [activeTab, setActiveTab] = useState<'models' | 'budget'>('models');

  const requestClose = () => {
    if (saving) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onOpenChange(false);
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) {
            onOpenChange(true);
            return;
          }
          requestClose();
        }}
      >
        <DialogContent
          scrollable={false}
          className="h-[min(680px,85dvh)] max-h-[85dvh] gap-0 overflow-hidden p-0 sm:max-w-2xl sm:p-0"
          hideCloseButton={saving}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as 'models' | 'budget')}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {/* Fixed top chrome: title + segmented switcher (stable vertical position, never scrolls) */}
            <div className="shrink-0 space-y-4 border-b border-border/75 px-6 pb-4 pt-6">
              <DialogHeader className="pr-10">
                <div className="flex flex-wrap items-center gap-2.5">
                  <DialogTitle>模型引擎与工厂设置</DialogTitle>
                  {status && (
                    <StatusPill tone={status.runnerReady ? 'success' : 'warning'}>
                      {status.runnerReady ? '生成服务在线' : '生成服务未连接'}
                    </StatusPill>
                  )}
                </div>
                <DialogDescription>
                  配置模型连接与单任务生成预算。
                </DialogDescription>
              </DialogHeader>

              {open && (
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="models">模型与视觉连接</TabsTrigger>
                  <TabsTrigger value="budget">生成预算与超额策略</TabsTrigger>
                </TabsList>
              )}
            </div>

            {open && (
              <>
                <TabsContent
                  value="models"
                  forceMount
                  transition={{ duration: 0 }}
                  exitTransition={{ duration: 0 }}
                  className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
                >
                  {status ? (
                    <ConnectionSettings
                      status={status}
                      loadError={loadError}
                      onReload={onReload}
                      saving={saving}
                      onSaving={setSaving}
                      onDirtyChange={setDirty}
                      onSaved={(nextStatus) => {
                        setDirty(false);
                        onSaved(nextStatus);
                      }}
                      onClose={requestClose}
                    />
                  ) : loadError != null ? (
                    <div className="px-6 py-8 text-center">
                      <p className="text-body font-medium text-foreground">无法刷新工厂设置</p>
                      <p className="mt-1 text-supporting text-muted-foreground">请稍后点击重新读取配置状态。</p>
                      <Button type="button" variant="outline" size="sm" className="mt-4" onClick={onReload}>
                        重试
                      </Button>
                      <ErrorNotice title="无法刷新工厂设置" error={loadError} onRetry={onReload} />
                    </div>
                  ) : (
                    <div
                      role="status"
                      aria-busy="true"
                      aria-label="正在读取模型连接与服务状态"
                      className="space-y-3 px-6 py-5"
                    >
                      <span className="sr-only">正在读取模型连接与服务状态…</span>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Skeleton className="h-28 rounded-xl" />
                        <Skeleton className="h-28 rounded-xl" />
                      </div>
                      <Skeleton className="h-12 w-full rounded-xl" />
                    </div>
                  )}
                </TabsContent>

                <TabsContent
                  value="budget"
                  forceMount
                  transition={{ duration: 0 }}
                  exitTransition={{ duration: 0 }}
                  className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
                >
                  <BudgetSettingsPanel onClose={requestClose} />
                </TabsContent>
              </>
            )}
          </Tabs>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>放弃未保存的模型配置？</AlertDialogTitle>
            <AlertDialogDescription>
              你已修改模型服务商、模型选择或 API Key，关闭后将不会保存本次更改。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmDiscard(false)}>继续编辑</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmDiscard(false);
                setDirty(false);
                onOpenChange(false);
              }}
            >
              放弃并关闭
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ConnectionSettings({
  status,
  loadError,
  onReload,
  saving,
  onSaving,
  onDirtyChange,
  onSaved,
  onClose,
}: {
  status: ModelSettingsResponse;
  loadError?: unknown;
  onReload?: () => void;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const current = status.settings;

  useEffect(() => {
    if (!editing && current) onDirtyChange(false);
  }, [editing, current, onDirtyChange]);

  const errorBanner =
    loadError != null ? (
      <ErrorNotice title="无法刷新工厂设置" error={loadError} onRetry={onReload} />
    ) : null;

  if (editing || !current) {
    return (
      <ConnectionForm
        current={current}
        topNotice={errorBanner}
        saving={saving}
        onSaving={onSaving}
        onDirtyChange={onDirtyChange}
        onCancel={() => {
          onDirtyChange(false);
          if (current) setEditing(false);
          else onClose();
        }}
        onSaved={(result) => {
          onSaved(result);
          setSavedNotice(true);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <ConnectionSummaryView
      current={current}
      topNotice={errorBanner}
      savedNotice={savedNotice}
      onEdit={() => {
        setSavedNotice(false);
        setEditing(true);
      }}
      onClose={onClose}
    />
  );
}
