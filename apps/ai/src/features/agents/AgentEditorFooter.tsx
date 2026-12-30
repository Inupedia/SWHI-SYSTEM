import type { AiPublishStatus } from '@swhi/system-contracts';
import { Button, DropdownMenuItem, DropdownMenuSeparator, Spinner } from '@swhi/system-ui';
import { ArrowUpCircle, Play, Save, Sparkles, Trash2 } from '@swhi/system-ui/icons';
import { EditorSheetFooter } from '../shared/EditorSheetFooter';
import { DANGER_MENU_ITEM } from '../shared/stage-layout';
import type { AgentDraftForm } from './AgentEditorSheet';

export interface AgentEditorFooterProps {
  draft: AgentDraftForm;
  saving: boolean;
  onCancel: () => void;
  onTrial: () => void;
  onSave: (status?: AiPublishStatus) => void;
  onDelete?: () => void;
  onTryInWorkbench?: () => void;
}

/** 试运行 stays visible; 工作台运行 / 删除 live in the「…」menu so the footer is always one row. */
export function AgentEditorFooter({
  draft,
  saving,
  onCancel,
  onTrial,
  onSave,
  onDelete,
  onTryInWorkbench,
}: AgentEditorFooterProps) {
  return (
    <EditorSheetFooter
      more={
        (!draft.isNew && onTryInWorkbench) || (!draft.isNew && !draft.builtIn) ? (
          <>
            {!draft.isNew && onTryInWorkbench ? (
              <DropdownMenuItem onSelect={onTryInWorkbench}>
                <Sparkles className="size-3.5" aria-hidden="true" />
                工作台运行已保存版
              </DropdownMenuItem>
            ) : null}
            {!draft.isNew && !draft.builtIn ? (
              <>
                {onTryInWorkbench ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  className={DANGER_MENU_ITEM}
                  disabled={saving}
                  onSelect={onDelete}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  删除智能体
                </DropdownMenuItem>
              </>
            ) : null}
          </>
        ) : undefined
      }
      secondary={
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="ai-trial-draft-btn"
          disabled={saving}
          onClick={onTrial}
        >
          <Play className="size-3.5" aria-hidden="true" />
          试运行草稿
        </Button>
      }
      actions={
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={onCancel}
          >
            取消
          </Button>
          {!draft.builtIn &&
          draft.scope === 'personal' &&
          draft.publishStatus !== 'pending_review' ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => onSave('pending_review')}
            >
              <ArrowUpCircle className="size-4" aria-hidden="true" />
              申请升级组织级
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            data-testid="ai-save-agent-btn"
            disabled={saving}
            onClick={() => onSave()}
          >
            {saving ? (
              <Spinner className="size-4" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            保存编排
          </Button>
        </>
      }
    />
  );
}
