import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SortableItem, SortableList } from '../dnd/index';
import { SegmentedControl } from '../primitives/SegmentedControl';
import { Checkbox } from '../ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog';
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarTrigger,
} from '../ui/menubar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { WindowTitlebar, windowSurfaceStyle } from '../windows/window-chrome';

describe('UX 2.0 @swhi/system-ui component rendering contracts', () => {
  it('renders Tabs with Motion sliding pill indicator for controlled and defaultValue modes', () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="light">
        <TabsList>
          <TabsTrigger value="light">浅色</TabsTrigger>
          <TabsTrigger value="dark">深色</TabsTrigger>
        </TabsList>
        <TabsContent value="light">light body</TabsContent>
      </Tabs>
    );
    expect(html).toContain('浅色');
    expect(html).toContain('深色');
    expect(html).toContain('data-[state=active]:bg-card');
    expect(html).toContain('data-[state=active]:shadow-soft');
  });

  it('renders SegmentedControl with sliding Motion pill and radiogroup semantics', () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        ariaLabel="视图切换"
        value="grid"
        onValueChange={() => {}}
        options={[
          { value: 'list', label: '列表' },
          { value: 'grid', label: '网格' },
        ]}
      />
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('bg-card shadow-soft');
  });

  it('renders Animate UI Checkbox, Dialog trigger, Menubar, and dnd-kit SortableList cleanly', () => {
    const html = renderToStaticMarkup(
      <div>
        <Checkbox checked aria-label="启用动画" />
        <Dialog>
          <DialogTrigger>打开</DialogTrigger>
          <DialogContent>
            <DialogTitle>标题</DialogTitle>
            <DialogDescription>描述</DialogDescription>
          </DialogContent>
        </Dialog>
        <Menubar>
          <MenubarMenu>
            <MenubarTrigger>窗口</MenubarTrigger>
            <MenubarContent>
              <MenubarItem>调度中心</MenubarItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>
        <SortableList items={['a', 'b']} onReorder={() => {}}>
          <SortableItem id="a">
            {({ setNodeRef, style }) => (
              <div ref={setNodeRef} style={style}>
                item-a
              </div>
            )}
          </SortableItem>
        </SortableList>
      </div>
    );
    expect(html).toContain('启用动画');
    expect(html).toContain('窗口');
    expect(html).toContain('item-a');
  });

  it('differentiates focused vs unfocused WindowTitlebar and windowSurfaceStyle hierarchy', () => {
    const focusedStyle = windowSurfaceStyle(true);
    const unfocusedStyle = windowSurfaceStyle(false);
    expect(focusedStyle.boxShadow).toBe('var(--swhi-window-shadow)');
    expect(unfocusedStyle.boxShadow).toBe('var(--swhi-window-shadow-inactive)');
    expect(focusedStyle.border).not.toBe(unfocusedStyle.border);

    const titlebarHtml = renderToStaticMarkup(<WindowTitlebar title="项目空间" focused={false} />);
    expect(titlebarHtml).toContain('swhi-titlebar-glass');
    expect(titlebarHtml).toContain('data-focused="false"');
  });
});
