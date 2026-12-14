import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { Dock } from './Dock';
import { isDockHiddenByAutoHide } from './dock-autohide';

describe('Dock autoHide keyboard focus accessibility', () => {
  it('reveals the Dock whenever keyboard focus is within it', () => {
    expect(
      isDockHiddenByAutoHide({
        autoHide: true,
        hovered: false,
        focusWithin: false,
        menuOpen: false,
        dragging: false,
      })
    ).toBe(true);

    expect(
      isDockHiddenByAutoHide({
        autoHide: true,
        hovered: false,
        focusWithin: true,
        menuOpen: false,
        dragging: false,
      })
    ).toBe(false);

    expect(
      isDockHiddenByAutoHide({
        autoHide: false,
        hovered: false,
        focusWithin: false,
        menuOpen: false,
        dragging: false,
      })
    ).toBe(false);
  });

  it('renders autoHide Dock with focus-within pointer recovery', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<Dock />, {
        preferences: {
          dock: {
            position: 'bottom',
            iconSize: 56,
            magnification: true,
            autoHide: true,
            minimizeEffect: 'scale',
            pinnedAppIds: [],
          },
        },
      })
    );

    expect(html).toContain('data-testid="system-dock"');
    expect(html).toContain('data-dock-autohide="true"');
    expect(html).toContain('data-dock-hidden="true"');
    expect(html).toContain('focus-within:pointer-events-auto');
  });
});
