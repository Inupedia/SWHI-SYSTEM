export interface PendingDraftOverwrite {
  requirement: string;
  source: 'recreate' | 'scenario';
  label?: string;
}

/**
 * Returns true when replacing the composer draft would discard non-empty,
 * distinct user input and therefore requires explicit confirmation.
 */
export function shouldConfirmDraftOverwrite(currentDraft: string, nextRequirement: string): boolean {
  const current = currentDraft.trim();
  const next = nextRequirement.trim();
  return Boolean(current) && current !== next;
}

export function describeDraftOverwrite(pending: PendingDraftOverwrite): {
  title: string;
  description: string;
} {
  if (pending.source === 'scenario') {
    const target = pending.label ? `「${pending.label}」` : '所选场景模板';
    return {
      title: '覆盖当前正在编写的需求？',
      description: `输入框中已有未提交的需求草稿，继续将使用${target}替换当前内容。`,
    };
  }
  return {
    title: '覆盖当前正在编写的需求？',
    description: '输入框中已有未提交的需求草稿，继续将使用原任务需求替换当前内容。',
  };
}
