import React from 'react';
import { Button, LogDialog } from '@swhi/system-ui';
import { AlertTriangle, FileText, RotateCcw } from '@swhi/system-ui/icons';

interface Props {
  areaLabel: string;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  logOpen: boolean;
}

export class ShellErrorBoundary extends React.Component<Props, State> {
  override state: State = { hasError: false, errorMessage: '', errorStack: '', logOpen: false };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || '发生未知渲染异常',
      errorStack: error?.stack || '',
      logOpen: false,
    };
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    const rawLog = [
      `区域: ${this.props.areaLabel}`,
      `异常: ${this.state.errorMessage}`,
      this.state.errorStack ? `\n堆栈:\n${this.state.errorStack}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    return (
      <div
        role="alert"
        className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl bg-card/90 p-6 text-center text-card-foreground"
      >
        <AlertTriangle className="h-7 w-7 text-destructive" aria-hidden="true" />
        <div className="text-control font-semibold">{this.props.areaLabel}暂时不可用</div>
        <p className="max-w-xs text-caption text-muted-foreground">{this.state.errorMessage}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            size="md"
            variant="outline"
            onClick={() =>
              this.setState({ hasError: false, errorMessage: '', errorStack: '', logOpen: false })
            }
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重新加载区域
          </Button>
          <Button
            size="md"
            variant="ghost"
            onClick={() => this.setState({ logOpen: true })}
          >
            <FileText className="h-3.5 w-3.5" />
            查看错误日志
          </Button>
        </div>
        <LogDialog
          open={this.state.logOpen}
          onOpenChange={(open) => this.setState({ logOpen: open })}
          title={`${this.props.areaLabel}异常日志`}
          description="可复制此诊断日志反馈给系统管理员。"
          rawText={rawLog}
          copyLabel="复制错误日志"
          testId="shell-error-log-dialog"
        />
      </div>
    );
  }
}
