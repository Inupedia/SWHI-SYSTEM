import { useState } from 'react'

export function useWorkspaceFilterDraft<Filters extends Record<string, string>>(applied: Filters) {
  const appliedKey = JSON.stringify(applied)
  const [edit, setEdit] = useState({ appliedKey, value: applied })
  const draft = edit.appliedKey === appliedKey ? edit.value : applied
  if (edit.appliedKey !== appliedKey) setEdit({ appliedKey, value: applied })

  function updateDraft(patch: Partial<Filters>) {
    setEdit((current) => ({ appliedKey, value: { ...current.value, ...patch } }))
  }

  return [draft, updateDraft] as const
}
