import type { FormEvent } from 'react'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Panel, SectionHeading, Select } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Input } from '@swhi/system-ui/ui/input'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { MaterialDraftInput } from '@/services/materials'
import type { Discipline, MaterialAccessMode, MaterialFolder, MaterialType, Person } from '@/types/domain'
import {
  MATERIAL_BUSINESS_USAGES,
  MATERIAL_FILE_FORMATS,
  MATERIAL_ROOT_CATEGORIES,
  type MaterialRootCategory,
} from '@/types/dictionaries'
import { fileAccept, formatSize, materialTypes } from './shared'

export interface MaterialRegistrationPanelProps {
  draft: MaterialDraftInput
  folders?: MaterialFolder[]
  registrationFile: File | null
  setRegistrationFile: (file: File | null) => void
  disciplines: Discipline[]
  people: Person[]
  isProjectLead: boolean
  busy: boolean
  updateDraft: <Key extends keyof MaterialDraftInput>(key: Key, value: MaterialDraftInput[Key]) => void
  onSubmit: (event: FormEvent) => void
}

export function MaterialRegistrationPanel({
  draft,
  folders = [],
  registrationFile,
  setRegistrationFile,
  disciplines,
  people,
  isProjectLead,
  busy,
  updateDraft,
  onSubmit,
}: MaterialRegistrationPanelProps) {
  return (
    <div className="flex max-h-[min(42%,480px)] shrink-0 flex-col">
      <Panel className="flex min-h-0 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-border p-4">
          <SectionHeading
            title="登记来源材料"
            description="实际文件可稍后补齐；没有实际文件不能完成登记"
          />
        </div>
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ScrollArea className="flex-1" contentClassName="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            <FormField label="材料编号" htmlFor="material-no" required>
              <Input
                id="material-no"
                className="h-10 text-control"
                value={draft.materialNo}
                maxLength={50}
                required
                onChange={(event) => updateDraft('materialNo', event.target.value)}
                placeholder="例如 ZL-2026-025"
              />
            </FormField>
            <FormField label="材料名称" htmlFor="material-name" required>
              <Input
                id="material-name"
                className="h-10 text-control"
                value={draft.name}
                maxLength={200}
                required
                onChange={(event) => updateDraft('name', event.target.value)}
              />
            </FormField>
            <Select
              label="目录归类"
              size="standard"
              value={draft.directoryCategory ?? '设计'}
              onChange={(value) => {
                updateDraft('directoryCategory', value as MaterialRootCategory)
                updateDraft('folderId', undefined)
              }}
              options={MATERIAL_ROOT_CATEGORIES.map((value) => ({ value, label: `${value}类目录` }))}
            />
            <Select
              label="归属子目录"
              size="standard"
              value={draft.folderId ?? ''}
              onChange={(value) => {
                const chosen = folders.find((item) => item.id === value)
                updateDraft('folderId', value || undefined)
                if (chosen) updateDraft('directoryCategory', chosen.rootCategory)
              }}
              options={[
                { value: '', label: `${draft.directoryCategory ?? '设计'}（根目录）` },
                ...folders
                  .filter((item) => !draft.directoryCategory || item.rootCategory === draft.directoryCategory)
                  .map((item) => ({ value: item.id, label: `${item.rootCategory} / ${item.name}` })),
              ]}
            />
            <Select
              label="材料类型"
              size="standard"
              value={draft.type}
              onChange={(value) => updateDraft('type', value as MaterialType)}
              options={materialTypes.map((value) => ({ value, label: value }))}
            />
            <Select
              label="业务用途"
              size="standard"
              value={draft.businessUsage ?? '基础资料'}
              onChange={(value) => updateDraft('businessUsage', value)}
              options={MATERIAL_BUSINESS_USAGES.map((value) => ({ value, label: value }))}
            />
            <Select
              label="文件形式"
              size="standard"
              value={draft.fileFormat ?? '文档'}
              onChange={(value) => updateDraft('fileFormat', value)}
              options={MATERIAL_FILE_FORMATS.map((value) => ({ value, label: value }))}
            />
            <Select
              label="专业"
              size="standard"
              value={draft.disciplineId ?? ''}
              onChange={(value) => updateDraft('disciplineId', value || null)}
              options={[
                { value: '', label: '项目级材料' },
                ...disciplines.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
            <FormField label="收发日期" htmlFor="material-received-date" required>
              <DatePicker
                id="material-received-date"
                className="h-10 text-control"
                value={draft.receivedDate}
                required
                onChange={(nextDate) => updateDraft('receivedDate', nextDate)}
              />
            </FormField>
            <Select
              label="收发方向"
              size="compact"
              value={draft.direction}
              onChange={(value) => updateDraft('direction', value as MaterialDraftInput['direction'])}
              options={['接收', '发出'].map((value) => ({ value, label: value }))}
            />
            <FormField label="传递方式" htmlFor="material-transfer-method" required>
              <Input
                id="material-transfer-method"
                className="h-10 text-control"
                value={draft.transferMethod}
                maxLength={100}
                required
                onChange={(event) => updateDraft('transferMethod', event.target.value)}
              />
            </FormField>
            <FormField label="发件人／单位" htmlFor="material-sender" required>
              <Input
                id="material-sender"
                className="h-10 text-control"
                value={draft.sender}
                maxLength={200}
                required
                onChange={(event) => updateDraft('sender', event.target.value)}
              />
            </FormField>
            <FormField label="收件人" htmlFor="material-receiver" required>
              <Input
                id="material-receiver"
                className="h-10 text-control"
                value={draft.receiver}
                maxLength={200}
                required
                onChange={(event) => updateDraft('receiver', event.target.value)}
              />
            </FormField>
            <FormField label="提供单位" htmlFor="material-provider-unit">
              <Input
                id="material-provider-unit"
                className="h-10 text-control"
                value={draft.providerUnit}
                maxLength={200}
                onChange={(event) => updateDraft('providerUnit', event.target.value)}
              />
            </FormField>
            <FormField label="提供日期" htmlFor="material-provider-date">
              <DatePicker
                id="material-provider-date"
                className="h-10 text-control"
                value={draft.providerDate}
                onChange={(nextDate) => updateDraft('providerDate', nextDate)}
              />
            </FormField>
            <Select
              label="材料负责人"
              size="wide"
              value={draft.ownerId}
              disabled={!isProjectLead}
              onChange={(value) => updateDraft('ownerId', value)}
              options={people.map((person) => ({
                value: person.id,
                label: `${person.name} · ${person.department}`,
              }))}
            />
            <Select
              label="默认访问范围"
              size="standard"
              value={draft.accessMode}
              onChange={(value) => updateDraft('accessMode', value as MaterialAccessMode)}
              options={[
                { value: '指定人员', label: '指定人员' },
                { value: '阶段成员', label: '阶段成员（查看与下载）' },
              ]}
            />
            <FormField
              label="实际文件"
              htmlFor="material-file"
              className="sm:col-span-2 xl:col-span-1"
              hint={
                registrationFile
                  ? `已选：${registrationFile.name} · ${formatSize(registrationFile.size)}`
                  : 'PDF、图片、Office；演示上限 20 MB。可先保存草稿。'
              }
            >
              <FileInput
                id="material-file"
                accept={fileAccept}
                onChange={(event) => setRegistrationFile(event.target.files?.[0] ?? null)}
              />
            </FormField>
            <FormField label="备注" htmlFor="material-note" className="sm:col-span-2">
              <Textarea
                id="material-note"
                rows={2}
                maxLength={2000}
                className="min-h-16 text-control"
                value={draft.note}
                onChange={(event) => updateDraft('note', event.target.value)}
              />
            </FormField>
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between xl:col-span-3">
              <p className="text-supporting leading-relaxed text-muted-foreground">
                “保存草稿”不会伪造附件；选中文件后提交会自动完成登记并进入待核对。
              </p>
              <Button type="submit" className="h-10 shrink-0" disabled={busy}>
                {busy ? '正在保存…' : registrationFile ? '保存并完成登记' : '保存材料草稿'}
              </Button>
            </div>
          </ScrollArea>
        </form>
      </Panel>
    </div>
  )
}
