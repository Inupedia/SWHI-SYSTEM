import type { PmDocumentOverviewVo, PmSourceFolderVo, PmSourceMaterialVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from './enterprise-project-operations'
import { asList, idQuery, projectPageQuery } from './enterprise-page'
import { toIdString } from './enterprise-archiving'

export interface SourceFolderRow extends PmSourceFolderVo {
  depth: number
}

export function flattenSourceFolders(rows: readonly PmSourceFolderVo[] | null | undefined): SourceFolderRow[] {
  const source = asList(rows)
  if (source.some((row) => Array.isArray(row.children) && row.children.length)) {
    const walk = (nodes: PmSourceFolderVo[], depth: number): SourceFolderRow[] =>
      nodes.flatMap((node) => [{ ...node, depth }, ...walk(asList(node.children), depth + 1)])
    return walk(source, 0)
  }
  const byParent = new Map<string, PmSourceFolderVo[]>()
  for (const row of source) {
    const parentId = toIdString(row.parentId)
    const bucket = byParent.get(parentId) ?? []
    bucket.push(row)
    byParent.set(parentId, bucket)
  }
  const walk = (parentId: string, depth: number): SourceFolderRow[] =>
    (byParent.get(parentId) ?? []).flatMap((node) => [
      { ...node, depth },
      ...walk(toIdString(node.id), depth + 1),
    ])
  const roots = walk('', 0)
  return roots.length ? roots : source.map((row) => ({ ...row, depth: 0 }))
}

export async function loadSourceFolderTree(pmProjectId: string) {
  return flattenSourceFolders(await enterpriseApi.pm.sourceFolder.tree({ pmProjectId: requiredId(pmProjectId) }))
}

export async function addSourceFolder(input: {
  pmProjectId: string
  folderName: string
  folderCategory: string
  parentId?: string
}) {
  const folderName = input.folderName.trim()
  if (!folderName) throw new Error('请填写目录名称。')
  return enterpriseApi.pm.sourceFolder.add({
    pmProjectId: requiredId(input.pmProjectId),
    folderName,
    folderCategory: input.folderCategory.trim() || '设计',
    ...(input.parentId ? { parentId: requiredId(input.parentId) } : {}),
  })
}

export async function updateSourceFolder(input: { id: string; pmProjectId: string; folderName: string }) {
  const folderName = input.folderName.trim()
  if (!folderName) throw new Error('请填写目录名称。')
  return enterpriseApi.pm.sourceFolder.update({
    id: requiredId(input.id),
    pmProjectId: requiredId(input.pmProjectId),
    folderName,
  })
}

export async function deleteSourceFolder(id: string, pmProjectId: string) {
  await enterpriseApi.pm.sourceFolder.delete({
    id: requiredId(id),
    pmProjectId: requiredId(pmProjectId),
  })
}

export async function moveSourceFolder(input: {
  id: string
  pmProjectId: string
  parentId?: string
  projectStageId?: string
}) {
  return enterpriseApi.pm.sourceFolder.move({
    id: requiredId(input.id),
    pmProjectId: requiredId(input.pmProjectId),
    ...(input.parentId ? { parentId: requiredId(input.parentId) } : {}),
    ...(input.projectStageId ? { projectStageId: requiredId(input.projectStageId) } : {}),
  })
}

export async function loadSourceMaterials(pmProjectId: string, pageNum = 1) {
  const page = await enterpriseApi.pm.sourceMaterial.page(projectPageQuery(pmProjectId, pageNum))
  return { rows: asList(page.rows) as PmSourceMaterialVo[], total: page.total ?? 0 }
}

export async function loadSourceMaterialDetail(id: string) {
  return enterpriseApi.pm.sourceMaterial.details(idQuery(id))
}

export async function registerSourceMaterial(input: {
  pmProjectId: string
  folderId: string
  materialName: string
  materialType?: string
  sourceOrg?: string
  files: { fileName: string; ossId: string }[]
}) {
  const materialName = input.materialName.trim()
  if (!materialName) throw new Error('请填写材料名称。')
  if (!input.files.length) throw new Error('请至少上传一个文件。')
  return enterpriseApi.pm.sourceMaterial.register({
    pmProjectId: requiredId(input.pmProjectId),
    folderId: requiredId(input.folderId),
    materialName,
    ...(input.materialType?.trim() ? { materialType: input.materialType.trim() } : {}),
    ...(input.sourceOrg?.trim() ? { sourceOrg: input.sourceOrg.trim() } : {}),
    files: input.files.map((file) => ({ fileName: file.fileName, ossId: requiredId(file.ossId) })),
  })
}

export async function deleteSourceMaterial(id: string) {
  await enterpriseApi.pm.sourceMaterial.delete(idQuery(id))
}

export async function versionSourceMaterial(input: { fileId: string; ossId: string; changeNote?: string }) {
  return enterpriseApi.pm.sourceMaterial.version({
    fileId: requiredId(input.fileId),
    ossId: requiredId(input.ossId),
    ...(input.changeNote?.trim() ? { changeNote: input.changeNote.trim() } : {}),
  })
}

export async function loadDocumentOverview(pmProjectId: string, pageNum = 1) {
  const page = await enterpriseApi.pm.documentOverview.page(projectPageQuery(pmProjectId, pageNum))
  return { rows: asList(page.rows) as PmDocumentOverviewVo[], total: page.total ?? 0 }
}
