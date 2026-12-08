import { Toaster as Sonner } from "sonner"

type ToasterProps = React.ComponentProps<typeof Sonner>

/**
 * 全站唯一的 Toast 容器。语义色由 `notify` 的调用类型决定，
 * 不在此处按页面覆写样式，避免同类反馈出现不同外观。
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group pointer-fine:pointer-events-none [&_button]:pointer-events-auto"
      closeButton
      containerAriaLabel="通知"
      style={{
        // 关闭按钮放在右上角，避免与顶栏和通知堆叠的左上角重叠。
        '--toast-close-button-start': 'auto',
        '--toast-close-button-end': '0',
        '--toast-close-button-transform': 'translate(35%, -35%)',
      } as React.CSSProperties}
      toastOptions={{
        closeButtonAriaLabel: "关闭提示",
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-popover group-[.toaster]:text-popover-foreground group-[.toaster]:border-border group-[.toaster]:shadow-float group-[.toaster]:rounded-xl group-[.toaster]:text-control",
          title: "group-[.toast]:font-medium",
          description: "group-[.toast]:text-supporting group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground group-[.toast]:rounded-md group-[.toast]:text-supporting",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground group-[.toast]:rounded-md group-[.toast]:text-supporting",
          closeButton:
            "group-[.toast]:bg-card group-[.toast]:text-muted-foreground group-[.toast]:border-border",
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
