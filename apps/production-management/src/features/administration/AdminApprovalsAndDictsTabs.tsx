import { useState } from 'react'
import { Plus, Trash2 } from '@swhi/system-ui/icons'
import { Button, Checkbox, IconButton, Input, Panel, ToneBadge } from '@swhi/system-ui'
import { Empty, FormField, KeyValue, SectionHeading } from '@swhi/system-ui/patterns'
import type {
  ApprovalRouteConfig,
  DictionaryConfig,
  Person,
  SystemConfigRelease,
} from '@/types/domain'

const PROCESSES: ApprovalRouteConfig['process'][] = [
  '项目关闭',
  '项目重开',
  '后评价审议',
  '产品质量核对',
  '计划审批',
]

export interface AdminApprovalsTabProps {
  people: Person[]
  activeVersion?: SystemConfigRelease
  isAdmin: boolean
  onSaveRoute: (route: ApprovalRouteConfig, approverId: string, checked: boolean) => void
}

export function AdminApprovalsTab({
  people,
  activeVersion,
  isAdmin,
  onSaveRoute,
}: AdminApprovalsTabProps) {
  const routeSelections = activeVersion?.approvalRoutes ?? []
  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="审批岗位配置"
          description="审批人必须有效且与申请人不同；缺人审批链会阻断业务提交或配置发布。"
        />
      </div>
      <div className="divide-y divide-border">
        {PROCESSES.map((process) => {
          const route = routeSelections.find((item) => item.process === process) ?? {
            id: `route-${process}`,
            process,
            approverIds: [],
          }
          return (
            <fieldset
              className="space-y-3 p-4"
              key={process}
              disabled={!isAdmin || activeVersion?.status !== '草稿'}
            >
              <legend className="text-control font-semibold text-foreground">{process}</legend>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {people.map((person) => (
                  <label
                    key={person.id}
                    className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-control"
                  >
                    <Checkbox
                      checked={route.approverIds.includes(person.id)}
                      onCheckedChange={(value) => onSaveRoute(route, person.id, value === true)}
                    />
                    <span className="min-w-0 flex-1 truncate text-foreground">{person.name}</span>
                    <small className="max-w-[45%] truncate text-supporting text-muted-foreground">
                      {person.department}
                    </small>
                  </label>
                ))}
              </div>
              <small className="block text-supporting text-muted-foreground">
                当前审批人：
                {route.approverIds
                  .map((id) => people.find((person) => person.id === id)?.name ?? id)
                  .join('、') || '未配置'}
              </small>
            </fieldset>
          )
        })}
      </div>
    </Panel>
  )
}

export interface AdminDictionariesTabProps {
  activeVersion?: SystemConfigRelease
  isAdmin: boolean
  onSaveDictionary: (values: DictionaryConfig['values']) => void
  onSaveTemplateVersion: (templateVersion: string) => void
}

