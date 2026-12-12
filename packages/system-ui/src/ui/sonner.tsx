import { Toaster as Sonner } from "sonner"

type ToasterProps = React.ComponentProps<typeof Sonner>

/**
 * 全站唯一的 Toast 容器。语义色由 `notify` 的调用类型决定，
 * 不在此处按页面覆写样式，避免同类反馈出现不同外观。
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="system"
      className="toaster group pointer-events-none [&_[data-sonner-toast]]:pointer-events-auto [&_button]:pointer-events-auto"
      closeButton
      containerAriaLabel="通知"
      style={{
        // 关闭按钮放在右上角，避免与顶栏和通知堆叠的左上角重叠。
        '--toast-close-button-start': 'auto',
        '--toast-close-button-end': '0',
        '--toast-close-button-transform': 'translate(35%, -35%)',
        '--normal-bg': 'var(--popover)',
        '--normal-border': 'var(--border)',
        '--normal-text': 'var(--popover-foreground)',
      } as React.CSSProperties}
      toastOptions={{
        closeButtonAriaLabel: "关闭提示",
        classNames: {
          toast:
            "group toast !bg-popover !text-popover-foreground !border-border !shadow-float !rounded-xl !text-control",
          title: "!font-medium",
          description: "!text-supporting !text-muted-foreground",
          actionButton:
            "!bg-primary !text-primary-foreground !rounded-md !text-supporting",
          cancelButton:
            "!bg-muted !text-muted-foreground !rounded-md !text-supporting",
          closeButton:
            "!bg-card !text-muted-foreground !border-border hover:!bg-secondary hover:!text-foreground",
          success:
            "!border-success/20 !bg-success-soft !text-success",
          error:
            "!border-danger/20 !bg-danger-soft !text-danger",
          warning:
            "!border-warning/20 !bg-warning-soft !text-warning",
          info:
            "!border-info/20 !bg-info-soft !text-info",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
