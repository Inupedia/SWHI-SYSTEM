import React from 'react';
import { Button } from '@swhi/system-ui';
import { AlertTriangle, RotateCcw } from '@swhi/system-ui/icons';

interface Props {
  areaLabel: string;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ShellErrorBoundary extends React.Component<Props, State> {
  override state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || '发生未知渲染异常',
    };
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl bg-card/90 p-6 text-center text-card-foreground"
      >
        <AlertTriangle className="h-7 w-7 text-destructive" aria-hidden="true" />
        <div className="text-control font-semibold">{this.props.areaLabel}暂时不可用</div>
        <p className="max-w-xs text-caption text-muted-foreground">{this.state.errorMessage}</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => this.setState({ hasError: false, errorMessage: '' })}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重新加载区域
        </Button>
      </div>
    );
  }
}
