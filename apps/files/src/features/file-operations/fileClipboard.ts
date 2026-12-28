import { copyTextToClipboard } from '@swhi/system-ui';

export function writeTextToSystemClipboard(text: string): Promise<boolean> {
  return copyTextToClipboard(text);
}
