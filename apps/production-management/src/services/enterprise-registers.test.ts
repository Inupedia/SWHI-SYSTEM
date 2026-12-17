import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { productionApiClient, clearProductionCsrfToken } from '@/integration/production-api'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  registers,
  type Register,
  registerQuery,
  registerMutation,
  loadRegister,
  previewRegister,
  workflowBody,
  submitWorkflow,
  registerDetail,
  removeRecord,
  verifyScope,
  excelBody,
  importTarget,
} from './enterprise-registers'

const projectId = '1890123456789012349'
const nodeId = '1890123456789012351'
const id = '1890123456789012353'
const engineeringId = '1890123456789012355'
const scope = { projectId, nodeId, engineeringId }
const http: Request[] = []
beforeEach(() => {
  http.length = 0
  productionApiClient.csrf.set('unit-test-token')
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const req = input instanceof Request ? input : new Request(input)
    http.push(req)
    const path = new URL(req.url).pathname
    if (path.endsWith('/importPreview'))
      return Response.json({ code: 200, data: [{ projectName: '工程甲' }] })
    if (path.endsWith('/list')) return Response.json({ code: 200, data: [] })
    if (path.endsWith('/page')) return Response.json({ rows: [], current: 1, size: 15, total: 0 })
    if (path.endsWith('/download') || path.endsWith('/export') || path.endsWith('/importTemplate'))
      return new Response(new Blob(['file'], { type: 'application/octet-stream' }))
    return Response.json({
      code: 200,
      data: { id, pmProjectId: projectId, processInstanceId: 'process-1' },
    })
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  clearProductionCsrfToken()
})
const path = (r: Request) => new URL(r.url).pathname.replace('/api/v1/ext/pm/', '')
describe('企业台账使用生成的 SDK 和实际请求序列化', () => {
  it.each(Object.keys(registers) as Register[])('%s 的查询、文件和预览保存保持同一模块', async (kind) => {
    const api = enterpriseApi.pm[kind]
    await loadRegister(kind, scope, 1, false, '')
    await loadRegister(kind, scope, 1, true, '')
    await api.export(registerQuery(kind, scope, 1))
    await api.importTemplate()
    await api.pdfDownload({ id })
    await api.wordDownload({ id })
    const file = new File(['xlsx-content'], 'items.xlsx')
    const target = importTarget(scope, '', '')
    const preview = await previewRegister(kind, file, target)
    expect(http).toHaveLength(7)
    await preview.save()
    await api.importData({ query: target, body: excelBody(file) })
    expect(http.map(path)).toEqual(
      [
        'v1/page',
        'list',
        'v1/export',
        'v1/importTemplate',
        'v1/pdf/download',
        'v1/word/download',
        'v1/importPreview',
        'v1/importDataSave',
        'v1/importData',
      ].map((p) => kind + '/' + p),
    )
    for (const req of http.filter((r) => r.method === 'POST'))
      expect(req.headers.get('x-csrf-token')).toBe('unit-test-token')
    expect(new URL(http[4]!.url).searchParams.get('id')).toBe(id)
    expect(http[6]!.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/)
    expect((await http[6]!.formData()).has('file')).toBe(true)
    expect(await http[7]!.json()).toEqual({
      projectId,
      dataList: [{ projectName: '工程甲' }],
    })
    expect(new URL(http[8]!.url).searchParams.get('projectId')).toBe(projectId)
  })
  it('按校审子任务和踏勘节点分别过滤，缺少节点不发请求', () => {
    expect(registerQuery('taskReview', scope, 1).conditions[0]).toEqual({
      field: 'taskNodeId',
      operator: 'eq',
      value: nodeId,
    })
    expect(registerQuery('surveyRecord', scope, 1).conditions[0]).toEqual({
      field: 'planNodeId',
      operator: 'eq',
      value: nodeId,
    })
    expect(() => registerQuery('surveyAssignee', { projectId }, 1)).toThrow()
    expect(() => verifyScope('projectSpecialty', scope, { pmProjectId: 'other' })).toThrow()
    expect(() => workflowBody('project', scope, { id: engineeringId })).toThrow()
    expect(() => removeRecord('project', scope, { id: projectId })).toThrow()
    expect(() => removeRecord('engineering', scope, { id: engineeringId })).toThrow()
    expect(http).toHaveLength(0)
  })
  it('提资、收资各自保存，禁止表单覆盖所属项目和记录编号', async () => {
    const fields = {
      id: 'wrong',
      pmProjectId: 'other',
      taskName: '任务',
      planNodeId: nodeId,
      content: '内容',
      specialtyValue: '专业',
    }
    await registerMutation('collectTask', scope, fields)
    await registerMutation('provideTask', scope, fields, {
      id,
      pmProjectId: projectId,
    })
    expect(http.map(path)).toEqual(['collectTask/v1/add', 'provideTask/v1/update'])
    expect(await http[0]!.json()).not.toHaveProperty('id')
    expect(await http[1]!.json()).toMatchObject({ id, pmProjectId: projectId })
  })
  it('详情返回其他记录时拒绝操作', async () => {
    await expect(registerDetail('sourceMaterial', scope, 'other')).rejects.toThrow('不一致')
  })
  it('流程保留业务 ID，排除非请求字段', () => {
    expect(
      workflowBody('project', scope, {
        id: projectId,
        projectName: '项目',
        extra: '过滤',
      }),
    ).toEqual({
      id: projectId,
      projectName: '项目',
    })
  })
  it.each((Object.keys(registers) as Register[]).filter((kind) => !kind.startsWith('survey')))(
    '%s 的流程沿用当前业务记录、项目和后端返回的流程实例',
    async (kind) => {
      const recordId = kind === 'project' ? projectId : kind === 'engineering' ? engineeringId : id
      const row = {
        id: recordId,
        planNodeId: nodeId,
        taskNodeId: nodeId,
        pmProjectId: projectId,
      }
      const start = await submitWorkflow(kind, scope, row, {
        action: '发起',
        template: 'template-1',
      })
      if (!start?.processInstanceId) throw new Error('Expected processInstanceId from workflow start')
      for (const action of ['同意', '拒绝'] as const)
        await submitWorkflow(kind, scope, row, {
          action,
          instance: start.processInstanceId,
          comments: action,
        })
      expect(http.map(path)).toEqual(['start', 'agree', 'refuse'].map((op) => kind + '/v1/workflow/' + op))
      const bo = { id: recordId }
      expect(await http[0]!.json()).toMatchObject({
        bo,
        projectId,
        templateId: 'template-1',
      })
      expect(await http[1]!.json()).toMatchObject({
        bo,
        comments: '同意',
        processInstanceId: 'process-1',
      })
      expect(await http[2]!.json()).toMatchObject({
        bo,
        comments: '拒绝',
        processInstanceId: 'process-1',
      })
    },
  )
  it('无记录定位字段或流程实例不一致时不发送审批请求', () => {
    const reply = {
      action: '同意' as const,
      instance: 'other',
      comments: '同意',
    }
    const row = {
      id,
      planNodeId: nodeId,
      pmProjectId: projectId,
      processInstanceId: 'process-1',
    }
    expect(() => submitWorkflow('planNode', scope, row, reply)).toThrow('流程实例')
    expect(() => submitWorkflow('surveyAssignee', scope, row, reply)).toThrow('定位')
    expect(() => submitWorkflow('surveyRecord', scope, row, reply)).toThrow('定位')
    expect(http).toHaveLength(0)
  })
})
