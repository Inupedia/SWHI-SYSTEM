import type { TeamRole } from '@/types/domain'

export interface CandidateDraft {
  key: string
  role: TeamRole
  personId: string
  qualificationId: string
  responsibility: string
  commitmentNote: string
}

let candidateSequence = 0

export function emptyCandidate(): CandidateDraft {
  return {
    key: `candidate-${++candidateSequence}`,
    role: '设计',
    personId: '',
    qualificationId: '',
    responsibility: '',
    commitmentNote: '',
  }
}

export function currentDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}
