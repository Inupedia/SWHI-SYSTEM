import { create } from 'zustand'
import { standardFormsService } from '../services/standard-forms'
import type { StandardFormDraft, StandardFormExportEvent } from '../types/domain'

interface State {
  drafts: StandardFormDraft[]
  exports: StandardFormExportEvent[]
  openDraft: typeof standardFormsService.openDraft
  saveDraft: typeof standardFormsService.saveDraft
  recordPrint: typeof standardFormsService.recordPrint
}

function sync(set: (partial: Partial<State>) => void) {
  const data = standardFormsService.snapshot()
  set({ drafts: data.drafts, exports: data.exports })
}

export const useStandardForms = create<State>((set) => ({
  ...standardFormsService.snapshot(),
  openDraft: async (...args) => {
    const draft = await standardFormsService.openDraft(...args)
    sync(set)
    return draft
  },
  saveDraft: (...args) => {
    const draft = standardFormsService.saveDraft(...args)
    sync(set)
    return draft
  },
  recordPrint: (...args) => {
    const event = standardFormsService.recordPrint(...args)
    sync(set)
    return event
  },
}))
