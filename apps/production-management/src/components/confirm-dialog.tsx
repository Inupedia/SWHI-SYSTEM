import { useCallback, useRef, useState, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { ConfirmContext, type ConfirmFn, type ConfirmOptions } from '@/components/confirm-context'

type ConfirmRequest = {
  resolve: (confirmed: boolean) => void
  trigger: HTMLElement | null
}

/**
 * 全站危险操作与不可逆操作的统一确认入口。
 *
 * 用法：
 *   const confirmed = await confirm({ title: '删除草稿？', tone: 'danger' })
 *   if (!confirmed) return
 *
 * 提醒类、无需阻止的说明使用页面内 `Alert`；需要输入内容的复杂确认使用 `Dialog`。
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<ConfirmOptions>()
  const current = useRef<ConfirmRequest | null>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  const confirm = useCallback<ConfirmFn>((nextOptions) => {
    if (current.current) return Promise.resolve(false)
    return new Promise<boolean>((resolve) => {
      const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
      current.current = { resolve, trigger }
      setOptions(nextOptions)
      setOpen(true)
    })
  }, [])

  const settle = useCallback((confirmed: boolean) => {
    const request = current.current
    if (!request) return
    current.current = null
    returnFocus.current = request.trigger
    setOpen(false)
    request.resolve(confirmed)
  }, [])

  const danger = options?.tone === 'danger'

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog
        open={open}
        onOpenChange={(open) => {
          if (!open) settle(false)
        }}
      >
        <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (current.current) {
            event.preventDefault()
            return
          }
          const trigger = returnFocus.current
          returnFocus.current = null
          if (trigger?.isConnected && document.activeElement === document.body) {
            event.preventDefault()
            trigger.focus({ preventScroll: true })
          }
        }}
      >
          <AlertDialogHeader>
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border',
                  danger
                    ? 'border-danger/15 bg-danger-soft text-danger'
                    : 'border-border bg-muted text-muted-foreground',
                )}
                aria-hidden="true"
              >
                <TriangleAlert size={17} />
              </span>
              <div className="grid min-w-0 gap-2">
                <AlertDialogTitle>{options?.title ?? '确认操作'}</AlertDialogTitle>
                <AlertDialogDescription>
                  {options?.description ?? '此操作需要确认后才会执行。'}
                </AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>
          {options?.details ? (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-supporting leading-relaxed text-muted-foreground">
              {options.details}
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => settle(false)}>
              {options?.cancelLabel ?? '取消'}
            </AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                danger &&
                  'bg-destructive text-destructive-foreground shadow-soft hover:bg-destructive/90',
              )}
              onClick={() => settle(true)}
            >
              {options?.confirmLabel ?? '确认'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  )
}
