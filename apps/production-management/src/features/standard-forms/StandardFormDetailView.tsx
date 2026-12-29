import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowLeft, Save } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  FeedbackModal,
  PageHeader,
  Panel,
  ScrollArea,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, Loading, PanelBody, SectionHeading } from '@swhi/system-ui/patterns'
import type { StandardFormDefinition } from '@swhi/production-domain/standard-forms'
import { useProduction } from '@/stores/production'
import { useStandardForms } from '@/stores/standard-forms'
import type { StandardFormDraft } from '@/types/domain'
import { FormPrintPreview } from './FormPrintPreview'
import { StandardFormFieldsSection } from './StandardFormFieldsSection'
import { formPath, useStandardFormDefinitions } from './shared'

export function StandardFormDetail() {
  const { projectId = '', stageId = '', formNo = '' } = useParams()
  const [params] = useSearchParams()
  const sourceId = params.get('source') ?? undefined
  const query = params.get('q') ?? ''
  const definitions = useStandardFormDefinitions()
  const definition = definitions.find((item) => item.code === formNo)
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const openDraft = useStandardForms((state) => state.openDraft)
  const saveDraft = useStandardForms((state) => state.saveDraft)
  const recordPrint = useStandardForms((state) => state.recordPrint)

  const [reloadToken, setReloadToken] = useState(0)
  const requestKey = `${formNo}:${projectId}:${stageId}:${sourceId ?? ''}:${reloadToken}`
  const [openedDraft, setOpenedDraft] = useState<{ key: string; value: StandardFormDraft } | null>(null)
  const [loadFailure, setLoadFailure] = useState<{ key: string; error: string } | null>(null)
  const draft = openedDraft?.key === requestKey ? openedDraft.value : null
  const error = loadFailure?.key === requestKey ? loadFailure.error : ''

  const [values, setValues] = useState<Record<string, string>>({})
  const [stashedValues, setStashedValues] = useState<Record<string, string>>({})
  const [notApplicableReasons, setNotApplicableReasons] = useState<Record<string, string>>({})
  const [rows, setRows] = useState<string[][]>([])
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const isReadOnly = formNo === '022'
  const repeatedStart = formNo === '020' ? 5 : formNo === '025' ? 7 : Number.POSITIVE_INFINITY
  const repeatedEnd = formNo === '020' ? 11 : formNo === '025' ? 11 : 0

  const isFixedField = (field: StandardFormDefinition['fields'][number]) => {
    const sequence = field.id.split('-').at(-1)
    return (
      field.writingMethod.includes('固定原文') ||
      field.required.includes('固定原文') ||
      (formNo === '020' && ['01', '03'].includes(sequence ?? '')) ||
      (formNo === '023' &&
        Boolean(draft?.sourceRecordId) &&
        ['01', '03', '04', '05', '07', '08'].includes(sequence ?? '')) ||
      (formNo === '025' &&
        Boolean(draft?.sourceRecordId) &&
        ['01', '02', '03', '04', '12'].includes(sequence ?? ''))
    )
  }

  const editableFields =
    definition?.fields.filter((field) => {
      const number = Number(field.id.split('-').at(-1))
      return !isReadOnly && !(number >= repeatedStart && number <= repeatedEnd)
    }) ?? []
  const repeatedRowsLocked = draft?.repeatedRowsSource !== 'manual'

  useEffect(() => {
    if (!project || !stage || !formNo || !definition) return
    let current = true
    void openDraft(formNo, projectId, stageId, actorId, sourceId)
      .then((value) => {
        if (!current) return
        setOpenedDraft({ key: requestKey, value })
        setLoadFailure(null)
        setValues(value.values)
        setStashedValues({})
        setNotApplicableReasons(value.notApplicableReasons ?? {})
        setRows(value.repeatedRows)
      })
      .catch((cause: unknown) => {
        if (!current) return
        setLoadFailure({
          key: requestKey,
          error: cause instanceof Error ? cause.message : '标准表单草稿加载失败。',
        })
      })
    return () => {
      current = false
    }
  }, [actorId, definition, formNo, openDraft, project, projectId, requestKey, sourceId, stage, stageId])

  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Empty
            title="项目阶段不可用"
            detail="请从有权项目的阶段空间重新打开标准表单。"
            action={
              <Button asChild>
                <Link to="/projects">返回全部项目</Link>
              </Button>
            }
          />
        </Panel>
      </AppPage>
    )
  }
  if (!definitions.length) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Loading />
        </Panel>
      </AppPage>
    )
  }
  if (!definition) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Empty
            title="没有这张标准表单"
            detail={`表单目录中不存在表号 ${formNo}。`}
            action={
              <Button asChild variant="outline" size="sm">
                <Link to={formPath(projectId, stageId, undefined, undefined, query)}>返回表单目录</Link>
              </Button>
            }
          />
        </Panel>
      </AppPage>
    )
  }
  if (error && !draft) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Empty
            title="标准表单草稿加载失败"
            detail={error}
            action={
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => setReloadToken((value) => value + 1)}
              >
                重试
              </Button>
            }
          />
        </Panel>
      </AppPage>
    )
  }
  if (!draft) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Loading />
        </Panel>
      </AppPage>
    )
  }

  const changeField = (id: string, value: string) =>
    setValues((current) => ({ ...current, [id]: value }))
  const changeCell = (rowIndex: number, columnIndex: number, value: string) =>
    setRows((current) =>
      current.map((row, index) =>
        index === rowIndex
          ? row.map((cell, cellIndex) => (cellIndex === columnIndex ? value : cell))
          : row,
      ),
    )
  const setNotApplicable = (id: string, enabled: boolean) => {
    setNotApplicableReasons((current) => {
      const next = { ...current }
      if (enabled) next[id] = ''
      else delete next[id]
      return next
    })
    if (enabled) {
      if (values[id]) {
        setStashedValues((current) => ({ ...current, [id]: values[id] }))
      }
      changeField(id, '')
    } else if (stashedValues[id] !== undefined) {
      changeField(id, stashedValues[id])
      setStashedValues((current) => {
        const next = { ...current }
        delete next[id]
        return next
      })
    }
  }

  const hasMissingNotApplicableReason = Object.entries(notApplicableReasons).some(
    ([id, reason]) => editableFields.some((field) => field.id === id) && !reason.trim(),
  )
  const validateApplicability = () => {
    if (!hasMissingNotApplicableReason) return true
    const message = '请为每个标记为不适用的区域填写原因，再保存或打印。'
    setActionError(message)
    notify.error(message, { description: '请补齐表单中标记为不适用的区域原因后再保存或打印。' })
    return false
  }
  const addRow = () => setRows((current) => [...current, Array(formNo === '020' ? 6 : 4).fill('')])
  const removeRow = (rowIndex: number) =>
    setRows((current) => current.filter((_, index) => index !== rowIndex))

  const save = () => {
    if (!draft || isReadOnly) return
    if (!validateApplicability()) return
    setBusy(true)
    setActionError('')
    try {
      setOpenedDraft({
        key: requestKey,
        value: saveDraft(draft.id, actorId, values, rows, notApplicableReasons),
      })
      notify.success('表单草稿已保存')
    } catch (cause) {
      notify.error(messageOf(cause, '表单保存失败。'))
    } finally {
      setBusy(false)
    }
  }

  const print = () => {
    if (!draft) return
    if (!isReadOnly && !validateApplicability()) return
    setBusy(true)
    setActionError('')
    try {
      if (!isReadOnly) {
        setOpenedDraft({
          key: requestKey,
          value: saveDraft(draft.id, actorId, values, rows, notApplicableReasons),
        })
      }
      const event = recordPrint(draft.id, actorId)
      notify.info(`已生成 ${event.filename} 打印预览记录`, {
        description: '浏览器打印窗口中可选择“保存为 PDF”；不代表已签署或归档。',
      })
      window.setTimeout(() => window.print(), 80)
    } catch (cause) {
      notify.error(messageOf(cause, '打印预览生成失败。'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppPage layout="viewport" className="max-lg:pb-24">
      <PageHeader
        className="print:hidden"
        title={`表${definition.code} · ${definition.title}`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={formPath(projectId, stageId, undefined, sourceId, query)}>
                <ArrowLeft size={14} />
                表单目录
              </Link>
            </Button>
            {!isReadOnly && (
              <Button
                variant="outline"
                className="max-lg:hidden"
                type="button"
                disabled={busy || !draft}
                onClick={save}
              >
                <Save size={14} />
                保存草稿
              </Button>
            )}
            <Button className="max-lg:hidden" type="button" disabled={busy || !draft} onClick={print}>
              <ArrowDownToLine size={14} />
              打印 / 保存 PDF
            </Button>
          </>
        }
      />

      <FeedbackModal
        open={Boolean(actionError)}
        tone="error"
        title="操作无法完成"
        message={actionError}
        testId="standard-form-action-error"
        onDismiss={() => setActionError('')}
      />

      <ScrollArea
        className="min-h-0 flex-1 print:overflow-visible xl:[&>[data-orientation=vertical]]:hidden"
        contentClassName="grid grid-cols-1 gap-4 xl:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] print:block xl:h-full"
        viewportProps={{ className: 'xl:overflow-y-hidden! print:overflow-visible!' }}
      >
        <div className="flex min-h-0 flex-col print:hidden">
          <section aria-label="表单字段编辑" className="flex min-h-0 flex-1 flex-col">
            <Panel as="div" className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="shrink-0 border-b border-border p-4">
                <SectionHeading
                  title={isReadOnly ? '固定原表结构' : '表单字段'}
                  description={
                    isReadOnly ? '本表是只读产品分级及签署规则，不从示例推导适用等级。' : undefined
                  }
                  actions={
                    <ToneBadge tone={isReadOnly ? 'neutral' : 'brand'}>
                      {isReadOnly ? '只读规则' : draft.id ? '表单草稿' : '加载中'}
                    </ToneBadge>
                  }
                />
              </div>
              <PanelBody>
                <StandardFormFieldsSection
                  formNo={formNo}
                  definition={definition}
                  draftId={draft.id}
                  isReadOnly={isReadOnly}
                  editableFields={editableFields}
                  values={values}
                  notApplicableReasons={notApplicableReasons}
                  rows={rows}
                  repeatedRowsLocked={repeatedRowsLocked}
                  isFixedField={isFixedField}
                  onChangeField={changeField}
                  onSetNotApplicable={setNotApplicable}
                  onChangeNotApplicableReason={(id, reason) =>
                    setNotApplicableReasons((current) => ({ ...current, [id]: reason }))
                  }
                  onAddRow={addRow}
                  onRemoveRow={removeRow}
                  onChangeCell={changeCell}
                />
              </PanelBody>
            </Panel>
          </section>
        </div>

        <div className="flex min-h-0 flex-col print:block">
          <section aria-label="标准表单打印预览" className="flex min-h-0 flex-1 flex-col print:block">
            <Panel
              as="div"
              className="relative flex min-h-0 flex-1 flex-col overflow-hidden print:block print:border-0 print:shadow-none"
            >
              <div className="relative shrink-0 border-b border-border p-4 print:hidden">
                <SectionHeading title="打印预览" actions={<ToneBadge tone="info">表{definition.code}</ToneBadge>} />
              </div>
              <PanelBody className="relative bg-surface-secondary/75 p-4 print:overflow-visible print:bg-transparent print:p-0">
                <div className="mb-4 rounded-xl bg-warning-soft px-3.5 py-2.5 text-supporting leading-relaxed text-warning print:hidden">
                  <strong className="block font-semibold">表单草稿 · 未签署 · 未归档</strong>
                  <span className="mt-0.5 block">
                    不适用区域应列明原因；签署与正式归档由质量及档案归口办理。
                  </span>
                </div>
                <ScrollArea
                  axis="horizontal"
                  className="rounded-xl border border-border/90 bg-background shadow-sm dark:border-white/15 dark:bg-white/[0.04] print:overflow-visible print:border-0 print:bg-transparent print:shadow-none"
                  contentClassName="p-4 sm:p-5 print:p-0"
                  viewportProps={{ className: 'print:overflow-visible!' }}
                  data-form-code={definition.code}
                  id="standard-form-paper"
                >
                  <FormPrintPreview
                    definition={definition}
                    projectName={project.name}
                    projectCode={project.code}
                    stageName={stage.name}
                    values={values}
                    rows={rows}
                    notApplicableReasons={notApplicableReasons}
                  />
                </ScrollArea>
              </PanelBody>
            </Panel>
          </section>
        </div>
      </ScrollArea>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-end gap-2 border-t border-border bg-card/95 p-3 shadow-float backdrop-blur-sm lg:hidden print:hidden">
        {!isReadOnly && (
          <Button variant="outline" type="button" disabled={busy || !draft} onClick={save}>
            <Save size={14} />
            保存草稿
          </Button>
        )}
        <Button type="button" disabled={busy || !draft} onClick={print}>
          <ArrowDownToLine size={14} />
          打印 / 保存 PDF
        </Button>
      </div>
    </AppPage>
  )
}
