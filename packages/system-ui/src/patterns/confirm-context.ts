import { createContext, useContext, type ReactNode } from 'react'

export type ConfirmOptions = {
  title: string
  description?: ReactNode
  /** 需要在确认前阅读的补充信息，例如影响范围或保留记录说明。 */
  details?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

export const ConfirmContext = createContext<ConfirmFn | null>(null)

export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm 必须在 ConfirmProvider 内使用')
  return confirm
}
