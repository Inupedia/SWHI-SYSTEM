import { assertScopeOpen, canManageProject, canManageStageTeam, mockDatabase, ServiceError } from './production'
import type { TeamAppointment, TeamRole } from '../types/domain'

export type TeamAppointmentInput = Omit<
  Pick<
    TeamAppointment,
    'projectId' | 'stageId' | 'disciplineId' | 'personId' | 'role' | 'responsibility' | 'qualificationRef' | 'qualificationId' | 'commitmentNote'
  >,
  'responsibility'
> & { responsibility?: string }

function nowDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}
let appointmentSequence = 0

export function hasCurrentQualification(
  personId: string,
  role: TeamRole,
  qualificationId?: string,
  date = nowDate(),
) {
  if (role !== '校核' && role !== '审查') return true
  return mockDatabase.qualifications.some((qualification) =>
    qualification.id === qualificationId && qualification.personId === personId &&
    qualification.role === role && qualification.validFrom <= date && qualification.validTo >= date,
  )
}

function canManageTeam(projectId: string, stageId: string, disciplineId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  if (canManageStageTeam(projectId, stageId, disciplineId, actorId)) return
  throw new ServiceError('FORBIDDEN', '仅设总、获委派副设总或本专业负责人可以调整当前专业成员。')
}

export async function addTeamAppointments(inputs: TeamAppointmentInput[], actorId: string) {
  if (!inputs.length) throw new ServiceError('VALIDATION', '请至少添加一名专业成员。')
  const date = nowDate()
  const batchKeys = new Set<string>()
  const appointments = inputs.map((input): TeamAppointment => {
    canManageTeam(input.projectId, input.stageId, input.disciplineId, actorId)
    if (!mockDatabase.disciplines.some((item) => item.id === input.disciplineId))
      throw new ServiceError('VALIDATION', '请选择有效的专业。')
    if (!mockDatabase.people.some((item) => item.id === input.personId))
      throw new ServiceError('VALIDATION', '请选择有效的项目人员。')
    const responsibility = (input.responsibility ?? '').trim()
    const batchKey = `${input.projectId}:${input.stageId}:${input.disciplineId}:${input.personId}:${input.role}`
    if (batchKeys.has(batchKey) || mockDatabase.teamAppointments.some((item) =>
      item.projectId === input.projectId && item.stageId === input.stageId &&
      item.disciplineId === input.disciplineId && item.personId === input.personId &&
      item.role === input.role && item.active,
    )) throw new ServiceError('CONFLICT', '本批次或现有团队中有人员重复担任此专业岗位。')
    batchKeys.add(batchKey)
    if (input.role === '专业负责人') {
      // V1.2 §4.2: enforce a single active discipline lead per discipline; retain prior lead as handover history
      const priorLeads = mockDatabase.teamAppointments.filter((item) =>
        item.projectId === input.projectId && item.stageId === input.stageId &&
        item.disciplineId === input.disciplineId && item.role === '专业负责人' &&
        item.active && item.personId !== input.personId,
      )
      for (const prior of priorLeads) {
        prior.active = false
        prior.effectiveTo = date
      }
      // Automatically include discipline in participating disciplines if project tracks them
      const project = mockDatabase.projects.find((item) => item.id === input.projectId)
      if (project?.participatingDisciplineIds && !project.participatingDisciplineIds.includes(input.disciplineId)) {
        project.participatingDisciplineIds.push(input.disciplineId)
      }
    }
    const qualification = input.qualificationId
      ? mockDatabase.qualifications.find((item) => item.id === input.qualificationId)
      : undefined
    if ((input.role === '校核' || input.role === '审查') && !hasCurrentQualification(input.personId, input.role, input.qualificationId, date))
      throw new ServiceError('VALIDATION', `该人员没有当前有效的${input.role}资格，不能新增任命。`)
    return {
      ...input,
      responsibility,
      id: `team-appointment-${Date.now().toString(36)}-${(++appointmentSequence).toString(36)}`,
      effectiveFrom: date,
      active: true,
      ...(qualification ? { qualificationRef: qualification.reference } : {}),
    }
  })
  mockDatabase.teamAppointments.unshift(...appointments)
  return structuredClone(appointments)
}

export async function addTeamAppointment(input: TeamAppointmentInput, actorId: string) {
  const [appointment] = await addTeamAppointments([input], actorId)
  return appointment
}

export async function endTeamAppointment(appointmentId: string, actorId: string) {
  const appointment = mockDatabase.teamAppointments.find((item) => item.id === appointmentId)
  if (!appointment) throw new ServiceError('NOT_FOUND', '没有找到这条团队任命。')
  if (!appointment.active) throw new ServiceError('CONFLICT', '此任命已经结束。')
  canManageTeam(appointment.projectId, appointment.stageId, appointment.disciplineId, actorId)
  appointment.active = false
  appointment.effectiveTo = nowDate()
  return structuredClone(appointment)
}

export function getParticipatingDisciplineIds(projectId: string): string[] {
  const project = mockDatabase.projects.find((item) => item.id === projectId)
  if (project?.participatingDisciplineIds?.length) return [...project.participatingDisciplineIds]
  return mockDatabase.disciplines.map((item) => item.id)
}

export async function updateParticipatingDisciplines(
  projectId: string,
  stageId: string,
  disciplineIds: string[],
  actorId: string,
) {
  assertScopeOpen(projectId, stageId)
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  if (!project) throw new ServiceError('NOT_FOUND', '项目不存在或没有访问权限。')
  if (!canManageProject(projectId, actorId))
    throw new ServiceError('FORBIDDEN', '仅项目设总或获委派副设总可以配置本项目参与专业。')
  const validIds = new Set(mockDatabase.disciplines.map((item) => item.id))
  const next = [...new Set(disciplineIds.filter((id) => validIds.has(id)))]
  if (!next.length) throw new ServiceError('VALIDATION', '请至少勾选一个参与专业。')
  project.participatingDisciplineIds = next
  project.updatedAt = new Date().toISOString()
  return [...next]
}

export const TEAM_ROLES: TeamRole[] = ['专业负责人', '设计', '校核', '审查', '资料']
