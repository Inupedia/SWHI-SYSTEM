import { useEffect } from 'react'
import { notify } from '@swhi/system-ui/lib/feedback'
import { isValidatedField, validationMessage } from '@swhi/system-ui/lib/form-validation'

export function FormValidationGuard() {
  useEffect(() => {
    let frame: number | undefined

    const onInvalid = (event: Event) => {
      const field = event.target
      if (!isValidatedField(field)) return
      event.preventDefault()
      if (frame !== undefined) return

      // A form can emit several invalid events during the same submit.
      frame = requestAnimationFrame(() => {
        frame = undefined
        if (!field.isConnected) return
        const picker = field.closest('[data-slot="date-picker"]')
        const target = picker?.querySelector<HTMLButtonElement>('button') ?? field
        target.focus()
        if (!picker && !field.closest('[data-form-feedback]')) {
          notify.error('请完善表单', { description: validationMessage(field) })
        }
      })
    }

    document.addEventListener('invalid', onInvalid, true)
    return () => {
      document.removeEventListener('invalid', onInvalid, true)
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [])

  return null
}
