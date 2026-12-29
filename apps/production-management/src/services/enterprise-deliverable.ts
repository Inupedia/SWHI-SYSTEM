import type { PmDeliverableVersionVo, PmDeliverableVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from './enterprise-project-operations'
import { asList, projectPageQuery } from './enterprise-page'

export async function loadPendingDeliverables(pmProjectId: string, pageNum = 1) {
  const page = await enterpriseApi.pm.deliverable.pending(projectPageQuery(pmProjectId, pageNum))
  return { rows: asList(page.rows) as PmDeliverableVo[], total: page.total ?? 0 }
}

export async function loadArchivedDeliverables(pmProjectId: string, pageNum = 1) {
  const page = await enterpriseApi.pm.deliverable.archive(projectPageQuery(pmProjectId, pageNum))
  return { rows: asList(page.rows) as PmDeliverableVo[], total: page.total ?? 0 }
}

export async function loadDeliverableVersions(deliverableId: string): Promise<PmDeliverableVersionVo[]> {
  return asList(await enterpriseApi.pm.deliverable.versions({ id: requiredId(deliverableId) }))
}

export async function submitDeliverableVersion(input: {
  pmProjectId: string
  planNodeId: string
  specialtyValue: string
  deliverableName: string
  ossId: string
  id?: string
}) {
  const deliverableName = input.deliverableName.trim()
  if (!deliverableName) throw new Error('请填写成果名称。')
  return enterpriseApi.pm.deliverable.version({
    pmProjectId: requiredId(input.pmProjectId),
    planNodeId: requiredId(input.planNodeId),
    specialtyValue: input.specialtyValue.trim(),
    deliverableName,
    ossId: requiredId(input.ossId),
    ...(input.id ? { id: requiredId(input.id) } : {}),
  })
}

export async function deliverVersions(pmProjectId: string, versionIds: string[], remark?: string) {
  if (!versionIds.length) throw new Error('请选择要交付的成果版本。')
  return enterpriseApi.pm.deliverable.deliver({
    pmProjectId: requiredId(pmProjectId),
    versionIds: versionIds.map((id) => requiredId(id)) as unknown as number[],
    ...(remark?.trim() ? { remark: remark.trim() } : {}),
  })
}

export async function archiveVersions(pmProjectId: string, versionIds: string[], remark?: string) {
  if (!versionIds.length) throw new Error('请选择要归档的成果版本。')
  return enterpriseApi.pm.deliverable.archiveAction({
    pmProjectId: requiredId(pmProjectId),
    versionIds: versionIds.map((id) => requiredId(id)) as unknown as number[],
    ...(remark?.trim() ? { remark: remark.trim() } : {}),
  })
}

export async function printDeliverableVersion(input: { id?: string; versionId: string; pmProjectId: string }) {
  return enterpriseApi.pm.deliverable.print({
    versionId: requiredId(input.versionId),
    pmProjectId: requiredId(input.pmProjectId),
    ...(input.id ? { id: requiredId(input.id) } : {}),
  })
}

export async function loadDeliverableBatchDetails(pmProjectId: string, batchNo?: string) {
  return asList(
    await enterpriseApi.pm.deliverable.batchDetails({
      pmProjectId: requiredId(pmProjectId),
      ...(batchNo?.trim() ? { batchNo: batchNo.trim() } : {}),
    }),
  )
}
