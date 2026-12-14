import { Flag, GitBranch, ListTree } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import {
  DetailPlaceholder,
  Panel,
  SectionHeading,
  SelectControl,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { PlanNode, TeamAppointment } from '@/types/domain'
import { WORK_PACKAGE_TASK_TYPES, type WorkPackageTaskType } from '@/types/dictionaries'
import { aggregateProgress, findTimeControlConflicts, wbsContext } from './wbs'

export interface PlanInspectorProps {
  node: PlanNode | undefined
  nodes: PlanNode[]
  editable: boolean
  disciplines: { id: string; name: string }[]
  people: { id: string; name: string }[]
  appointments: TeamAppointment[]
  onChange: (patch: Partial<PlanNode>) => void
}

export function PlanInspector({
  node,
  nodes,
  editable,
  disciplines,
  people,
  appointments,
  onChange,
}: PlanInspectorProps) {
  if (!node) {
    return (
      <Panel as="aside" className="flex h-full min-h-0 flex-col overflow-hidden">
        <DetailPlaceholder
          icon={<ListTree size={22} strokeWidth={1.5} aria-hidden="true" />}
          title="选择一个目录"
          detail="从左侧 WBS 目录选择节点，查看日期、负责人、成果要求和资料交接安排。"
          items={[
            {
              icon: <Flag size={15} aria-hidden="true" />,
              title: '节点属性',
              detail: '核对专业、负责人、里程碑和完成反馈。',
            },
            {
              icon: <GitBranch size={15} aria-hidden="true" />,
              title: '层级与依赖',
              detail: '查看前置工作、成果要求和交接记录。',
            },
          ]}
        />
      </Panel>
    )
  }

  const ctx = wbsContext(nodes)
  const wbs = ctx.wbs.get(node.id) ?? ''
  const depth = ctx.depth.get(node.id) ?? 1
  const children = ctx.children.get(node.id) ?? []
  const hasChildren = children.length > 0
  const nodeKind = node.nodeKind ?? (node.isMilestone ? 'milestone' : hasChildren ? 'summary' : 'work-package')
  const isTimeControl = nodeKind === 'time-control'
  const conflicts = findTimeControlConflicts(nodes).filter(
    (item) => item.controlNodeId === node.id || item.childNodeId === node.id,
  )
  const activeLeadFor = (discId: string) =>
    appointments.find((item) => item.active && item.disciplineId === discId && item.role === '专业负责人')
  const selectedDisciplineIds = node.disciplineIds?.length
    ? node.disciplineIds
    : node.disciplineId
      ? [node.disciplineId]
      : []
  const missingLeadDisciplines = selectedDisciplineIds.filter((discId) => !activeLeadFor(discId))
  const dependencies = nodes.filter((item) => item.id !== node.id)
  const fieldId = (suffix: string) => `plan-${node.id}-${suffix}`
  const ownerOptions = [
    ...new Map(
      appointments
        .filter((item) => item.active && item.disciplineId === node.disciplineId)
        .map((item) => [
          item.personId,
          {
            value: item.personId,
            label: `${people.find((person) => person.id === item.personId)?.name ?? item.personId} · ${item.role}`,
          },
        ]),
    ).values(),
  ]
  const computedProgress = aggregateProgress(ctx, node)

  return (
    <Panel as="aside" className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border p-3.5">
        <SectionHeading
          title="目录详情"
          description={`WBS ${wbs} · ${node.id.slice(-8).toUpperCase()}`}
          actions={<ToneBadge tone="neutral">{depth} 级</ToneBadge>}
        />
      </div>
      <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-3.5 p-3.5">
        <FormField label="目录名称" htmlFor={fieldId('name')}>
          <Input
            id={fieldId('name')}
            className="h-9 text-control"
            value={node.name}
            disabled={!editable}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </FormField>

        <FormField label="节点用途">
          <SelectControl
            label={`${node.name} 节点用途`}
            value={nodeKind}
            disabled={!editable}
            className="h-9 w-full text-control"
            onChange={(value) => {
              const nextKind = value as NonNullable<PlanNode['nodeKind']>
              onChange({
                nodeKind: nextKind,
                isMilestone: nextKind === 'milestone',
                ...(nextKind === 'milestone' ? { endDate: node.startDate } : {}),
              })
            }}
            options={[
              { value: 'time-control', label: '时间控制节点（设总定起止边界，超限报冲突）' },
              { value: 'summary', label: '普通汇总节点（子项日期自动汇总）' },
              { value: 'work-package', label: '业务明细工作包（叶子节点）' },
              { value: 'milestone', label: '里程碑（关键时点）' },
            ]}
          />
        </FormField>

        {!hasChildren && !isTimeControl && !node.isMilestone && (
          <FormField label="工作包任务类型">
            <SelectControl
              label={`${node.name} 任务类型`}
              value={node.taskType ?? '设计'}
              disabled={!editable}
              className="h-9 w-full text-control"
              onChange={(value) => onChange({ taskType: value as WorkPackageTaskType })}
              options={WORK_PACKAGE_TASK_TYPES.map((value) => ({ value, label: value }))}
            />
          </FormField>
        )}

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          <FormField label="主责任专业">
            <SelectControl
              label={`${node.name} 责任专业`}
              value={node.disciplineId ?? ''}
              disabled={!editable}
              className="h-9 w-full text-control"
              onChange={(value) => {
                const nextDisc = value || null
                const autoLead = nextDisc ? activeLeadFor(nextDisc)?.personId ?? null : null
                const nextIds = nextDisc
                  ? [...new Set([nextDisc, ...(node.disciplineIds ?? [])])]
                  : []
                const nextOwners: Record<string, string> = {}
                for (const dId of nextIds) {
                  const leadId = activeLeadFor(dId)?.personId
                  if (leadId) nextOwners[dId] = leadId
                }
                onChange({
                  disciplineId: nextDisc,
                  ownerId: autoLead,
                  disciplineIds: nextIds.length ? nextIds : undefined,
                  disciplineOwners: Object.keys(nextOwners).length ? nextOwners : undefined,
                })
              }}
              options={[
                { value: '', label: '项目节点' },
                ...disciplines.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          </FormField>
          <FormField label={hasChildren ? '汇总负责人' : '节点负责人（自动读取专业负责人）'}>
            <SelectControl
              label={`${node.name} 负责人`}
              value={node.ownerId ?? ''}
              disabled={!editable || !node.disciplineId}
              className="h-9 w-full text-control"
              onChange={(value) => onChange({ ownerId: value || null })}
              options={[{ value: '', label: '待指定' }, ...ownerOptions]}
            />
          </FormField>
        </div>

        {!hasChildren && !isTimeControl && !node.isMilestone && (
          <fieldset className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-2.5">
            <legend className="px-1 text-supporting font-medium text-muted-foreground">
              多专业参与（同源工作包按专业拆分执行）
            </legend>
            <div className="space-y-1.5">
              {disciplines.map((disc) => {
                const checked = selectedDisciplineIds.includes(disc.id)
                const lead = activeLeadFor(disc.id)
                const leadName = lead ? people.find((p) => p.id === lead.personId)?.name : undefined
                return (
                  <label key={disc.id} className="flex items-center justify-between gap-2 text-supporting text-foreground">
                    <span className="flex items-center gap-2">
                      <Checkbox
                        checked={checked}
                        disabled={!editable}
                        onCheckedChange={(val) => {
                          const nextIds = val === true
                            ? [...new Set([...selectedDisciplineIds, disc.id])]
                            : selectedDisciplineIds.filter((id) => id !== disc.id)
                          const nextOwners: Record<string, string> = {}
                          for (const dId of nextIds) {
                            const lId = activeLeadFor(dId)?.personId
                            if (lId) nextOwners[dId] = lId
                          }
                          onChange({
                            disciplineIds: nextIds,
                            disciplineId: nextIds[0] ?? null,
                            ownerId: nextIds[0] ? (nextOwners[nextIds[0]] ?? null) : null,
                            disciplineOwners: nextOwners,
                          })
                        }}
                      />
                      <span>{disc.name}</span>
                    </span>
                    <span className="text-muted-foreground">{leadName ?? '未配负责人'}</span>
                  </label>
                )
              })}
            </div>
            {missingLeadDisciplines.length > 0 && (
              <p className="rounded-lg bg-warning-soft px-2.5 py-1.5 text-supporting text-warning">
                部分所选专业尚未配置有效负责人，请先在「项目团队」补齐后再发布。
              </p>
            )}
          </fieldset>
        )}

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          <FormField label="计划开始" htmlFor={fieldId('start')}>
            <DatePicker
              id={fieldId('start')}
              className="h-9 text-control"
              value={node.startDate}
              disabled={!editable || (hasChildren && !isTimeControl)}
              onChange={(nextDate) =>
                onChange({
                  startDate: nextDate,
                  endDate: node.isMilestone ? nextDate : node.endDate,
                })
              }
            />
          </FormField>
          <FormField label="计划结束" htmlFor={fieldId('end')}>
            <DatePicker
              id={fieldId('end')}
              className="h-9 text-control"
              value={node.endDate}
              disabled={!editable || (hasChildren && !isTimeControl) || node.isMilestone}
              onChange={(nextDate) => onChange({ endDate: nextDate })}
            />
          </FormField>
        </div>
        {isTimeControl ? (
          <p className="-mt-1 text-supporting text-muted-foreground">
            时间控制节点由设总定起止日期；下级明细超出范围将提示冲突，不会自动改写本节点日期。
          </p>
        ) : hasChildren ? (
          <p className="-mt-1 text-supporting text-muted-foreground">
            普通汇总节点日期由子项自动汇总，拖动甘特条形只调整末级工作。
          </p>
        ) : null}
        {conflicts.length > 0 && (
          <div className="space-y-1 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-supporting text-warning">
            <strong className="block font-semibold">时间控制冲突（{conflicts.length}）</strong>
            {conflicts.map((item) => (
              <p key={`${item.controlNodeId}-${item.childNodeId}-${item.message}`}>{item.message}</p>
            ))}
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto] items-end gap-3 rounded-xl bg-surface-secondary p-3">
          <FormField label="计划完成反馈" htmlFor={fieldId('progress')}>
            <div className="flex items-center gap-2">
              <Input
                id={fieldId('progress')}
                type="number"
                min={0}
                max={100}
                className="h-8 w-20 text-control tabular"
                value={computedProgress}
                disabled={!editable || hasChildren}
                onChange={(event) => {
                  const parsed = Number(event.target.value)
                  if (Number.isFinite(parsed)) {
                    onChange({ progress: Math.max(0, Math.min(100, Math.round(parsed))) })
                  }
                }}
              />
              <span className="text-supporting text-muted-foreground">%</span>
            </div>
          </FormField>
          <div className="flex items-center gap-1.5 pb-1">
            <Checkbox
              id={fieldId('milestone')}
              checked={node.isMilestone}
              disabled={!editable || hasChildren}
              onCheckedChange={(checked) =>
                onChange({
                  isMilestone: checked === true,
                  endDate: checked === true ? node.startDate : node.endDate,
                })
              }
            />
            <Label
              htmlFor={fieldId('milestone')}
              className="flex items-center gap-1 text-control font-normal text-foreground"
            >
              <Flag size={12} aria-hidden="true" />
              里程碑
            </Label>
          </div>
        </div>

        <FormField label="工程对象／适用范围" htmlFor={fieldId('scope')}>
          <Textarea
            id={fieldId('scope')}
            rows={2}
            className="min-h-14 text-control"
            value={node.scope}
            disabled={!editable}
            onChange={(event) => onChange({ scope: event.target.value })}
          />
        </FormField>
        <FormField label="所需输入" htmlFor={fieldId('inputs')}>
          <Textarea
            id={fieldId('inputs')}
            rows={2}
            className="min-h-14 text-control"
            value={node.inputRefs}
            disabled={!editable}
            onChange={(event) => onChange({ inputRefs: event.target.value })}
            placeholder="资料名称、版本或待具备条件"
          />
        </FormField>
        <FormField label="成果要求" htmlFor={fieldId('output')}>
          <Textarea
            id={fieldId('output')}
            rows={2}
            className="min-h-14 text-control"
            value={node.outputRequirement}
            disabled={!editable}
            onChange={(event) => onChange({ outputRequirement: event.target.value })}
            placeholder="文件类型、范围、深度或交付物"
          />
        </FormField>

        <fieldset className="grid gap-1.5">
          <legend className="text-supporting font-medium text-muted-foreground">前置工作（完成后开始）</legend>
          {!dependencies.length ? (
            <p className="text-supporting text-muted-foreground">先添加其他目录，再设置前置关系。</p>
          ) : (
            <div className="space-y-1">
              {dependencies.map((item) => (
                <label
                  key={item.id}
                  htmlFor={fieldId(`predecessor-${item.id}`)}
                  className="flex cursor-pointer items-start gap-2 rounded-md border border-border/70 bg-muted/25 px-2 py-1.5"
                >
                  <Checkbox
                    id={fieldId(`predecessor-${item.id}`)}
                    className="mt-0.5"
                    disabled={!editable}
                    checked={node.predecessorIds.includes(item.id)}
                    onCheckedChange={(checked) =>
                      onChange({
                        predecessorIds:
                          checked === true
                            ? [...node.predecessorIds, item.id]
                            : node.predecessorIds.filter((id) => id !== item.id),
                      })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-supporting leading-tight text-foreground">
                      {ctx.wbs.get(item.id)} {item.name}
                    </span>
                    <span className="mt-0.5 block truncate text-supporting text-muted-foreground">
                      {disciplines.find((d) => d.id === item.disciplineId)?.name ?? '项目节点'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        {node.predecessorIds.length > 0 ? (
          <FormField label="资料交接日期" htmlFor={fieldId('handoff')}>
            <DatePicker
              id={fieldId('handoff')}
              className="h-9 text-control"
              value={node.handoffDate}
              disabled={!editable}
              onChange={(nextDate) => onChange({ handoffDate: nextDate })}
            />
          </FormField>
        ) : null}

        <FormField label="备注" htmlFor={fieldId('note')}>
          <Textarea
            id={fieldId('note')}
            rows={2}
            className="min-h-14 text-control"
            value={node.note}
            disabled={!editable}
            onChange={(event) => onChange({ note: event.target.value })}
          />
        </FormField>
      </ScrollArea>
    </Panel>
  )
}
