import { FeedbackModal } from '@swhi/system-ui';
import { describeFactoryError } from '../api';

export function ErrorNotice({
  title = '操作未完成',
  error,
  onRetry,
  retryLabel = '重试',
  onDismiss,
  testId,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  className?: string;
  testId?: string;
}) {
  return (
    <FeedbackModal
      open={error != null}
      resetKey={error}
      tone="error"
      title={title}
      message={describeFactoryError(error)}
      onRetry={onRetry}
      retryLabel={retryLabel}
      onDismiss={onDismiss}
      testId={testId}
    />
  );
}
