import { Checkbox, Label } from '@swhi/system-ui'
import type {
  ApplicationDraftInput,
  ApplicationMaterialReference,
} from '@/services/applications'
import type { Person } from '@/types/domain'

const fieldLabelClass = 'text-control font-medium text-foreground'

export function ApplicationReferencesSection({
  editable,
  form,
  setForm,
  people,
  materialReferenceKey,
  materialReferenceResult,
  materialReferences,
}: {
  editable: boolean
  form: ApplicationDraftInput
  setForm: React.Dispatch<React.SetStateAction<ApplicationDraftInput>>
  people: Person[]
  materialReferenceKey: string
  materialReferenceResult: {
    key: string
    items: ApplicationMaterialReference[]
    failed: boolean
  } | null
  materialReferences: ApplicationMaterialReference[]
}) {
  return (
    <>
      <fieldset className="grid gap-2 md:col-span-2" disabled={!editable}>
        <legend className={fieldLabelClass}>
          关联来源材料 <span className="font-normal text-muted-foreground">（可选）</span>
        </legend>
        {materialReferenceResult?.key !== materialReferenceKey ? (
          <p className="text-supporting text-muted-foreground">正在读取当前合同下可引用的材料…</p>
        ) : materialReferenceResult.failed ? (
          <p className="text-supporting text-muted-foreground">
            暂时无法读取关联材料，请重试或稍后再保存。
          </p>
        ) : materialReferences.length ? (
          <div className="divide-y divide-border/80 rounded-md bg-surface-secondary/60">
            {materialReferences.map((reference) => (
              <div key={reference.id} className="flex items-start gap-2.5 px-3 py-2.5">
                <Checkbox
                  id={`application-material-${reference.id}`}
                  checked={form.relatedMaterialIds.includes(reference.id)}
                  onCheckedChange={(checked) =>
                    setForm((current) => ({
                      ...current,
                      relatedMaterialIds:
                        checked === true
                          ? [...new Set([...current.relatedMaterialIds, reference.id])]
                          : current.relatedMaterialIds.filter((id) => id !== reference.id),
                    }))
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <Label
                    htmlFor={`application-material-${reference.id}`}
                    className="block cursor-pointer text-control font-medium leading-snug text-foreground"
                  >
                    {reference.materialNo} · {reference.name}
                  </Label>
                  <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                    {reference.currentFiles.length
                      ? reference.currentFiles
                          .map((file) => `${file.name} · V${file.version}`)
                          .join('；')
                      : '暂未登记文件版本'}
                  </small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-supporting text-muted-foreground">
            当前合同暂无可关联材料，或当前账号无查看权限。
          </p>
        )}
      </fieldset>

      <fieldset className="grid gap-2 md:col-span-2" disabled={!editable}>
        <legend className={fieldLabelClass}>
          发放范围{' '}
          <b aria-hidden="true" className="ml-0.5 font-semibold text-danger">
            *
          </b>
        </legend>
        <div className="flex flex-wrap gap-2">
          {people.map((person) => (
            <div
              key={person.id}
              className="flex items-center gap-2 rounded-md bg-surface-secondary/75 px-3 py-1.5"
            >
              <Checkbox
                id={`application-distribution-${person.id}`}
                checked={form.distributionIds.includes(person.id)}
                onCheckedChange={(checked) =>
                  setForm((current) => ({
                    ...current,
                    distributionIds:
                      checked === true
                        ? [...current.distributionIds, person.id]
                        : current.distributionIds.filter((id) => id !== person.id),
                  }))
                }
              />
              <Label
                htmlFor={`application-distribution-${person.id}`}
                className="cursor-pointer text-control font-normal leading-snug text-foreground"
              >
                {person.name} · {person.department}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
    </>
  )
}
