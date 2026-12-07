import { useId, useState, type ReactNode, type SyntheticEvent } from 'react'
import { isValidatedField, validationMessage } from '@/lib/form-validation'
import { cn } from '@/lib/utils'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'

/**
 * 业务表单字段的统一组合件。
 *
 * - 标签：14 px、medium、前景色；必填标记只做视觉提示，语义由控件的
 *   `required` / `aria-required` 承担。
 * - 说明与错误：12 px，紧贴控件；错误使用 `role="alert"`。
 * - 底层使用 shadcn/ui Field 组件，页面不再各自拼装 Label + 间距 + 错误样式。
 */
export function FormField({
  label,
  htmlFor,
  required = false,
  hint,
  error,
  className,
  contentClassName,
  children,
}: {
  label: ReactNode
  htmlFor?: string
  required?: boolean
  hint?: ReactNode
  error?: ReactNode
  className?: string
  contentClassName?: string
  children: ReactNode
}) {
  const errorId = useId()
  const [nativeError, setNativeError] = useState<string>()

  function showNativeError(event: SyntheticEvent) {
    const field = event.target
    if (!isValidatedField(field) || field.getAttribute('aria-hidden') === 'true' ||
      field.closest('[data-form-feedback]') !== event.currentTarget) return
    field.setAttribute('aria-invalid', 'true')
    const descriptions = new Set((field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean))
    descriptions.add(errorId)
    field.setAttribute('aria-describedby', [...descriptions].join(' '))
    setNativeError(validationMessage(field))
  }

  function clearNativeError(event: SyntheticEvent) {
    const field = event.target
    if (!isValidatedField(field) || !field.validity.valid) return
    const descriptions = (field.getAttribute('aria-describedby') ?? '').split(/\s+/)
    if (!descriptions.includes(errorId)) return
    const remaining = descriptions.filter((id) => id && id !== errorId)
    if (remaining.length) field.setAttribute('aria-describedby', remaining.join(' '))
    else field.removeAttribute('aria-describedby')
    if (!error) field.removeAttribute('aria-invalid')
    setNativeError(undefined)
  }

  return (
    <Field
      data-form-feedback
      onInvalid={showNativeError}
      onInput={clearNativeError}
      onChange={clearNativeError}
      className={cn('min-w-0 gap-1.5', className)}
    >
      <FieldLabel
        htmlFor={htmlFor}
        className="gap-0 text-control font-medium leading-snug text-foreground"
      >
        {label}
        {required ? (
          <span className="ml-1 font-semibold text-danger" aria-hidden="true">
            *
          </span>
        ) : null}
      </FieldLabel>
      <FieldContent className={cn('gap-1.5', contentClassName)}>
        {children}
        {hint ? (
          <FieldDescription className="text-supporting leading-relaxed">
            {hint}
          </FieldDescription>
        ) : null}
        {error || nativeError ? <FieldError id={errorId} role={error ? "alert" : undefined} className="app-view">{error ?? nativeError}</FieldError> : null}
      </FieldContent>
    </Field>
  )
}
