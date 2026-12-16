import { it, expect, describe, vi, afterEach } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import { recordActions, projectQueries, projectActions } from './enterprise-project-operations'

const project = '1890123456789012349'
const id = '1890123456789012351'
const pm = enterpriseApi.pm
afterEach(() => {
  vi.restoreAllMocks()
})

describe('企业项目业务绑定', () => {
  it('区分地图 projectId、日历 pmProjectId 和分页条件', async () => {
    const map = vi.spyOn(pm.map, 'projectDetail').mockResolvedValue({})
    const events = vi.spyOn(pm.workbench, 'calendar').mockResolvedValue([])
    const meetings = vi
      .spyOn(pm.meeting, 'page')
      .mockResolvedValue({ total: 0, rows: [], current: 2, size: 15 })
    const queries = projectQueries(project, 2)
    await queries.项目地图()
    await queries.工作日历()
    await queries.会议()
    expect(map).toHaveBeenCalledWith({ projectId: project })
    expect(events).toHaveBeenCalledWith({ pmProjectId: project })
    expect(meetings).toHaveBeenCalledWith({
      pageNum: 2,
      pageSize: 15,
      conditions: [{ field: 'pmProjectId', operator: 'eq', value: project }],
    })
  })
  it('拒绝跨项目、缺失编号和非任务行', () => {
    expect(recordActions('会议', project, { id, pmProjectId: 'other' })).toEqual([])
    expect(recordActions('来源材料', project, {})).toEqual([])
    expect(recordActions('甘特计划', project, { id, nodeUsage: 'SUMMARY' })).toEqual([])
    expect(recordActions('策划树', project, { id, nodeUsage: 'MILESTONE' })).toEqual([])
    expect(() => projectQueries('', 1)).toThrow()
  })
  it('按当前交接编号与版本签收，不对提资方显示签收', async () => {
    const sign = vi.spyOn(pm.exchange, 'collectSign').mockResolvedValue({})
    const row = { id, pmProjectId: project, currentVersionNo: 3 }
    const action = recordActions('收资记录', project, row).find((a) => a.title.startsWith('签收'))
    await action!.run({ opinion: '同意' }, 1)
    expect(sign).toHaveBeenCalledWith({ handoverId: id, versionNo: 3, action: '签收', opinion: '同意' })
    expect(recordActions('提资记录', project, row).some((a) => a.title.startsWith('签收'))).toBe(false)
  })
  it('同一专业不能提交两名负责人', () => {
    const save = projectActions('项目团队', project)[0]!
    expect(() => save.run({ items: '水工|1\n水工|2' }, 1)).toThrow('唯一负责人')
  })
  it('成果打印保留成果与版本两个不同的长整型标识，整数数组不截断', async () => {
    const print = vi.spyOn(pm.deliverable, 'print').mockResolvedValue({})
    const actions = recordActions('成果版本', project, { id, deliverableId: '123' })
    await actions[0]!.run({}, 1)
    expect(print).toHaveBeenCalledWith({ pmProjectId: project, id: '123', versionId: id })
    expect(() => actions[1]!.run({}, 1)).toThrow('无损')
  })
})
