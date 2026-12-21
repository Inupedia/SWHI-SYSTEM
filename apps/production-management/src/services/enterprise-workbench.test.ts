import { describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  loadEveryWorkbenchDone,
  loadEveryWorkbenchTodo,
  loadWorkbenchItems,
  loadWorkbenchSummary,
  mapWorkbenchItem,
} from './enterprise-workbench'

describe('工作台待办已办概览接口对应', () => {
  it('概览、全量列表、待办分页和已办分页各自调用对应接口', async () => {
    const summary = vi.spyOn(enterpriseApi.pm.workbench, 'summary').mockResolvedValue({ todoCount: 2 })
    const items = vi.spyOn(enterpriseApi.pm.workbench, 'items').mockResolvedValue([])
    const todoPage = vi.spyOn(enterpriseApi.pm.workbench, 'todoPage').mockResolvedValue({
      rows: [{ sourceId: '11', category: 'TODO', title: '待办甲' }],
      total: 1,
      current: 1,
      size: 100,
    })
    const donePage = vi.spyOn(enterpriseApi.pm.workbench, 'donePage').mockResolvedValue({
      rows: [{ sourceId: '22', category: 'DONE', title: '已办甲' }],
      total: 1,
      current: 1,
      size: 100,
    })
    const calendar = vi.spyOn(enterpriseApi.pm.workbench, 'calendar')

    await loadWorkbenchSummary()
    await loadWorkbenchItems('ALL')
    expect(await loadEveryWorkbenchTodo()).toEqual([{ sourceId: '11', category: 'TODO', title: '待办甲' }])
    expect(await loadEveryWorkbenchDone()).toEqual([{ sourceId: '22', category: 'DONE', title: '已办甲' }])

    expect(summary).toHaveBeenCalledWith(expect.objectContaining({ dueSoonDays: 7 }))
    expect(items).toHaveBeenCalledWith(expect.objectContaining({ category: 'ALL' }))
    expect(todoPage).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 100 }))
    expect(donePage).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 100 }))
    expect(calendar).not.toHaveBeenCalled()
  })

  it('事项编号保持字符串，并按来源模块生成办理入口', () => {
    const row = mapWorkbenchItem({
      sourceId: '1890123456789012351',
      pmProjectId: '1890123456789012352',
      sourceModule: 'DESIGN_TASK',
      title: '校审任务',
      category: 'TODO',
      constructionStage: '初步设计',
      dueDate: '2026-12-20',
    }, [{ id: 'stage-1', projectId: '1890123456789012352', name: '初步设计' } as never])
    expect(row?.id).toContain('1890123456789012351')
    expect(row?.projectId).toBe('1890123456789012352')
    expect(row?.route).toBe('/projects/1890123456789012352/stages/stage-1/tasks/1890123456789012351')
  })
})
