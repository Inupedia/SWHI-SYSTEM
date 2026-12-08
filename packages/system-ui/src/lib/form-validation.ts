export type ValidatedField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

export function isValidatedField(target: EventTarget | null): target is ValidatedField {
  return (target instanceof HTMLInputElement && target.type !== 'hidden') ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
}

export function validationMessage(field: ValidatedField) {
  const label = field.labels?.[0]?.textContent ?? field.getAttribute('aria-label') ?? ''
  const name = label.replace(/\*/g, '').trim()
  const subject = name ? `“${name}”` : '此项'
  const { validity } = field

  if (validity.customError) return field.validationMessage
  if (validity.badInput) return `${subject}需要输入有效数值。`
  if (validity.valueMissing) return `请填写${subject}。`
  if (validity.rangeUnderflow) return `${subject}不能小于 ${field.getAttribute('min') ?? ''}。`
  if (validity.rangeOverflow) return `${subject}不能大于 ${field.getAttribute('max') ?? ''}。`
  if (validity.stepMismatch) return `${subject}的数值精度不正确。`
  if (validity.typeMismatch) return `${subject}的格式不正确。`
  if (validity.tooShort) return `${subject}至少需要 ${field.getAttribute('minlength') ?? ''} 个字符。`
  if (validity.tooLong) return `${subject}不能超过 ${field.getAttribute('maxlength') ?? ''} 个字符。`
  return `请检查${subject}的填写。`
}
