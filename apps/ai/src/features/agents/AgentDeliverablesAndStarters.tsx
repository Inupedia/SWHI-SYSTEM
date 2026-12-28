import { useState } from 'react';
import {
  Button,
  Field,
  FieldLabel,
  IconButton,
  Input,
} from '@swhi/system-ui';
import { Plus, X } from '@swhi/system-ui/icons';
import type { EditableAgentStarter } from '../shared/ai-labels';

export interface AgentDeliverablesAndStartersProps {
  deliverables: readonly string[];
  starters: readonly EditableAgentStarter[];
  onChangeDeliverables: (next: string[]) => void;
  onChangeStarters: (next: EditableAgentStarter[]) => void;
}

export function AgentDeliverablesAndStarters({
  deliverables,
  starters,
  onChangeDeliverables,
  onChangeStarters,
}: AgentDeliverablesAndStartersProps) {
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newStarterTitle, setNewStarterTitle] = useState('');
  const [newStarterPrompt, setNewStarterPrompt] = useState('');

  const handleAddDeliverable = () => {
    const trimmed = newDeliverable.trim();
    if (!trimmed || deliverables.length >= 6) return;
    if (!deliverables.includes(trimmed)) {
      onChangeDeliverables([...deliverables, trimmed]);
    }
    setNewDeliverable('');
  };

  const handleRemoveDeliverable = (target: string) => {
    onChangeDeliverables(deliverables.filter((item) => item !== target));
  };

  const handleAddStarter = () => {
    const title = newStarterTitle.trim();
    const prompt = newStarterPrompt.trim();
    if (!title || !prompt || starters.length >= 4) return;
    onChangeStarters([...starters, { title, prompt }]);
    setNewStarterTitle('');
    setNewStarterPrompt('');
  };

  const handleRemoveStarter = (index: number) => {
    onChangeStarters(starters.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-5">
      <Field>
        <FieldLabel>可交付成果清单（{deliverables.length}/6）</FieldLabel>
        {deliverables.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pb-1">
            {deliverables.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 rounded-full bg-secondary pl-2.5 pr-1 py-0.5 text-caption font-medium text-secondary-foreground"
              >
                <span className="truncate">{item}</span>
                <IconButton
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-label={`移除成果 ${item}`}
                  tooltip="移除"
                  onClick={() => handleRemoveDeliverable(item)}
                >
                  <X className="size-3" aria-hidden="true" />
                </IconButton>
              </span>
            ))}
          </div>
        ) : null}
        {deliverables.length < 6 ? (
          <div className="flex items-center gap-2">
            <Input
              value={newDeliverable}
              placeholder="输入标准交付成果名称，按回车添加…"
              onChange={(e) => setNewDeliverable(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleAddDeliverable();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!newDeliverable.trim()}
              onClick={handleAddDeliverable}
            >
              添加
            </Button>
          </div>
        ) : null}
      </Field>

      <Field>
        <FieldLabel>一键启动推荐任务（{starters.length}/4）</FieldLabel>
        {starters.length > 0 ? (
          <div className="space-y-1.5 pb-1.5">
            {starters.map((s, idx) => (
              <div
                key={`${s.title}-${idx}`}
                className="flex items-start justify-between gap-2 rounded-md border border-border/80 bg-muted/25 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-control font-medium text-foreground">
                    {s.title}
                  </div>
                  <div className="line-clamp-1 text-caption text-muted-foreground">
                    {s.prompt}
                  </div>
                </div>
                <IconButton
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-label={`移除启动项 ${s.title}`}
                  tooltip="移除该推荐任务"
                  onClick={() => handleRemoveStarter(idx)}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </IconButton>
              </div>
            ))}
          </div>
        ) : null}
        {starters.length < 4 ? (
          <div className="space-y-2 rounded-md border border-dashed border-border/85 p-3">
            <Input
              value={newStarterTitle}
              placeholder="展示标题（如：校审当前选中的技术报告正文）"
              onChange={(e) => setNewStarterTitle(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Input
                value={newStarterPrompt}
                placeholder="实际发送的完整任务指令…"
                onChange={(e) => setNewStarterPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleAddStarter();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!newStarterTitle.trim() || !newStarterPrompt.trim()}
                onClick={handleAddStarter}
              >
                <Plus className="size-4" aria-hidden="true" />
                添加
              </Button>
            </div>
          </div>
        ) : null}
      </Field>
    </div>
  );
}
