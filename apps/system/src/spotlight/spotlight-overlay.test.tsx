import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { SpotlightOverlay } from './SpotlightOverlay';

describe('SpotlightOverlay ARIA combobox & listbox semantics', () => {
  it('renders a valid ARIA combobox input wired to listbox options without nested buttons', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<SpotlightOverlay />, {
        configureCore: (core) => {
          core.setOverlay('spotlight');
        },
      })
    );

    expect(html).toContain('data-testid="spotlight-input"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-autocomplete="list"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="spotlight-results-listbox"');
    expect(html).toContain('aria-activedescendant="spotlight-option-0"');
    expect(html).toContain('id="spotlight-results-listbox"');
    expect(html).toContain('role="listbox"');

    const optionMatches = [...html.matchAll(/<li\b[^>]*role="option"[^>]*>([\s\S]*?)<\/li>/g)];
    expect(optionMatches.length).toBeGreaterThan(0);
    for (const match of optionMatches) {
      expect(match[0]).toContain('data-testid="spotlight-item-');
      expect(match[1]).not.toMatch(/<button\b/i);
    }
  });
});
