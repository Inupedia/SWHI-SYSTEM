import { useState } from 'react'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
  Input,
  SelectControl,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import {
  CheckCircle2,
  FileText,
  FolderOpen,
  PackageCheck,
  Plus,
  Send,
  Upload,
  X,
} from '@swhi/system-ui/icons'
import type {
  CollabWorkflowAttachment,
  CollabWorkflowTask,
} from '@/integration/collab-workflow-api'

const DISCIPLINE_OPTIONS = [
  '水工',
  '地质',
  '施工',
  '机电',
  '水文',
  '测量',
  '造价',
  '环水保',
].map((value) => ({ value, label: `${value}专业` }))

export function CreateCollabTaskDialog({
  open,
  onOpenChange,
  busy,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  onSubmit: (input: {
    title: string
    discipline: string
    assigneeName?: string
    checkerName?: string
    reviewerName?: string
    description?: string
  }) => Promise<boolean>
}) {
  const [title, setTitle] = useState('')
  const [discipline, setDiscipline] = useState('水工')
  const [assigneeName, setAssigneeName] = useState('')
  const [checkerName, setCheckerName] = useState('')
  const [reviewerName, setReviewerName] = useState('')
  const [description, setDescription] = useState('')

  const handleConfirm = async () => {
    if (!title.trim() || busy) return
    const ok = await onSubmit({
      title: title.trim(),
      discipline,
      assigneeName: assigneeName.trim() || undefined,
      checkerName: checkerName.trim() || undefined,
      reviewerName: reviewerName.trim() || undefined,
      description: description.trim() || undefined,
    })
    if (ok) {
      setTitle('')
      setAssigneeName('')
      setCheckerName('')
      setReviewerName('')
      setDescription('')
      onOpenChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={busy || !title.trim()}
              onClick={() => void handleConfirm()}
            >
              <Plus size={14} />
              正式派工并同步项目群
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>派发设计任务</DialogTitle>
          <DialogDescription>
            明确专业归属与三审岗位责任人，派发后自动同步任务卡片至项目协同群。
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 py-1 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormField label="任务名称" required>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：溢洪道消力池结构计算书及施工详图"
              />
            </FormField>
          </div>
          <FormField label="所属专业">
            <SelectControl
              label="所属专业"
              value={discipline}
              onChange={setDiscipline}
              options={DISCIPLINE_OPTIONS}
            />
          </FormField>
          <FormField label="设计主办">
            <Input
              value={assigneeName}
              onChange={(e) => setAssigneeName(e.target.value)}
              placeholder="留空默认当前账号"
            />
          </FormField>
          <FormField label="校核主办">
            <Input
              value={checkerName}
              onChange={(e) => setCheckerName(e.target.value)}
              placeholder="选填校核负责人"
            />
          </FormField>
          <FormField label="审查主办">
            <Input
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="选填审查负责人"
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="成果要求与边界说明">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="说明交付图件、计算书范围或控制节点要求"
              />
            </FormField>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function CreateCollabHandoffDialog({
  open,
  onOpenChange,
  busy,
  isEnterpriseHost,
  handoffFiles,
  setHandoffFiles,
  onPickOrUpload,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  isEnterpriseHost: boolean
  handoffFiles: CollabWorkflowAttachment[]
  setHandoffFiles: (files: CollabWorkflowAttachment[]) => void
  onPickOrUpload: (mode: 'pick' | 'upload', file?: File) => Promise<void>
  onSubmit: (input: {
    title: string
    fromDiscipline: string
    toDiscipline: string
    receiverName: string
    description: string
  }) => Promise<boolean>
}) {
  const [title, setTitle] = useState('')
  const [fromDiscipline, setFromDiscipline] = useState('水工')
  const [toDiscipline, setToDiscipline] = useState('地质')
  const [receiverName, setReceiverName] = useState('地质专业负责人')
  const [description, setDescription] = useState('')

  const handleConfirm = async () => {
    if (!title.trim() || handoffFiles.length === 0 || busy) return
    const ok = await onSubmit({
      title: title.trim(),
      fromDiscipline,
      toDiscipline,
      receiverName: receiverName.trim() || `${toDiscipline}专业负责人`,
      description: description.trim(),
    })
    if (ok) {
      setTitle('')
      setDescription('')
      onOpenChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={busy || !title.trim() || handoffFiles.length === 0}
              onClick={() => void handleConfirm()}
            >
              <Send size={14} />
              发出提资单
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>发起跨专业提资</DialogTitle>
          <DialogDescription>
            锁定提资图纸或参数文件版本，向下游接收专业发出正式提资签收单。
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 py-1 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormField label="提资主题" required>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：向地质专业提供坝基开挖轮廓条件图 V1"
              />
            </FormField>
          </div>
          <FormField label="提资专业">
            <SelectControl
              label="提资专业"
              value={fromDiscipline}
              onChange={setFromDiscipline}
              options={DISCIPLINE_OPTIONS}
            />
          </FormField>
          <FormField label="接收专业">
            <SelectControl
              label="接收专业"
              value={toDiscipline}
              onChange={(next) => {
                setToDiscipline(next)
                setReceiverName(`${next}专业负责人`)
              }}
              options={DISCIPLINE_OPTIONS}
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="接收负责人">
              <Input value={receiverName} onChange={(e) => setReceiverName(e.target.value)} />
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField label="接口边界与适用说明">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="说明关键高程、荷载组合、控制参数或适用对象范围"
              />
            </FormField>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <FormField label="锁定提资文件" required>
              <div className="flex flex-wrap items-center gap-2">
                {isEnterpriseHost ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void onPickOrUpload('pick')}
                  >
                    <FolderOpen size={13} />
                    从文件中心选图
                  </Button>
                ) : null}
                <FileButton
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onSelect={(files) => {
                    const f = files[0]
                    if (f) void onPickOrUpload('upload', f)
                  }}
                >
                  <Upload size={13} />
                  上传本地提资文件
                </FileButton>
              </div>
            </FormField>
            {handoffFiles.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {handoffFiles.map((file, idx) => (
                  <span
                    key={`${file.ref.resourceId}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-secondary py-0.5 pl-2.5 pr-1 text-supporting text-foreground"
                  >
                    <FileText size={12} className="shrink-0 text-primary" aria-hidden="true" />
                    <span className="max-w-56 truncate">{file.name ?? file.ref.resourceId}</span>
                    <IconButton
                      variant="ghost"
                      size="xs"
                      aria-label={`移除 ${file.name ?? '附件'}`}
                      onClick={() =>
                        setHandoffFiles(handoffFiles.filter((_, itemIdx) => itemIdx !== idx))
                      }
                    >
                      <X size={12} />
                    </IconButton>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function CreateCollabDeliveryDialog({
  open,
  onOpenChange,
  busy,
  stageName,
  completedTasks,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  stageName: string
  completedTasks: CollabWorkflowTask[]
  onSubmit: (input: { title: string; summary: string }) => Promise<boolean>
}) {
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')

  const handleConfirm = async () => {
    if (!title.trim() || busy) return
    const ok = await onSubmit({ title: title.trim(), summary: summary.trim() })
    if (ok) {
      setTitle('')
      setSummary('')
      onOpenChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={busy || !title.trim()}
              onClick={() => void handleConfirm()}
            >
              <PackageCheck size={14} />
              确认归档并通知项目群
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>新建正式成果交付与归档</DialogTitle>
          <DialogDescription>
            自动汇集本阶段已通过三审校审的锁定成果版本，建立正式归档批次。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div className="rounded-lg bg-surface-secondary/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-supporting font-medium text-foreground">
                将纳入归档的审查通过任务
              </span>
              <ToneBadge tone={completedTasks.length > 0 ? 'success' : 'neutral'}>
                {completedTasks.length} 项就绪
              </ToneBadge>
            </div>
            {completedTasks.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {completedTasks.slice(0, 5).map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center gap-1.5 text-supporting text-muted-foreground"
                  >
                    <CheckCircle2 size={12} className="shrink-0 text-success" aria-hidden="true" />
                    <span className="truncate text-foreground">{task.title}</span>
                    <span className="shrink-0">· {task.discipline}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-supporting text-muted-foreground">
                当前尚无「已完成」状态的审查通过任务，归档批次将先建立空目录记录。
              </p>
            )}
          </div>
          <FormField label="交付归档批次名称" required>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`如：${stageName}正式成果归档批次 V1`}
            />
          </FormField>
          <FormField label="交付与归档说明">
            <Textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="说明交付对象、签署核验或归档卷册备注"
            />
          </FormField>
        </div>
      </DialogContent>
    </Dialog>
  )
}
