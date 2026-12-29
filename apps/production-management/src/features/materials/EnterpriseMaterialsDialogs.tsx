import type { FormEvent } from 'react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  ScrollArea,
  SelectControl,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { FormField, SectionHeading } from '@swhi/system-ui/patterns'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import {
  loadSourceMaterialDetail,
  moveSourceFolder,
  updateSourceFolder,
  versionSourceMaterial,
  type SourceFolderRow,
} from '@/services/enterprise-source'
import type { Project } from '@/types/domain'
import type { PmSourceMaterialVo } from '@swhi/api-client/legacy/enterprise-pm'

export function EnterpriseMaterialsDialogs({
  projectId,
  project,
  folders,
  selectedFolder,
  folderOpen,
  setFolderOpen,
  folderName,
  setFolderName,
  folderCategory,
  setFolderCategory,
  onSubmitFolder,
  moveOpen,
  setMoveOpen,
  moveParentId,
  setMoveParentId,
  renameOpen,
  setRenameOpen,
  registerOpen,
  setRegisterOpen,
  materialName,
  setMaterialName,
  ossIds,
  setOssIds,
  onSubmitRegister,
  detail,
  setDetail,
  versionFileId,
  setVersionFileId,
  versionOssIds,
  setVersionOssIds,
  changeNote,
  setChangeNote,
  busy,
  setBusy,
  reload,
}: {
  projectId: string
  project?: Project
  folders: SourceFolderRow[]
  selectedFolder?: SourceFolderRow
  folderOpen: boolean
  setFolderOpen: (open: boolean) => void
  folderName: string
  setFolderName: (val: string) => void
  folderCategory: string
  setFolderCategory: (val: string) => void
  onSubmitFolder: (event: FormEvent) => Promise<void>
  moveOpen: boolean
  setMoveOpen: (open: boolean) => void
  moveParentId: string
  setMoveParentId: (val: string) => void
  renameOpen: boolean
  setRenameOpen: (open: boolean) => void
  registerOpen: boolean
  setRegisterOpen: (open: boolean) => void
  materialName: string
  setMaterialName: (val: string) => void
  ossIds: string[]
  setOssIds: (ids: string[]) => void
  onSubmitRegister: (event: FormEvent) => Promise<void>
  detail: PmSourceMaterialVo | null
  setDetail: (val: PmSourceMaterialVo | null) => void
  versionFileId: string
  setVersionFileId: (val: string) => void
  versionOssIds: string[]
  setVersionOssIds: (ids: string[]) => void
  changeNote: string
  setChangeNote: (val: string) => void
  busy: boolean
  setBusy: (val: boolean) => void
  reload: () => Promise<void>
}) {
  return (
    <>
      <Sheet
        open={Boolean(detail)}
        onOpenChange={(open) => {
          if (!open) setDetail(null)
        }}
      >
        <SheetContent side="right" className="w-[min(400px,calc(100vw-1rem))] gap-0 p-0">
          <SheetHeader className="border-b border-border px-5 py-4 pr-14">
            <SheetTitle>{detail?.materialName || '材料详情'}</SheetTitle>
            <SheetDescription>
              {detail?.sourceOrg || selectedFolder?.folderName || '来源材料'}
            </SheetDescription>
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 p-5 pr-6">
            {detail ? (
              <>
                <p className="text-supporting leading-relaxed text-muted-foreground">
                  {detail.remark || detail.sourceOrg || '暂无补充说明'}
                </p>
                <div className="space-y-2">
                  <SectionHeading level={3} title="附件与版本" />
                  {(detail.files ?? []).length ? (
                    (detail.files ?? []).map((file) => (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                      >
                        <span className="truncate text-control">{file.fileName || file.id}</span>
                        {file.id ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setVersionFileId(file.id ?? '')
                              setVersionOssIds([])
                              setChangeNote('')
                            }}
                          >
                            换版
                          </Button>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <p className="text-supporting text-muted-foreground">暂无关联文件记录</p>
                  )}
                </div>
              </>
            ) : null}
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFolderOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="source-folder-form" disabled={busy}>
                保存目录
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>新增材料目录</DialogTitle>
            <DialogDescription className="sr-only">
              在当前项目下新增来源材料目录。
            </DialogDescription>
          </DialogHeader>
          <form
            id="source-folder-form"
            className="space-y-3"
            onSubmit={(event) => void onSubmitFolder(event)}
          >
            <FormField label="目录名称" htmlFor="source-folder-name" required>
              <Input
                id="source-folder-name"
                required
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
              />
            </FormField>
            <FormField label="目录分类">
              <SelectControl
                label="目录分类"
                width="full"
                value={folderCategory}
                onChange={setFolderCategory}
                options={[
                  { value: '设计', label: '设计' },
                  { value: '商务', label: '商务' },
                ]}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMoveOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="source-folder-move-form" disabled={busy}>
                移动目录
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>移动材料目录</DialogTitle>
            <DialogDescription className="sr-only">
              把当前目录移动到同一阶段的另一目录下，或移为顶级目录。
            </DialogDescription>
          </DialogHeader>
          <form
            id="source-folder-move-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!selectedFolder?.id) return
              setBusy(true)
              void moveSourceFolder({
                id: selectedFolder.id,
                pmProjectId: projectId,
                ...(moveParentId ? { parentId: moveParentId } : {}),
                ...(selectedFolder.projectStageId
                  ? { projectStageId: selectedFolder.projectStageId }
                  : {}),
              })
                .then(async () => {
                  setMoveOpen(false)
                  notify.success('已移动目录')
                  await reload()
                })
                .catch((cause) => notify.error(messageOf(cause, '移动目录失败')))
                .finally(() => setBusy(false))
            }}
          >
            <FormField label="移动到">
              <SelectControl
                label="移动到"
                width="full"
                value={moveParentId}
                onChange={setMoveParentId}
                options={[
                  { value: '', label: '顶级目录' },
                  ...folders.flatMap((folder) => {
                    if (!folder.id || folder.id === selectedFolder?.id) return []
                    if (
                      selectedFolder?.projectStageId &&
                      folder.projectStageId &&
                      folder.projectStageId !== selectedFolder.projectStageId
                    ) {
                      return []
                    }
                    let parentId = folder.parentId
                    while (parentId) {
                      if (parentId === selectedFolder?.id) return []
                      parentId = folders.find((item) => item.id === parentId)?.parentId
                    }
                    return [
                      {
                        value: folder.id,
                        label: `${'　'.repeat(folder.depth)}${folder.folderName || '未命名目录'}`,
                      },
                    ]
                  }),
                ]}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenameOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="source-folder-rename-form" disabled={busy}>
                保存名称
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>修改目录名称</DialogTitle>
            <DialogDescription className="sr-only">修改当前来源材料目录名称。</DialogDescription>
          </DialogHeader>
          <form
            id="source-folder-rename-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!selectedFolder?.id) return
              setBusy(true)
              void updateSourceFolder({ id: selectedFolder.id, pmProjectId: projectId, folderName })
                .then(async () => {
                  setRenameOpen(false)
                  notify.success('已修改目录名称')
                  await reload()
                })
                .catch((cause) => notify.error(messageOf(cause, '修改目录失败')))
                .finally(() => setBusy(false))
            }}
          >
            <FormField label="目录名称" htmlFor="source-folder-rename" required>
              <Input
                id="source-folder-rename"
                required
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(versionFileId)}
        onOpenChange={(open) => {
          if (!open) setVersionFileId('')
        }}
      >
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVersionFileId('')}>
                取消
              </Button>
              <Button type="submit" form="source-file-version-form" disabled={busy}>
                提交换版
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>来源文件换版</DialogTitle>
            <DialogDescription className="sr-only">为已有来源文件上传新版本。</DialogDescription>
          </DialogHeader>
          <form
            id="source-file-version-form"
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!versionOssIds[0]) {
                notify.error('请先上传新版本文件')
                return
              }
              setBusy(true)
              void versionSourceMaterial({
                fileId: versionFileId,
                ossId: versionOssIds[0],
                changeNote,
              })
                .then(async () => {
                  setVersionFileId('')
                  notify.success('已提交文件新版本')
                  if (detail?.id) setDetail(await loadSourceMaterialDetail(detail.id))
                  await reload()
                })
                .catch((cause) => notify.error(messageOf(cause, '文件换版失败')))
                .finally(() => setBusy(false))
            }}
          >
            <FormField label="换版说明" htmlFor="source-file-change-note">
              <Input
                id="source-file-change-note"
                value={changeNote}
                onChange={(event) => setChangeNote(event.target.value)}
              />
            </FormField>
            <EnterpriseAttachmentField
              ossIds={versionOssIds}
              onChange={setVersionOssIds}
              projectId={projectId}
              projectName={project?.name}
              projectCode={project?.code}
              category="basic_data"
              purpose="reference"
              businessType="pm.source.material"
              businessId={detail?.id || projectId}
              multiple={false}
              label="新版本文件"
            />
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRegisterOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="source-material-form" disabled={busy}>
                登记材料
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>登记来源材料</DialogTitle>
            <DialogDescription className="sr-only">
              向当前目录登记来源材料并上传文件。
            </DialogDescription>
          </DialogHeader>
          <form
            id="source-material-form"
            className="space-y-3"
            onSubmit={(event) => void onSubmitRegister(event)}
          >
            <FormField label="材料名称" htmlFor="source-material-name" required>
              <Input
                id="source-material-name"
                required
                value={materialName}
                onChange={(event) => setMaterialName(event.target.value)}
              />
            </FormField>
            <EnterpriseAttachmentField
              ossIds={ossIds}
              onChange={setOssIds}
              projectId={projectId}
              projectName={project?.name}
              projectCode={project?.code}
              category="basic_data"
              purpose="reference"
              businessType="pm.source.material"
              businessId={projectId}
              label="材料文件"
            />
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
