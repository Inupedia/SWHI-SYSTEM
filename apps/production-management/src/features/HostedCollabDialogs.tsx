import { useState } from 'react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
  notify,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import { createCollabProject } from '@/integration/collab-workflow-api'

export interface CreateCollabProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (created: { id: string; currentStageId: string; name: string }) => void
}

export function CreateCollabProjectDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateCollabProjectDialogProps) {
  const [code, setCode] = useState(() => `SY-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`)
  const [name, setName] = useState('')
  const [type, setType] = useState('水库工程')
  const [region, setRegion] = useState('四川')
  const [basin, setBasin] = useState('长江流域')
  const [ownerName, setOwnerName] = useState('水利建设管理局')
  const [stageName, setStageName] = useState('初步设计')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async () => {
    if (!code.trim() || !name.trim() || saving) return
    setSaving(true)
    try {
      const res = await createCollabProject({
        code: code.trim(),
        name: name.trim(),
        type: type.trim() || '水库工程',
        region: region.trim() || '四川',
        basin: basin.trim() || '长江流域',
        ownerName: ownerName.trim() || '业主单位',
        stageName: stageName.trim() || '初步设计',
        description: description.trim(),
      })
      notify.success('协同项目已创建', {
        description: [
          res.project.fileSpaceRootId ? '文件中心项目目录已初始化' : null,
          res.project.conversationId ? '即时通讯项目协同群已建立' : null,
        ]
          .filter(Boolean)
          .join('；') || '已落盘至生产管理数据库',
      })
      onOpenChange(false)
      onCreated({
        id: res.project.id,
        currentStageId: res.project.currentStageId,
        name: res.project.name,
      })
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '创建协同项目失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>新建协同设计项目</DialogTitle>
          <DialogDescription>
            创建后将自动在文件中心初始化 9 类工程目录，并在即时通讯建立绑定项目协同群。
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 py-1 sm:grid-cols-2">
          <FormField label="项目编号" required>
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="如 SY-2026-101" />
          </FormField>
          <FormField label="工程类型">
            <Input value={type} onChange={(e) => setType(e.target.value)} placeholder="水库工程" />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="项目名称" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：清源水库除险加固工程"
              />
            </FormField>
          </div>
          <FormField label="设计阶段">
            <Input value={stageName} onChange={(e) => setStageName(e.target.value)} placeholder="初步设计" />
          </FormField>
          <FormField label="业主单位">
            <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          </FormField>
          <FormField label="所属地区">
            <Input value={region} onChange={(e) => setRegion(e.target.value)} />
          </FormField>
          <FormField label="所属流域">
            <Input value={basin} onChange={(e) => setBasin(e.target.value)} />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="工程概况说明">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="简要说明本次设计范围、边界条件或协同目标"
              />
            </FormField>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            size="sm"
            disabled={!code.trim() || !name.trim() || saving}
            onClick={() => void handleSubmit()}
          >
            {saving ? '正在创建并联动空间…' : '创建并进入协同流程'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
