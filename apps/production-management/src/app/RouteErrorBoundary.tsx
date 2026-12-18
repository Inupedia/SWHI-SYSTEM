import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, FileText, RotateCcw } from '@swhi/system-ui/icons'
import { Button, LogDialog } from '@swhi/system-ui'

function RouteErrorFallback({ error }: { error: Error }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [logOpen, setLogOpen] = useState(false)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  const diagnosticText = [
    `Error: ${error.name || 'Error'}`,
    `Message: ${error.message || '(无详情)'}`,
    error.stack ? `\nStack:\n${error.stack}` : null,
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <div className="grid h-full min-h-[420px] place-items-center p-6" role="alert">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-float">
        <span className="mx-auto grid size-11 place-items-center rounded-xl bg-warning-soft text-warning" aria-hidden="true">
          <AlertTriangle size={20} />
        </span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-4 text-detail-title font-semibold text-foreground focus-visible:outline-none"
        >
          页面遇到问题
        </h1>
        <p className="mt-2 text-control leading-relaxed text-muted-foreground">
          这次页面没有完成渲染。已保存的业务数据不会丢失，可以重新加载，或返回工作台从待办重新进入。
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={() => window.location.reload()}>
            <RotateCcw size={14} aria-hidden="true" />
            重新加载
          </Button>
          <Button type="button" variant="outline" onClick={() => setLogOpen(true)}>
            <FileText size={14} aria-hidden="true" />
            查看错误日志
          </Button>
          <Button asChild variant="outline">
            <Link to="/workbench">返回工作台</Link>
          </Button>
        </div>
      </div>
      <LogDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        title="页面异常日志"
        description="可将此日志复制给系统管理员用于排查。"
        rawText={diagnosticText}
        copyLabel="复制错误日志"
        testId="route-error-log-dialog"
      />
    </div>
  )
}

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error('Route render failed', error, info)
  }

  render() {
    return this.state.error ? <RouteErrorFallback error={this.state.error} /> : this.props.children
  }
}
