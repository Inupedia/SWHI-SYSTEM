export interface PriorRefinementEntry {
  version: string;
  feedback: string;
}

/**
 * Builds the canonical cumulative product specification for a Factory job.
 *
 * - For initial `create` jobs (no prior refinements and no feedback), returns
 *   the original requirement verbatim so `requirementSha256` stays backward-compatible.
 * - For `refine` jobs, includes the original requirement, all accepted prior
 *   refinements in chronological order (retained behavior), and the current
 *   requested modification so `requirementSha256` and every stage/reviewer prompt
 *   bind to the complete effective specification.
 */
export function buildEffectiveRequirement(
  requirement: string,
  priorRefinements: readonly PriorRefinementEntry[] = [],
  feedback: string | null | undefined = null
): string {
  const trimmedFeedback = feedback?.trim() ?? '';
  const cleanHistory = priorRefinements
    .map((item) => ({ version: item.version.trim(), feedback: item.feedback.trim() }))
    .filter((item) => item.version.length > 0 && item.feedback.length > 0);

  if (cleanHistory.length === 0 && !trimmedFeedback) {
    return requirement;
  }

  const sections: string[] = [
    '# 原始产品需求',
    '',
    requirement.trim(),
  ];

  if (cleanHistory.length > 0) {
    sections.push(
      '',
      '## 已验收的历史迭代（默认必须保留，除非本次修改明确变更）',
      '',
      ...cleanHistory.map((item, idx) => `${idx + 1}. [v${item.version}] ${item.feedback}`)
    );
  }

  if (trimmedFeedback) {
    sections.push(
      '',
      '## 本次修改要求',
      '',
      trimmedFeedback
    );
  }

  return sections.join('\n');
}
