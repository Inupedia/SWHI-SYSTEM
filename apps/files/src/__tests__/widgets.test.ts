import { describe, expect, it } from 'vitest';
import { AppWidgetDeclarationSchema } from '@swhi/system-sdk/widgets';
import { FILES_RECENT_WIDGET, FILES_WORKSPACE_WIDGETS } from '../widgets';

describe('Files workspace widget SDK declarations (W05 / W07)', () => {
  it('validates all Files widget declarations with 3-size density views and multi-instance support', () => {
    expect(FILES_WORKSPACE_WIDGETS.length).toBeGreaterThanOrEqual(2);
    for (const decl of FILES_WORKSPACE_WIDGETS) {
      expect(AppWidgetDeclarationSchema.safeParse(decl).success).toBe(true);
      expect(decl.id.startsWith('files.workspace.')).toBe(true);
    }

    expect(FILES_RECENT_WIDGET.allowedSizes).toEqual(['sm', 'md', 'lg']);
    expect(FILES_RECENT_WIDGET.defaultSize).toBe('md');
    expect(FILES_RECENT_WIDGET.rendererKind).toBe('file-list');
    expect(FILES_RECENT_WIDGET.views?.sm?.renderer).toBe('metric');
    expect(FILES_RECENT_WIDGET.views?.md?.maxItems).toBe(3);
    expect(FILES_RECENT_WIDGET.views?.lg?.maxItems).toBe(6);
    expect(FILES_RECENT_WIDGET.views?.lg?.showOwner).toBe(true);
    expect(FILES_RECENT_WIDGET.views?.lg?.showModifiedTime).toBe(true);
  });
});
