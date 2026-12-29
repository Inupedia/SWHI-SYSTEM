import { useState, type FormEvent } from 'react'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Camera, Check, FileText } from '@swhi/system-ui/icons'
import { Button, DatePicker, Input, Textarea, ToneBadge, messageOf, notify } from '@swhi/system-ui'
import { Empty, FormField, SectionHeading, Select } from '@swhi/system-ui/patterns'
import { saveSurveyRecord } from '@/services/survey-workflows'
import type { SurveyAssignment, WorkflowFile } from '@/types/domain'

const PRESET_SURVEY_ATTACHMENTS: Array<{ filename: string; size: number; changeNote: string }> = [
  { filename: '坝址踏勘点位照片集_样例.zip', size: 2_450_000, changeNote: '预置样例附件' },
  { filename: '外业踏勘记录表_样例.pdf', size: 680_000, changeNote: '预置样例附件' },
]

export function SurveyRecordSection({
  active,
  actorId,
  peopleById,
  onSaved,
}: {
  active: SurveyAssignment
  actorId: string
  peopleById: Map<string, string>
  onSaved: () => void
}) {
  const [recordDate, setRecordDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [recordLocation, setRecordLocation] = useState('')
  const [recordWeather, setRecordWeather] = useState('晴')
  const [recordFindings, setRecordFindings] = useState('')
  const [recordConclusions, setRecordConclusions] = useState('')
  const [recordFiles, setRecordFiles] = useState<WorkflowFile[]>([])

  const handleSaveRecord = (event: FormEvent) => {
    event.preventDefault()
    try {
      saveSurveyRecord(
        active.id,
        {
          surveyDate: recordDate,
          location: recordLocation,
          weather: recordWeather,
          findings: recordFindings,
          conclusions: recordConclusions,
          attachments: recordFiles,
        },
        actorId,
      )
      onSaved()
      notify.success('踏勘记录已保存', { description: '已独立归档于踏勘页，与工程设代日志分开管理。' })
    } catch (error) {
      notify.error(messageOf(error, '保存踏勘记录失败'))
    }
  }

  return (
    <>
      <section className="space-y-2">
        <SectionHeading
          level={3}
          title="通知记录"
          badge={<ToneBadge tone="neutral">{active.notifications.length} 条</ToneBadge>}
        />
        {active.notifications.length ? (
          <ol className="space-y-2">
            {active.notifications.map((log) => (
              <li key={log.id} className="rounded-xl border border-border bg-card p-3 text-supporting">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="font-semibold text-foreground">
                    第 {log.round} 次通知 · {log.triggerLabel}
                  </strong>
                  <span className="tabular text-muted-foreground">{log.sentAt.slice(0, 16).replace('T', ' ')}</span>
                </div>
                <p className="mt-1 text-muted-foreground">
                  接收人：{log.recipientIds.map((id) => peopleById.get(id) ?? id).join('、')} · 发起人：
                  {peopleById.get(log.triggeredBy) ?? log.triggeredBy}
                </p>
                <p className="mt-0.5 text-foreground">{log.note}</p>
              </li>
            ))}
          </ol>
        ) : (
          <Empty
            title="尚无通知记录"
            detail="配置踏勘人员并保存后将自动生成第一次通知记录。"
            className="min-h-[110px]"
          />
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <SectionHeading
          level={3}
          title="3. 踏勘记录与附件（独立于设代日志）"
          icon={FileText}
          badge={
            active.record ? <ToneBadge tone="success">已填报</ToneBadge> : <ToneBadge tone="neutral">待填报</ToneBadge>
          }
        />
        {active.record && (
          <div className="rounded-lg border border-success/25 bg-success-soft/30 p-3 text-supporting">
            <p className="font-medium text-foreground">
              已提交记录：{active.record.surveyDate} · {active.record.location}（{active.record.weather}）
            </p>
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{active.record.findings}</p>
            {active.record.conclusions ? (
              <p className="mt-1 text-foreground">结论建议：{active.record.conclusions}</p>
            ) : null}
            {active.record.attachments.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {active.record.attachments.map((file) => (
                  <ToneBadge key={file.id}>{file.filename}</ToneBadge>
                ))}
              </div>
            )}
          </div>
        )}
        <form className="space-y-3" onSubmit={handleSaveRecord}>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="踏勘日期" htmlFor="survey-rec-date" required>
              <DatePicker id="survey-rec-date" required value={recordDate} onChange={setRecordDate} />
            </FormField>
            <FormField label="踏勘地点／桩号" htmlFor="survey-rec-location" required>
              <Input
                id="survey-rec-location"
                required
                value={recordLocation}
                onChange={(e) => setRecordLocation(e.target.value)}
                placeholder="例如：左坝肩 K0+120"
              />
            </FormField>
            <Select
              label="天气"
              value={recordWeather}
              onChange={setRecordWeather}
              options={['晴', '阴', '雨', '雪', '雾', '风'].map((v) => ({ value: v, label: v }))}
            />
          </div>
          <FormField label="现场踏勘情况" htmlFor="survey-rec-findings" required>
            <Textarea
              id="survey-rec-findings"
              required
              value={recordFindings}
              onChange={(e) => setRecordFindings(e.target.value)}
              placeholder="记录地形地质特征、既有建筑物状况及现场核查要点"
            />
          </FormField>
          <FormField label="踏勘结论与后续建议" htmlFor="survey-rec-conclusions">
            <Textarea
              id="survey-rec-conclusions"
              value={recordConclusions}
              onChange={(e) => setRecordConclusions(e.target.value)}
              placeholder="说明对设计方案或补勘工作的建议"
            />
          </FormField>
          <FormField label="踏勘附件" htmlFor="survey-rec-files">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <FileButton
                  id="survey-rec-files"
                  multiple
                  size="xs"
                  onSelect={(pickedFiles) => {
                    const picked = pickedFiles.map((f, idx) => ({
                      id: `survey-file-${Date.now()}-${idx}`,
                      filename: f.name,
                      versionNo: 'V1',
                      size: f.size,
                      uploadedBy: actorId,
                      uploadedAt: new Date().toISOString(),
                      changeNote: '本地选择附件',
                    }))
                    if (picked.length) setRecordFiles((prev) => [...prev, ...picked])
                  }}
                >
                  <Camera size={13} />
                  选择本地附件
                </FileButton>
                {PRESET_SURVEY_ATTACHMENTS.map((sample) => (
                  <Button
                    key={sample.filename}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      setRecordFiles((prev) =>
                        prev.some((f) => f.filename === sample.filename)
                          ? prev
                          : [
                              ...prev,
                              {
                                id: `sample-${sample.filename}`,
                                filename: sample.filename,
                                versionNo: 'V1',
                                size: sample.size,
                                uploadedBy: actorId,
                                uploadedAt: new Date().toISOString(),
                                changeNote: sample.changeNote,
                              },
                            ],
                      )
                    }
                  >
                    + {sample.filename}
                  </Button>
                ))}
              </div>
              {recordFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {recordFiles.map((file) => (
                    <ToneBadge key={file.id}>
                      {file.filename} · {Math.max(1, Math.round(file.size / 1024))} KB
                    </ToneBadge>
                  ))}
                </div>
              )}
            </div>
          </FormField>
          <Button type="submit" className="gap-1.5">
            <Check size={14} />
            提交踏勘记录
          </Button>
        </form>
      </section>
    </>
  )
}
