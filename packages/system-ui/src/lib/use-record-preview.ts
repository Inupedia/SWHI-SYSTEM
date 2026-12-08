import { useCallback, useRef, useState } from 'react'

export function useRecordPreview() {
  const [record, setRecord] = useState({ id: '', open: false })
  const triggerRef = useRef<HTMLButtonElement>(null)

  function openPreview(id: string, trigger: HTMLButtonElement) {
    triggerRef.current = trigger
    setRecord({ id, open: true })
  }

  const closePreview = useCallback(() => {
    setRecord((current) => current.open ? { ...current, open: false } : current)
  }, [])

  return { record, triggerRef, openPreview, closePreview }
}
