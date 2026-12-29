import type { ReactNode } from 'react'
import { AppPage, Button, Failure } from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { usePmDataMode } from './data-mode'

export function EnterpriseSessionGate({ children }: { children: ReactNode }) {
  const { businessAuth } = usePmDataMode()

  if (businessAuth === 'idle') {
    return (
      <p role="status" className="p-6 text-supporting text-muted-foreground">
        正在建立企业会话…
      </p>
    )
  }

  if (businessAuth !== 'authenticated') {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          variant="locked"
          title="企业业务会话不可用"
          detail="请重新打开生产管理或刷新当前窗口。"
          action={
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              重新加载
            </Button>
          }
        />
        <Failure
          testId="hosted-session-error"
          error={{ code: 'FORBIDDEN', message: '企业业务会话不可用，请重新打开生产管理。' }}
          retry={() => window.location.reload()}
        />
      </AppPage>
    )
  }

  return <>{children}</>
}
