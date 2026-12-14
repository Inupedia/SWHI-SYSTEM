import {
  AppPage,
  EmptyDescription,
  EmptyHeader,
  EmptyState,
  EmptyTitle,
  PageHeader,
  PageToolbar,
  SearchInput,
} from '@swhi/system-ui';
import { useWorkspaceSession } from './hooks/useWorkspaceSession';

/** Placeholder title. The generated app replaces it with the allocated manifest name. */
const APP_TITLE = '待生成应用';

export function App() {
  const { mode, route, error } = useWorkspaceSession({ appTitle: APP_TITLE });

  return (
    <main className="app-root" data-session-mode={mode} data-route={route}>
      <AppPage layout="viewport">
        <PageHeader
          title={APP_TITLE}
          description="SWHI App Factory 空白模板，遵循统一 SDK 页面骨架与语义 token 契约。"
        />
        <PageToolbar
          variant="standalone"
          search={<SearchInput value="" onChange={() => undefined} placeholder="搜索内容…" disabled />}
        />
        <EmptyState className="app-placeholder" aria-labelledby="app-placeholder-title">
          <EmptyHeader>
            <EmptyTitle id="app-placeholder-title">等待生成</EmptyTitle>
            <EmptyDescription>
              这是 SWHI App Factory 空白模板。Design 与 Build 阶段将在此实现已冻结的应用需求。
            </EmptyDescription>
          </EmptyHeader>
        </EmptyState>
        {error ? (
          <p className="app-session-error" role="alert">
            宿主连接失败：{error}
          </p>
        ) : null}
      </AppPage>
    </main>
  );
}
