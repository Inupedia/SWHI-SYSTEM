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
          className="sm:max-w-2xl"
          hideCloseButton={saving}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle>模型引擎与工厂设置</DialogTitle>
                <DialogDescription>
                  配置模型连接与单任务生成预算。
                </DialogDescription>
              </div>
              {status && (
                <StatusPill tone={status.runnerReady ? 'success' : 'warning'}>
                  {status.runnerReady ? '生成服务在线' : '生成服务未连接'}
                </StatusPill>
              )}
            </div>
          </DialogHeader>

          {open && (
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as 'models' | 'budget')}
              className="space-y-4"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="models">模型与视觉连接</TabsTrigger>
                <TabsTrigger value="budget">生成预算与超额策略</TabsTrigger>
              </TabsList>

              <TabsContent value="models" className="mt-0 space-y-4">
                {loadError != null && (
                  <ErrorNotice title="无法刷新工厂设置" error={loadError} onRetry={onReload} />
                )}
                {status ? (
                  <ConnectionSettings
                    status={status}
                    saving={saving}
                    onSaving={setSaving}
                    onDirtyChange={setDirty}
                    onSaved={(nextStatus) => {
                      setDirty(false);
                      onSaved(nextStatus);
                    }}
                    onClose={requestClose}
                  />
                ) : loadError == null ? (
                  <div
                    role="status"
                    aria-busy="true"
                    aria-label="正在读取模型连接与服务状态"
                    className="space-y-3 py-2"
                  >
                    <span className="sr-only">正在读取模型连接与服务状态…</span>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Skeleton className="h-28 rounded-xl" />
                      <Skeleton className="h-28 rounded-xl" />
                    </div>
                    <Skeleton className="h-12 w-full rounded-xl" />
                  </div>
                ) : null}
              </TabsContent>

              <TabsContent value="budget" className="mt-0">
                <BudgetSettingsPanel onClose={requestClose} />
              </TabsContent>
            </Tabs>
          )}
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
  saving,
  onSaving,
  onDirtyChange,
  onSaved,
  onClose,
}: {
  status: ModelSettingsResponse;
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

  if (editing || !current) {
    return (
      <ConnectionForm
        current={current}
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
      savedNotice={savedNotice}
      onEdit={() => {
        setSavedNotice(false);
        setEditing(true);
      }}
      onClose={onClose}
    />
  );
}