export function AdminDictionariesTab({
  activeVersion,
  isAdmin,
  onSaveDictionary,
  onSaveTemplateVersion,
}: AdminDictionariesTabProps) {
  const selectedDictionary = activeVersion?.dictionaries[0]
  const [dictionaryValues, setDictionaryValues] = useState<DictionaryConfig['values'] | null>(null)
  const [newValue, setNewValue] = useState({ value: '', label: '' })
  const [templateValue, setTemplateValue] = useState<string | null>(null)
  const editable = isAdmin && activeVersion?.status === '草稿'

  return (
    <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
          <SectionHeading title="业务字典" />
          <ToneBadge tone="brand">{activeVersion?.dictionaries.length ?? 0} 组</ToneBadge>
        </div>
        <div className="space-y-3 p-4">
          {selectedDictionary ? (
            <>
              <h3 className="text-control font-semibold text-foreground">{selectedDictionary.name}</h3>
              <div className="space-y-2">
                {(dictionaryValues ?? selectedDictionary.values).map((item, index) => (
                  <div
                    key={index}
                    className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] sm:items-end"
                  >
                    <FormField label="值" htmlFor={`admin-dict-value-${index}`}>
                      <Input
                        id={`admin-dict-value-${index}`}
                        disabled={!editable}
                        value={item.value}
                        onChange={(event) =>
                          setDictionaryValues((current) =>
                            (current ?? selectedDictionary.values).map((row, i) =>
                              i === index ? { ...row, value: event.target.value } : row,
                            ),
                          )
                        }
                      />
                    </FormField>
                    <FormField label="显示名称" htmlFor={`admin-dict-label-${index}`}>
                      <Input
                        id={`admin-dict-label-${index}`}
                        disabled={!editable}
                        value={item.label}
                        onChange={(event) =>
                          setDictionaryValues((current) =>
                            (current ?? selectedDictionary.values).map((row, i) =>
                              i === index ? { ...row, label: event.target.value } : row,
                            ),
                          )
                        }
                      />
                    </FormField>
                    <label className="flex h-10 items-center gap-2 text-control text-foreground">
                      <Checkbox
                        disabled={!editable}
                        checked={item.active}
                        onCheckedChange={(value) =>
                          setDictionaryValues((current) =>
                            (current ?? selectedDictionary.values).map((row, i) =>
                              i === index ? { ...row, active: value === true } : row,
                            ),
                          )
                        }
                      />
                      <span>启用</span>
                    </label>
                    {editable ? (
                      <IconButton
                        type="button"
                        variant="ghost"
                        className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                        aria-label={`删除字典项 ${item.label || item.value || index + 1}`}
                        onClick={() =>
                          setDictionaryValues((current) =>
                            (current ?? selectedDictionary.values).filter((_, i) => i !== index),
                          )
                        }
                      >
                        <Trash2 size={15} />
                      </IconButton>
                    ) : null}
                  </div>
                ))}
              </div>
              {editable ? (
                <>
                  <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border p-3">
                    <FormField label="唯一字典值" htmlFor="admin-dict-value" className="min-w-[140px] flex-1">
                      <Input
                        id="admin-dict-value"
                        value={newValue.value}
                        onChange={(event) =>
                          setNewValue((current) => ({ ...current, value: event.target.value }))
                        }
                        placeholder="唯一字典值"
                      />
                    </FormField>
                    <FormField label="显示名称" htmlFor="admin-dict-label" className="min-w-[140px] flex-1">
                      <Input
                        id="admin-dict-label"
                        value={newValue.label}
                        onChange={(event) =>
                          setNewValue((current) => ({ ...current, label: event.target.value }))
                        }
                        placeholder="显示名称"
                      />
                    </FormField>
                    <Button
                      variant="outline"
                      type="button"
                      className="gap-1.5"
                      disabled={!newValue.value.trim() || !newValue.label.trim()}
                      onClick={() => {
                        if (!newValue.value.trim() || !newValue.label.trim()) return
                        setDictionaryValues((current) => [
                          ...(current ?? selectedDictionary.values),
                          {
                            value: newValue.value.trim(),
                            label: newValue.label.trim(),
                            active: true,
                          },
                        ])
                        setNewValue({ value: '', label: '' })
                      }}
                    >
                      <Plus size={13} />
                      添加
                    </Button>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => onSaveDictionary(dictionaryValues ?? selectedDictionary.values)}
                  >
                    保存字典草稿
                  </Button>
                </>
              ) : null}
            </>
          ) : (
            <Empty title="没有字典配置" detail="请先创建配置草稿或检查已发布版本。" />
          )}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="border-b border-border p-4">
          <SectionHeading title="表单模板引用" />
        </div>
        <div className="space-y-3 p-4">
          <FormField label="模板目录 / 版本号" htmlFor="admin-template-version">
            <Input
              id="admin-template-version"
              disabled={!editable}
              value={templateValue ?? activeVersion?.templateVersion ?? ''}
              onChange={(event) => setTemplateValue(event.target.value)}
            />
          </FormField>
          {editable && activeVersion ? (
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => {
                onSaveTemplateVersion((templateValue ?? activeVersion.templateVersion).trim())
                setTemplateValue(null)
              }}
            >
              保存模板版本
            </Button>
          ) : null}
          <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
            <KeyValue label="固定结构来源">
              <strong className="font-medium text-foreground">QB-2021 标准表单语义映射定义</strong>
              <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                本页不生成已签署表单，也不替代归口电子签章或正式档案导出。
              </small>
            </KeyValue>
          </div>
        </div>
      </Panel>
    </div>
  )
}
