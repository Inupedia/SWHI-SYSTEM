import { describe, expect, it } from 'vitest';
import { AppWidgetDeclarationSchema } from '@swhi/system-sdk/widgets';
import { PM_PROJECT_PROGRESS_WIDGET, PRODUCTION_MANAGEMENT_WIDGETS } from '../widgets';

describe('Production Management widget SDK declarations (W05 / W07)', () => {
  it('validates multi-instance project progress widget with projectId configField and 3 sizes', () => {
    expect(PRODUCTION_MANAGEMENT_WIDGETS.length).toBeGreaterThanOrEqual(2);
    for (const decl of PRODUCTION_MANAGEMENT_WIDGETS) {
      expect(AppWidgetDeclarationSchema.safeParse(decl).success).toBe(true);
      expect(decl.id.startsWith('production.management.')).toBe(true);
    }

    expect(PM_PROJECT_PROGRESS_WIDGET.allowedSizes).toEqual(['sm', 'md', 'lg']);
    expect(PM_PROJECT_PROGRESS_WIDGET.rendererKind).toBe('progress');
    expect(PM_PROJECT_PROGRESS_WIDGET.allowMultiple).toBe(true);
    expect(PM_PROJECT_PROGRESS_WIDGET.configFields?.some((f) => f.key === 'projectId')).toBe(true);
  });
});
