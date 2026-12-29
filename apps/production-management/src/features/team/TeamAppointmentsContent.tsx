import { UserMinus } from '@swhi/system-ui/icons'
import {
  Avatar,
  AvatarFallback,
  DropdownMenuItem,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@swhi/system-ui'
import { Empty, RowActions, SectionHeading, Status } from '@swhi/system-ui/patterns'
import type { Person, PersonQualification, TeamAppointment } from '@/types/domain'

export function TeamAppointmentsContent({
  disciplineName,
  projectLeadId,
  activeAppointments,
  historyAppointments,
  people,
  qualifications,
  date,
  canManage,
  busy,
  onEndAppointment,
}: {
  disciplineName: string
  projectLeadId: string
  activeAppointments: TeamAppointment[]
  historyAppointments: TeamAppointment[]
  people: Person[]
  qualifications: PersonQualification[]
  date: string
  canManage: boolean
  busy: boolean
  onEndAppointment: (id: string) => void
}) {
  return (
    <>
      {activeAppointments.length ? (
        <Table containerProps={null} className="w-full text-control">
          <TableCaption className="sr-only">{disciplineName}团队候选人</TableCaption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="whitespace-nowrap pl-4">岗位</TableHead>
              <TableHead>人员</TableHead>
              <TableHead className="hidden md:table-cell">职责与依据</TableHead>
              <TableHead className="hidden md:table-cell">任命信息</TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">操作</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {activeAppointments.map((appointment) => {
              const person = people.find((item) => item.id === appointment.personId)
              const qualification = qualifications.find(
                (item) => item.id === appointment.qualificationId,
              )
              const qualificationCurrent =
                qualification && qualification.validFrom <= date && qualification.validTo >= date
              return (
                <TableRow key={appointment.id}>
                  <TableCell className="whitespace-nowrap pl-4 align-top">
                    <strong className="text-control font-semibold text-foreground">
                      {appointment.role}
                    </strong>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="flex items-start gap-2">
                      <Avatar className="size-7">
                        <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                          {person?.name.slice(0, 1) ?? '?'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-control font-medium text-foreground">
                          {person?.name ?? '未知人员'}
                        </p>
                        <p className="truncate text-supporting text-muted-foreground">
                          {person?.department ?? ''}
                        </p>
                        <div className="mt-2 space-y-1 text-supporting leading-relaxed text-muted-foreground md:hidden">
                          <p className="text-balance">{appointment.responsibility}</p>
                          {appointment.qualificationRef ? (
                            <p>资格依据：{appointment.qualificationRef}</p>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Status value="在任" />
                            <span className="tabular">{appointment.effectiveFrom} 起</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden max-w-[360px] whitespace-normal align-top md:table-cell">
                    <span className="block text-control leading-relaxed text-foreground">
                      {appointment.responsibility}
                    </span>
                    {appointment.qualificationRef ? (
                      <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                        资格依据：{appointment.qualificationRef}
                        {qualification
                          ? ` · 有效至 ${qualification.validTo}`
                          : ' · 资格记录待核对'}
                      </small>
                    ) : null}
                    {appointment.commitmentNote ? (
                      <small className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                        承诺说明：{appointment.commitmentNote}
                      </small>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden align-top md:table-cell">
                    <div className="grid justify-items-start gap-1">
                      <Status value="在任" />
                      {qualification ? (
                        <small
                          className={cn(
                            'text-supporting',
                            qualificationCurrent ? 'text-muted-foreground' : 'text-danger',
                          )}
                        >
                          {qualificationCurrent
                            ? `资格有效至 ${qualification.validTo}`
                            : `资格已过期（${qualification.validTo}）`}
                        </small>
                      ) : null}
                      <small className="tabular text-supporting text-muted-foreground">
                        {appointment.effectiveFrom} 起
                      </small>
                    </div>
                  </TableCell>
                  <TableCell className="pr-4 text-right align-top">
                    {canManage && appointment.personId !== projectLeadId ? (
                      <RowActions label={`${person?.name ?? '人员'}任命操作`} className="ml-auto">
                        <DropdownMenuItem
                          disabled={busy}
                          className="text-danger focus:bg-danger-soft focus:text-danger"
                          onSelect={() => onEndAppointment(appointment.id)}
                        >
                          <UserMinus size={14} aria-hidden="true" />
                          结束任命
                        </DropdownMenuItem>
                      </RowActions>
                    ) : null}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      ) : (
        <Empty
          fill
          title="此专业暂未配置候选人"
          detail="设总或有权限的专业负责人可以在右上角一次配置多名岗位候选人。"
        />
      )}

      {historyAppointments.length > 0 ? (
        <div className="border-t border-border p-4">
          <SectionHeading level={3} title="已结束任命" />
          <div className="mt-3 space-y-2">
            {historyAppointments.map((appointment) => (
              <div
                key={appointment.id}
                className="grid gap-1 rounded-xl bg-surface-secondary px-3.5 py-2.5 sm:grid-cols-[minmax(0,120px)_72px_minmax(0,1fr)_auto] sm:items-baseline"
              >
                <span className="text-control font-medium text-foreground">
                  {people.find((person) => person.id === appointment.personId)?.name ?? '未知人员'}
                </span>
                <strong className="text-control font-medium text-muted-foreground">
                  {appointment.role}
                </strong>
                <span className="text-supporting leading-relaxed text-muted-foreground">
                  {appointment.responsibility}
                </span>
                <small className="tabular text-supporting text-muted-foreground">
                  {appointment.effectiveFrom} — {appointment.effectiveTo ?? '已结束'}
                </small>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}
