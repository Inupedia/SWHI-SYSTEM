import * as React from 'react'
import { useRef } from 'react'
import { cn } from '../lib/cn'
import { Button } from './button'
import { Input } from './input'

/**
 * 文件选择控件。原生 `input[type=file]` 没有 shadcn/ui 对应件，
 * 这里统一两种既有用法，避免各页重复拼装按钮与隐藏输入框的样式。
 */

const fileInputClass =
  'h-auto min-h-(--control-height) cursor-pointer py-1.5 text-control file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1 file:text-control file:font-medium file:text-foreground hover:file:bg-accent disabled:cursor-not-allowed'

export const FileInput = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, ...props }, ref) => (
    <Input
      ref={ref}
      type="file"
      className={cn(fileInputClass, className)}
      {...props}
    />
  ),
)
FileInput.displayName = 'FileInput'

export function FileButton({
  children,
  onSelect,
  accept,
  multiple = false,
  disabled = false,
  className,
  size = 'default',
  variant = 'outline',
  id,
}: {
  children: React.ReactNode
  onSelect: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
  className?: string
  size?: React.ComponentProps<typeof Button>['size']
  variant?: React.ComponentProps<typeof Button>['variant']
  id?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={disabled}
        className={className}
        id={id}
        onClick={() => inputRef.current?.click()}
      >
        {children}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length) onSelect(files)
        }}
      />
    </>
  )
}
