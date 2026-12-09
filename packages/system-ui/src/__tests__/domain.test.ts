import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOMAIN_SWATCH } from '../patterns/domain';

describe('domain components', () => {
  it('maps flood and GIS meaning onto protected domain tokens', () => {
    expect(DOMAIN_SWATCH.warning).toBe('bg-domain-warning');
    expect(DOMAIN_SWATCH.emergency).toBe('bg-domain-emergency');
    expect(DOMAIN_SWATCH.water).toBe('bg-domain-water');
    expect(Object.values(DOMAIN_SWATCH).join(' ')).not.toMatch(/primary|accent/);
  });

  it('keeps domain color aliases pointed at theme-engine tokens', () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, '../styles/theme.css'), 'utf8');
    expect(css).toContain('--domain-warning: var(--swhi-color-domain-flood-warning');
    expect(css).toContain('--domain-emergency: var(--swhi-color-domain-flood-emergency');
    expect(css).toContain('--color-domain-warning: var(--domain-warning)');
    expect(css).not.toMatch(/--domain-warning:\s*var\(--primary/);
    expect(css).not.toMatch(/--domain-emergency:\s*var\(--accent/);
  });

  it('lets the dock follow frosted, solid, and reduced transparency', () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, '../styles/desktop-glass.css'), 'utf8');
    expect(css).toContain('.swhi-dock-glass');
    expect(css).toContain('html[data-material="frosted"]:not([data-reduce-transparency="true"]) .swhi-dock-glass');
    expect(css).toContain('html[data-material="solid"] .swhi-dock-glass');
    expect(css).toContain('.swhi-reduce-transparency .swhi-dock-glass');
    expect(css).toContain('backdrop-filter: none !important;');
  });
});
