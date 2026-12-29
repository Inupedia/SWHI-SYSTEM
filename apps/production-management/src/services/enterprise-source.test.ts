import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  addSourceFolder,
  flattenSourceFolders,
  moveSourceFolder,
  loadDocumentOverview,
  loadSourceFolderTree,
  loadSourceMaterials,
  registerSourceMaterial,
  versionSourceMaterial,
} from './enterprise-source'

const projectId = '1890123456789012351'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('来源材料企业接口', () => {
  it('把嵌套目录树展开为带层级的列表', () => {
    expect(
      flattenSourceFolders([
        { id: '1', folderName: '设计资料', children: [{ id: '2', parentId: '1', folderName: '图纸' }] },
      ]),
    ).toEqual([
      { id: '1', folderName: '设计资料', children: [{ id: '2', parentId: '1', folderName: '图纸' }], depth: 0 },
      { id: '2', parentId: '1', folderName: '图纸', depth: 1 },
    ])
  })

  it('按项目编号拉取目录树和材料分页', async () => {
    const tree = vi.spyOn(enterpriseApi.pm.sourceFolder, 'tree').mockResolvedValue([])
    const page = vi.spyOn(enterpriseApi.pm.sourceMaterial, 'page').mockResolvedValue({ rows: [], total: 0, current: 1, size: 50 })
    await expect(loadSourceFolderTree(projectId)).resolves.toEqual([])
    await expect(loadSourceMaterials(projectId)).resolves.toEqual({ rows: [], total: 0 })
    expect(tree).toHaveBeenCalledWith({ pmProjectId: projectId })
    expect(page).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, pageSize: 50 }))
  })

  it('登记材料时保持目录和文件编号为字符串', async () => {
    const register = vi.spyOn(enterpriseApi.pm.sourceMaterial, 'register').mockResolvedValue({} as never)
    await registerSourceMaterial({
      pmProjectId: projectId,
      folderId: '1890123456789012352',
      materialName: '地勘报告',
      files: [{ fileName: '报告.pdf', ossId: '1890123456789012353' }],
    })
    expect(register).toHaveBeenCalledWith({
      pmProjectId: projectId,
      folderId: '1890123456789012352',
      materialName: '地勘报告',
      files: [{ fileName: '报告.pdf', ossId: '1890123456789012353' }],
    })
  })

  it('新增目录和文件换版走对应企业接口', async () => {
    const add = vi.spyOn(enterpriseApi.pm.sourceFolder, 'add').mockResolvedValue({} as never)
    const version = vi.spyOn(enterpriseApi.pm.sourceMaterial, 'version').mockResolvedValue({} as never)
    const overview = vi.spyOn(enterpriseApi.pm.documentOverview, 'page').mockResolvedValue({ rows: [], total: 0, current: 1, size: 50 })
    await addSourceFolder({ pmProjectId: projectId, folderName: '设计资料', folderCategory: '设计' })
    await versionSourceMaterial({ fileId: '1890123456789012354', ossId: '1890123456789012355', changeNote: '替换扫描件' })
    await loadDocumentOverview(projectId)
    expect(add).toHaveBeenCalledWith({ pmProjectId: projectId, folderName: '设计资料', folderCategory: '设计' })
    expect(version).toHaveBeenCalledWith({
      fileId: '1890123456789012354',
      ossId: '1890123456789012355',
      changeNote: '替换扫描件',
    })
    expect(overview).toHaveBeenCalled()
  })

  it('移动目录时保持目录和项目编号为字符串，空父级表示顶级目录', async () => {
    const move = vi.spyOn(enterpriseApi.pm.sourceFolder, 'move').mockResolvedValue({} as never)
    await moveSourceFolder({
      id: '1890123456789012360',
      pmProjectId: projectId,
      projectStageId: '1890123456789012361',
    })
    expect(move).toHaveBeenCalledWith({
      id: '1890123456789012360',
      pmProjectId: projectId,
      projectStageId: '1890123456789012361',
    })
  })
})
