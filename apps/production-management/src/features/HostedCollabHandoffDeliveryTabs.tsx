import { useState } from 'react'
import {
  Button,
  Input,
  Panel,
  TabsContent,
  Textarea,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import { FormField, PanelBody } from '@swhi/system-ui/patterns'
import {
  Check,
  FolderOpen,
  MessageSquare,
  PackageCheck,
  Send,
  Upload,
  X,
} from '@swhi/system-ui/icons'
import {
  createStageDelivery,
  createStageHandoff,
  decideStageHandoff,
  type CollabWorkflowAttachment,
  type StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'

function statusTone(status: string): 'neutral' | 'brand' | 'success' | 'warning' | 'danger' {
  if (status === 'accepted' || status === 'archived') return 'success'
  if (status === 'rejected') return 'danger'
  return 'warning'
}

export interface HostedCollabHandoffDeliveryTabsProps {
  snapshot: StageWorkflowSnapshot
  busy: boolean
  setBusy: (b: boolean) => void
  handoffFiles: CollabWorkflowAttachment[]
  setHandoffFiles: (files: CollabWorkflowAttachment[]) => void
  onPickOrUploadHandoff: (mode: 'pick' | 'upload', file?: File) => Promise<void>
  onOpenGroupMessage: (msgId?: string | null) => Promise<void>
  onReload: () => Promise<void>
}

export function HostedCollabHandoffDeliveryTabs({
  snapshot,
  busy,
  setBusy,
  handoffFiles,
  setHandoffFiles,
  onPickOrUploadHandoff,
  onOpenGroupMessage,
  onReload,
}: HostedCollabHandoffDeliveryTabsProps) {
  const [handoffTitle, setHandoffTitle] = useState('')
  const [fromDisc, setFromDisc] = useState('水工')
  const [toDisc, setToDisc] = useState('地质')
  const [receiverName, setReceiverName] = useState('地质专业负责人')
  const [handoffDesc, setHandoffDesc] = useState('')
  const [handoffNote, setHandoffNote] = useState('')

  const [deliveryTitle, setDeliveryTitle] = useState('')
  const [deliverySummary, setDeliverySummary] = useState('')

  const completedTasks = snapshot.tasks.filter((t) => t.state === '已完成')

  const handleCreateHandoff = async () => {
    if (!handoffTitle.trim() || handoffFiles.length === 0) {
      notify.warning('请填写提资标题并添加至少 1 份提资文件')
      return
    }
    setBusy(true)
    try {
      await createStageHandoff(snapshot.project.id, snapshot.stage.id, {
        title: handoffTitle.trim(),
        fromDiscipline: fromDisc.trim() || '水工',
        toDiscipline: toDisc.trim() || '地质',
        receiverName: receiverName.trim() || '接收专业负责人',
        description: handoffDesc.trim(),
        attachments: handoffFiles,
      })
      setHandoffTitle('')
      setHandoffDesc('')
      setHandoffFiles([])
      notify.success('跨专业提资单已发出并推送动态卡片至项目协同群')
      await onReload()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '发起提资失败')
    } finally {
      setBusy(false)
    }
  }

  const handleDecideHandoff = async (handoffId: string, decision: 'accepted' | 'rejected') => {
    setBusy(true)
    try {
      await decideStageHandoff(handoffId, { decision, note: handoffNote.trim() })
      setHandoffNote('')
      notify.success(decision === 'accepted' ? '已确认接收提资，项目群卡片已同步更新' : '已退回提资单')
      await onReload()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '提资签收失败')
    } finally {
      setBusy(false)
    }
  }

  const handleCreateDelivery = async () => {
    if (!deliveryTitle.trim()) {
      notify.warning('请填写归档批次名称')
      return
    }
    setBusy(true)
    try {
      const res = await createStageDelivery(snapshot.project.id, snapshot.stage.id, {
        title: deliveryTitle.trim(),
        summary: deliverySummary.trim(),
        taskIds: completedTasks.map((t) => t.id),
        attachments: [],
        archiveNow: true,
      })
      setDeliveryTitle('')
      setDeliverySummary('')
      notify.success(`交付归档完成（共 ${res.fileCount} 份正式成果），已通知项目协同群`)
      await onReload()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '归档提交失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <TabsContent value="handoffs" className="mt-4 space-y-4">
        <Panel>
          <PanelBody className="space-y-3">
            <h3 className="text-section-title font-semibold">发起跨专业提资</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <FormField label="提资主题">
                  <Input
                    value={handoffTitle}
                    onChange={(e) => setHandoffTitle(e.target.value)}
                    placeholder="如：向地质专业提供坝基开挖轮廓条件图 V1"
                  />
                </FormField>
              </div>
              <FormField label="提资专业">
                <Input value={fromDisc} onChange={(e) => setFromDisc(e.target.value)} />
              </FormField>
              <FormField label="接收专业">
                <Input value={toDisc} onChange={(e) => setToDisc(e.target.value)} />
              </FormField>
              <FormField label="接收负责人">
                <Input value={receiverName} onChange={(e) => setReceiverName(e.target.value)} />
              </FormField>
              <div className="sm:col-span-3">
                <FormField label="提资说明">
                  <Input
                    value={handoffDesc}
                    onChange={(e) => setHandoffDesc(e.target.value)}
                    placeholder="关键边界条件、高程或接口要求"
                  />
                </FormField>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="md" variant="outline" disabled={busy} onClick={() => void onPickOrUploadHandoff('pick')}>
                <FolderOpen size={13} /> 从文件中心选取提资图
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-caption font-medium hover:bg-accent">
                <Upload size={13} /> 上传提资文件
                <input
                  type="file"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void onPickOrUploadHandoff('upload', f)
                    e.target.value = ''
                  }}
                />
              </label>
              {handoffFiles.length > 0 ? (
                <span className="text-caption text-primary">已选 {handoffFiles.length} 份文件</span>
              ) : null}
            </div>
            <Button
              size="md"
              disabled={busy || !handoffTitle.trim() || handoffFiles.length === 0}
              onClick={() => void handleCreateHandoff()}
            >
              <Send size={14} /> 发出提资单并推送项目群动态卡片
            </Button>
          </PanelBody>
        </Panel>

        {snapshot.handoffs.map((h) => (
          <Panel key={h.id}>
            <PanelBody className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-control font-semibold">{h.title}</h4>
                    <ToneBadge tone={statusTone(h.status)}>
                      {h.status === 'accepted' ? '已接收' : h.status === 'rejected' ? '已退回' : '待接收'}
                    </ToneBadge>
                  </div>
                  <p className="text-caption text-muted-foreground">
                    {h.fromDiscipline} → {h.toDiscipline} · 提资人：{h.senderName} · 接收人：{h.receiverName}
                  </p>
                </div>
                <Button size="md" variant="outline" onClick={() => void onOpenGroupMessage(h.messageId)}>
                  <MessageSquare size={13} /> 在项目群定位讨论
                </Button>
              </div>
              {h.description ? <p className="text-supporting text-muted-foreground">{h.description}</p> : null}
              {h.decisionNote ? (
                <p className="text-caption text-foreground">
                  签收意见（{h.decidedByName}）：{h.decisionNote}
                </p>
              ) : null}
              {h.status === 'sent' ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    className="max-w-xs"
                    value={handoffNote}
                    onChange={(e) => setHandoffNote(e.target.value)}
                    placeholder="填写接收或退回说明"
                  />
                  <Button size="md" disabled={busy} onClick={() => void handleDecideHandoff(h.id, 'accepted')}>
                    <Check size={13} /> 确认接收
                  </Button>
                  <Button size="md" variant="outline" disabled={busy} onClick={() => void handleDecideHandoff(h.id, 'rejected')}>
                    <X size={13} /> 退回修改
                  </Button>
                </div>
              ) : null}
            </PanelBody>
          </Panel>
        ))}
      </TabsContent>

      <TabsContent value="deliveries" className="mt-4 space-y-4">
        <Panel>
          <PanelBody className="space-y-3">
            <h3 className="text-section-title font-semibold">正式成果交付与归档</h3>
            <p className="text-supporting text-muted-foreground">
              当前已有 <strong>{completedTasks.length}</strong> 项任务通过审查，归档将自动汇聚其锁定成果版本写入文件中心归档引用，并同步推送归档卡片至项目群。
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="交付归档批次名称">
                <Input
                  value={deliveryTitle}
                  onChange={(e) => setDeliveryTitle(e.target.value)}
                  placeholder={`如：${snapshot.stage.name}正式成果归档批次 V1`}
                />
              </FormField>
              <FormField label="归档说明">
                <Textarea
                  rows={1}
                  value={deliverySummary}
                  onChange={(e) => setDeliverySummary(e.target.value)}
                  placeholder="说明交付清单、签署或归档情况"
                />
              </FormField>
            </div>
            <Button size="md" disabled={busy || !deliveryTitle.trim()} onClick={() => void handleCreateDelivery()}>
              <PackageCheck size={14} /> 确认归档并通知项目群
            </Button>
          </PanelBody>
        </Panel>

        {snapshot.deliveries.map((d) => (
          <Panel key={d.id}>
            <PanelBody className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-control font-semibold">{d.title}</h4>
                  <ToneBadge tone={statusTone(d.status)}>
                    {d.status === 'archived' ? '已归档' : '草稿'}
                  </ToneBadge>
                </div>
                <p className="text-caption text-muted-foreground">
                  经办：{d.createdByName} · 关联任务 {d.taskIds.length} 项 · 成果文件 {d.attachments.length} 份
                </p>
              </div>
              <Button size="md" variant="outline" onClick={() => void onOpenGroupMessage(d.messageId)}>
                <MessageSquare size={13} /> 查看群归档卡片
              </Button>
            </PanelBody>
          </Panel>
        ))}
      </TabsContent>
    </>
  )
}
