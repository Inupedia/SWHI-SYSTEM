// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LiquidGlassPaneLayer,
  LiquidGlassSurfaceBridge,
  useLiquidGlassTheme,
} from '../lib/liquid-glass-surface';
import { notify } from '../lib/feedback';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { RadioGroup } from '../ui/radio-group';
import { Slider } from '../ui/slider';
import { Switch } from '../ui/switch';
import { Toaster } from '../ui/toaster';

function ThemeProbe() {
  const glass = useLiquidGlassTheme();
  return (
    <div
      data-testid="glass-probe"
      data-theme-value={glass.theme}
      data-material-value={glass.material}
      data-surface-value={glass.surface}
      data-solid-value={String(glass.isSolid)}
      data-accent-value={glass.accentColor}
      data-glass-host=""
    >
      <LiquidGlassPaneLayer />
    </div>
  );
}

describe('Liquid Glass runtime bridge & controls', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = document.documentElement;
    root.className = '';
    root.removeAttribute('style');
    delete root.dataset.theme;
    delete root.dataset.material;
    delete root.dataset.reduceTransparency;
    delete root.dataset.highContrast;
    delete root.dataset.swhiGlassSolid;
  });

  afterEach(() => {
    host.remove();
  });

  it('maps SWHI material, dark mode, accent, and accessibility flags through LiquidGlassSurfaceBridge', async () => {
    const root = document.documentElement;
    root.dataset.material = 'liquid-glass';
    root.style.setProperty('--swhi-color-action-primary', '#1277ee');

    const reactRoot = createRoot(host);
    await act(async () => {
      reactRoot.render(
        <LiquidGlassSurfaceBridge>
          <ThemeProbe />
        </LiquidGlassSurfaceBridge>
      );
    });

    const probe = host.querySelector('[data-testid="glass-probe"]') as HTMLElement;
    expect(probe.dataset.themeValue).toBe('light');
    expect(probe.dataset.materialValue).toBe('liquid-glass');
    expect(probe.dataset.surfaceValue).toBe('hybrid');
    expect(probe.dataset.solidValue).toBe('false');
    expect(probe.dataset.accentValue).toBe('#1277ee');
    expect(root.dataset.swhiGlassSolid).toBe('false');
    expect(probe.children.length).toBeGreaterThan(0);

    // Switch to frosted + dark
    await act(async () => {
      root.classList.add('dark');
      root.dataset.material = 'frosted';
      await Promise.resolve();
    });
    expect(probe.dataset.themeValue).toBe('dark');
    expect(probe.dataset.surfaceValue).toBe('frosted');
    expect(probe.dataset.solidValue).toBe('false');

    // Switch to reduceTransparency -> forces solid and unmounts LiquidGlassPaneLayer
    await act(async () => {
      root.dataset.reduceTransparency = 'true';
      await Promise.resolve();
    });
    expect(probe.dataset.solidValue).toBe('true');
    expect(root.dataset.swhiGlassSolid).toBe('true');
    expect(probe.children.length).toBe(0);

    // Restore reduceTransparency, test highContrast -> also solid
    await act(async () => {
      delete root.dataset.reduceTransparency;
      root.dataset.highContrast = 'true';
      await Promise.resolve();
    });
    expect(probe.dataset.solidValue).toBe('true');
    expect(root.dataset.swhiGlassSolid).toBe('true');

    await act(async () => {
      reactRoot.unmount();
    });
  });

  it('renders Liquid Glass Button, Switch, Slider, Checkbox, RadioGroup, and Toaster cleanly', async () => {
    const reactRoot = createRoot(host);
    try {
      await act(async () => {
        reactRoot.render(
          <LiquidGlassSurfaceBridge>
            <Button variant="default" size="md">
              主按钮
            </Button>
            <Button variant="ghost" size="lg">
              轻量按钮
            </Button>
            <Switch id="test-switch" aria-label="测试开关" checked />
            <Slider value={[42]} min={0} max={100} aria-label="测试滑块" />
            <Checkbox checked="indeterminate" aria-label="半选框" />
            <RadioGroup
              label="单选组"
              value="a"
              onValueChange={() => {}}
              options={[
                { value: 'a', title: '选项A' },
                { value: 'b', title: '选项B' },
              ]}
            />
            <Toaster position="top-center" />
          </LiquidGlassSurfaceBridge>
        );
      });

      const buttons = host.querySelectorAll('button[data-slot="button"]');
      expect(buttons.length).toBe(2);
      expect(buttons[0]?.className).toContain('h-(--control-height)');
      expect(buttons[1]?.className).toContain('h-(--control-height-lg)');

      const switchEl = host.querySelector('[role="switch"]');
      expect(switchEl).not.toBeNull();
      expect(switchEl?.id).toBe('test-switch');
      expect(switchEl?.getAttribute('aria-label')).toBe('测试开关');
      expect(host.textContent).not.toContain('Notifications');

      const sliderInput = host.querySelector<HTMLInputElement>('input[type="range"]');
      expect(sliderInput).not.toBeNull();
      expect(sliderInput?.value).toBe('42');
      expect(sliderInput?.getAttribute('aria-label')).toBe('测试滑块');
      expect(host.textContent).not.toContain('Volume');

      const checkboxEl = host.querySelector('[role="checkbox"]');
      expect(checkboxEl).not.toBeNull();
      expect(checkboxEl?.getAttribute('aria-checked')).toBe('mixed');

      const radios = host.querySelectorAll('[role="radio"]');
      expect(radios.length).toBe(2);
      expect(radios[0]?.getAttribute('aria-checked')).toBe('true');

      // Toast API dispatches through upstream GlassToaster without error
      await act(async () => {
        const id = notify.success('Liquid Glass 已就绪', { description: 'WebGL2 折射层激活' });
        notify.dismiss(id);
      });
    } finally {
      await act(async () => {
        reactRoot.unmount();
      });
    }
  });
});
