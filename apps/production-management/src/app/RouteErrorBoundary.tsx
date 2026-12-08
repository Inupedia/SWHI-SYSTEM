import { Component, useEffect, useRef, type ErrorInfo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, RotateCcw } from '@swhi/system-ui/icons'
import { Button } from '@swhi/system-ui/ui/button'

function RouteErrorFallback({ error }: { error: Error }) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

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
        {import.meta.env.DEV ? (
          <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-left font-mono text-supporting leading-relaxed text-muted-foreground">
            {error.message}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={() => window.location.reload()}>
            <RotateCcw size={14} aria-hidden="true" />
            重新加载
          </Button>
          <Button asChild variant="outline">
            <Link to="/workbench">返回工作台</Link>
          </Button>
        </div>
      </div>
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
