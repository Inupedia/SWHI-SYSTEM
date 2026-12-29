import { useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Spinner,
  Textarea,
  notify,
} from '@swhi/system-ui';
import { FileUp, Upload } from '@swhi/system-ui/icons';

export interface SkillImportDialogProps {
  open: boolean;
  isOrgScope: boolean;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { skillMarkdown: string; slugOverride?: string }) => Promise<void>;
}

const SAMPLE_SKILL_TEMPLATE = [
  '---',
  'name: "hydro-calculation-check"',
  'title: "水工计算书关键参数复核"',
  'description: "针对特征水位、稳定安全系数与荷载组合的标准复核规程"',
  'allowed-tools: "files.workspace.read_document"',
  '---',
  '',
  '# 水工计算书关键参数复核规程',
  '',
  '1. 读取目标计算书正文，核对工程等别、建筑物级别与洪水标准一致性。',
  '2. 逐项检查基本荷载组合与特殊荷载组合下的抗滑稳定安全系数是否满足规范下限。',
].join('\n');

export function SkillImportDialog({
  open,
  isOrgScope,
  submitting,
  onOpenChange,
  onSubmit,
}: SkillImportDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [skillMarkdown, setSkillMarkdown] = useState('');
  const [slugOverride, setSlugOverride] = useState('');

  const handleLoadLocalFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 96_000) {
      notify.error('SKILL.md 文件体积不能超过 96 KB');
      return;
    }
    const text = await file.text();
    setSkillMarkdown(text);
  };

  const handleConfirm = async () => {
    if (skillMarkdown.trim().length < 10) {
      notify.error('请粘贴或上传有效的 SKILL.md 内容');
      return;
    }
    await onSubmit({
      skillMarkdown: skillMarkdown.trim(),
      ...(slugOverride.trim() ? { slugOverride: slugOverride.trim() } : {}),
    });
    setSkillMarkdown('');
    setSlugOverride('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="ai-skill-import-dialog" className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isOrgScope ? '导入组织级标准 SKILL.md' : '导入个人 SKILL.md 技能'}
          </DialogTitle>
          <DialogDescription>
            兼容 Anthropic Agent Skills 与 DSH 原生 YAML Frontmatter 格式，保存后自动生成不可变 v1 快照。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,text/markdown,text/plain"
              className="sr-only"
              onChange={(e) => {
                void handleLoadLocalFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="size-4" aria-hidden="true" />
              选择本地 SKILL.md
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setSkillMarkdown(SAMPLE_SKILL_TEMPLATE)}
            >
              填入标准示例模板
            </Button>
          </div>

          <Field>
            <FieldLabel>覆盖唯一标识 Slug（可选）</FieldLabel>
            <Input
              value={slugOverride}
              placeholder="留空则默认读取 YAML Frontmatter 中的 name 字段"
              onChange={(e) => setSlugOverride(e.target.value)}
            />
            <FieldDescription>仅限小写字母、数字与短横线（如 hydro-calc-sop）。</FieldDescription>
          </Field>

          <Field>
            <FieldLabel>SKILL.md 完整内容</FieldLabel>
            <Textarea
              rows={11}
              data-testid="ai-skill-import-textarea"
              value={skillMarkdown}
              placeholder="粘贴带有 --- YAML Frontmatter --- 的 SKILL.md 文档…"
              onChange={(e) => setSkillMarkdown(e.target.value)}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            data-testid="ai-skill-import-confirm-btn"
            disabled={submitting}
            onClick={() => void handleConfirm()}
          >
            {submitting ? (
              <Spinner className="size-4" aria-hidden="true" />
            ) : (
              <Upload className="size-4" aria-hidden="true" />
            )}
            解析并导入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
