import { FileUp } from '@swhi/system-ui/icons'
import {
  Avatar,
  AvatarFallback,
  Checkbox,
  PageToolbar,
  Panel,
  SearchInput,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from '@swhi/system-ui'
import { SectionHeading, Status, TableViewport } from '@swhi/system-ui/patterns'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import type { Person, SystemConfigRelease } from '@/types/domain'

export interface AdminPeopleAndScopesTabProps {
  people: Person[]
  scopePeople: Person[]
  scopeSearch: string
  onScopeSearchChange: (value: string) => void
  activeVersion?: SystemConfigRelease
  isAdmin: boolean
  peopleFile: string
  peopleImporting: boolean
  onImportPeople: (file?: File) => Promise<void>
  onSaveScopes: (
    key: 'adminIds' | 'auditorIds' | 'spatialMaintainerIds',
    personId: string,
    checked: boolean,
  ) => void
}

const SCOPE_LABELS: Record<'adminIds' | 'auditorIds' | 'spatialMaintainerIds', string> = {
  adminIds: '技术配置管理员',
  auditorIds: '审计查询',
  spatialMaintainerIds: '空间图层维护',
}

export function AdminPeopleAndScopesTab({
  people,
  scopePeople,
  scopeSearch,
  onScopeSearchChange,
  activeVersion,
  isAdmin,
  peopleFile,
  peopleImporting,
  onImportPeople,
  onSaveScopes,
}: AdminPeopleAndScopesTabProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/80 p-4">
          <SectionHeading title="组织人员目录" />
          <ToneBadge tone="brand">{people.length} 人</ToneBadge>
        </div>
        <TableViewport className="max-h-[420px] rounded-none border-0" aria-label="组织人员目录">
          <Table containerProps={null} className="min-w-[460px] text-control">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">人员</TableHead>
                <TableHead>部门</TableHead>
                <TableHead>人员 ID</TableHead>
                <TableHead className="pr-4 text-right">状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((person) => (
                <TableRow key={person.id}>
                  <TableCell className="pl-4">
                    <span className="flex items-center gap-2">
                      <Avatar className="size-7">
                        <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                          {person.name.slice(0, 1)}
                        </AvatarFallback>
                      </Avatar>
                      <strong className="text-control font-medium text-foreground">{person.name}</strong>
                    </span>
                  </TableCell>
                  <TableCell className="text-control">{person.department}</TableCell>
                  <TableCell className="font-mono text-supporting text-muted-foreground">{person.id}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <Status value="有效" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableViewport>
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-border p-4">
            <FileButton
              accept=".csv,text/csv"
              size="sm"
              disabled={peopleImporting}
              onSelect={(files) => void onImportPeople(files[0])}
            >
              <FileUp size={14} aria-hidden="true" />
              {peopleImporting ? '导入中…' : '导入人员 CSV'}
            </FileButton>
            <small className="text-supporting leading-relaxed text-muted-foreground">
              {peopleFile
                ? `最近导入：${peopleFile}`
                : '表头格式：id,name,department；只新增 ID，不覆盖现有人员。'}
            </small>
          </div>
        ) : null}
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border p-4">
          <SectionHeading title="技术角色范围" />
          <ToneBadge tone="neutral">{activeVersion?.status ?? '只读'}</ToneBadge>
        </div>
        <PageToolbar
          variant="attached"
          search={
            <SearchInput
              id="admin-scope-search"
              aria-label="按姓名或部门筛选技术角色人员"
              placeholder="按姓名或部门筛选人员"
              value={scopeSearch}
              onValueChange={onScopeSearchChange}
            />
          }
        />
        <div className="divide-y divide-border">
          {(['adminIds', 'auditorIds', 'spatialMaintainerIds'] as const).map((key) => {
            const selected = activeVersion?.[key] ?? []
            return (
              <fieldset
                className="space-y-2 p-4"
                key={key}
                disabled={!isAdmin || activeVersion?.status !== '草稿'}
              >
                <legend className="flex w-full flex-wrap items-center justify-between gap-2 text-control font-semibold text-foreground">
                  {SCOPE_LABELS[key]}
                  <small className="tabular text-supporting font-normal text-muted-foreground">
                    {selected.length}/{people.length}
                  </small>
                </legend>
                {scopePeople.length ? (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {scopePeople.map((person) => (
                      <label
                        key={person.id}
                        className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-control"
                      >
                        <Checkbox
                          checked={selected.includes(person.id)}
                          onCheckedChange={(value) => onSaveScopes(key, person.id, value === true)}
                        />
                        <span className="truncate">
                          {person.name} · {person.department}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-supporting text-muted-foreground" role="status">
                    没有找到匹配的人员。
                  </p>
                )}
              </fieldset>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}
