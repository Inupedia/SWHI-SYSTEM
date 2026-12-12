import { Alert, AlertDescription, AlertTitle, Button } from '@swhi/system-ui';
import { AlertCircle } from '@swhi/system-ui/icons';
import { describeFactoryError } from '../api';

export function ErrorNotice({
  title = '操作未完成',
  error,
  onRetry,
  retryLabel = '重试',
  className,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <Alert variant="destructive" className={className}>
      <AlertCircle className="size-4" aria-hidden="true" />
      <div className="flex flex-1 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription className="factory-text">{describeFactoryError(error)}</AlertDescription>
        </div>
        {onRetry && (
          <Button type="button" variant="outline" size="xs" onClick={onRetry}>
            {retryLabel}
          </Button>
        )}
      </div>
    </Alert>
  );
}
