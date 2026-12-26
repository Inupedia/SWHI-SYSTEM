import React, { useEffect, useState } from 'react';
import type { ClipboardPinboard, ClipboardPinboardColor } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  cn,
} from '@swhi/system-ui';
import { Check } from '@swhi/system-ui/icons';
import { PINBOARD_COLOR_OPTIONS } from './clipboard-presentation';

export interface PinboardManageDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialBoard?: ClipboardPinboard | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { name: string; color: ClipboardPinboardColor }) => Promise<void>;
}

export const PinboardManageDialog: React.FC<PinboardManageDialogProps> = ({
  open,
  mode,
  initialBoard,
  onOpenChange,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState<ClipboardPinboardColor>('blue');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(mode === 'edit' && initialBoard ? initialBoard.name : '');
    setColor(mode === 'edit' && initialBoard ? initialBoard.color : 'blue');
    setError(null);
  }, [open, mode, initialBoard]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入固定板名称');
      return;
    }
    if (trimmed.length > 32) {
      setError('固定板名称不超过 32 个字符');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ name: trimmed, color });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存固定板失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="pinboard-manage-dialog">
        <DialogHeader>
          <DialogTitle>
            {mode === 'create' ? '新建固定板' : '编辑固定板'}
          </DialogTitle>
          <DialogDescription>
            将常用工程编号、回复模板或文件引用固定归类，跨设备登录自动同步。
          </DialogDescription>
        </DialogHeader>

        <form
          id="pinboard-manage-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 py-1"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="pinboard-name-input">名称</Label>
            <Input
              id="pinboard-name-input"
              data-testid="pinboard-name-input"
              value={name}
              maxLength={32}
              placeholder="例如：常用回复、项目编码"
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>标识颜色</Label>
            <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="固定板颜色">
              {PINBOARD_COLOR_OPTIONS.map((opt) => {
                const active = color === opt.value;
                return (
                  <Button
                    key={opt.value}
                    type="button"
                    size="xs"
                    variant={active ? 'secondary' : 'outline'}
                    role="radio"
                    aria-checked={active}
                    onClick={() => setColor(opt.value)}
                    className={cn(
                      'gap-1.5',
                      active && 'border-primary ring-1 ring-primary/40'
                    )}
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: opt.swatchCss }}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                    {active && <Check className="size-3 text-primary" />}
                  </Button>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-supporting text-destructive">
              {error}
            </p>
          )}
        </form>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            取消
          </Button>
          <Button
            type="submit"
            form="pinboard-manage-form"
            disabled={submitting}
            data-testid="pinboard-save-btn"
          >
            {submitting ? '保存中…' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
