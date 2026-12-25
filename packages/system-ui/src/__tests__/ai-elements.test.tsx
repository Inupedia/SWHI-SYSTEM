// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AiAssistantAvatar,
  AiBorderBeam,
  AiConversation,
  AiConversationEmptyState,
  AiMarkdownResponse,
  AiMessage,
  AiMessageAction,
  AiMessageActions,
  AiMessageContent,
  AiMessageHeader,
  AiPromptInput,
  AiPromptInputFooter,
  AiPromptInputSubmit,
  AiPromptInputTextarea,
  AiReasoning,
  AiReasoningContent,
  AiReasoningTrigger,
  AiSuggestion,
  AiSuggestions,
  AiTool,
  AiToolSection,
} from '../ai-elements';
import { SystemUIProvider } from '../provider';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('@swhi/system-ui AI Elements (shadcn AI chat primitives)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.scrollTo = () => {};
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    if (typeof window.matchMedia !== 'function') {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }),
      });
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    delete document.documentElement.dataset.reduceMotion;
    vi.useRealTimers();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('auto-opens <AiReasoning> while streaming and auto-collapses after streaming finishes', async () => {
    vi.useFakeTimers();

    function ReasoningHarness({ streaming }: { streaming: boolean }) {
      return (
        <SystemUIProvider toaster={false}>
          <AiReasoning isStreaming={streaming}>
            <AiReasoningTrigger />
            <AiReasoningContent>先校核溢洪道最大泄量与下游尾水位关系</AiReasoningContent>
          </AiReasoning>
        </SystemUIProvider>
      );
    }

    await act(async () => {
      root.render(<ReasoningHarness streaming={true} />);
    });

    expect(container.textContent).toContain('正在深度思考');
    expect(container.textContent).toContain('先校核溢洪道最大泄量与下游尾水位关系');

    await act(async () => {
      vi.advanceTimersByTime(2200);
    });

    await act(async () => {
      root.render(<ReasoningHarness streaming={false} />);
    });

    expect(container.textContent).toContain('已深度思考');

    // Auto-collapses after 900ms grace delay
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    const reasoningRoot = container.querySelector('[data-testid="ai-reasoning"]');
    expect(reasoningRoot?.getAttribute('data-state')).toBe('closed');
  });

  it('mounts historical <AiReasoning defaultOpen={false}> closed without expand-collapse flicker and does not misparse pipe+hr as table', async () => {
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <div>
            <AiReasoning isStreaming={false} defaultOpen={false} durationSeconds={4}>
              <AiReasoningTrigger />
              <AiReasoningContent>历史推理记录</AiReasoningContent>
            </AiReasoning>
            <AiMarkdownResponse content={'类型：string | null\n---\n##### 五级标题验证'} />
          </div>
        </SystemUIProvider>
      );
    });

    const reasoningRoot = container.querySelector('[data-testid="ai-reasoning"]');
    expect(reasoningRoot?.getAttribute('data-state')).toBe('closed');
    expect(container.textContent).toContain('已深度思考 4 秒');
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('hr')).toBeTruthy();
    expect(container.querySelector('[role="heading"][aria-level="5"]')?.textContent).toContain(
      '五级标题验证'
    );
  });

  it('renders streaming GFM Markdown including unclosed code fences, tables, lists, and zero raw HTML injection', async () => {
    const markdown = [
      '## 校审核查结论',
      '',
      '> 依据初设报告第 4 章边界参数整理：',
      '',
      '- **渗流安全系数** 满足规范下限',
      '- 内联公式参数 `K >= 1.25` 正常',
      '',
      '| 部位 | 校核值 | 状态 |',
      '| --- | --- | --- |',
      '| 主坝心墙 | 1.42 | 合格 |',
      '',
      '<img src=x onerror="window.__xss = true" />',
      '',
      '```ts',
      'const safetyFactor = 1.42;',
    ].join('\n');

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <AiMarkdownResponse content={markdown} isStreaming={true} />
        </SystemUIProvider>
      );
    });

    expect(container.querySelector('[role="heading"]')?.textContent).toContain('校审核查结论');
    expect(container.querySelector('blockquote')?.textContent).toContain('依据初设报告第 4 章');
    expect(container.querySelector('table')?.textContent).toContain('主坝心墙');
    expect(container.querySelector('[data-testid="ai-code-block"]')?.textContent).toContain(
      'ts · 生成中'
    );
    expect(container.querySelector('[data-testid="ai-code-block"]')?.textContent).toContain(
      'const safetyFactor = 1.42;'
    );
    // Security redline: raw HTML tags must render as literal text, never DOM elements
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x');
  });

  it('renders <AiMessage>, <AiTool>, <AiSuggestions>, and handles IME-safe <AiPromptInput> submit & stop', async () => {
    const submitted: string[] = [];
    const stopped = vi.fn();
    const picked = vi.fn();

    function ChatHarness({ status }: { status: 'ready' | 'streaming' }) {
      const [val, setVal] = useState('帮我梳理机电提资清单');
      return (
        <SystemUIProvider toaster={false}>
          <AiConversation threadKey="t-1">
            <AiConversationEmptyState title="SWHI 智能助手" description="选择一个方向快速开始">
              <AiSuggestions>
                <AiSuggestion suggestion="梳理今日施工风险" onSelect={picked} />
              </AiSuggestions>
            </AiConversationEmptyState>
            <AiMessage from="assistant">
              <AiAssistantAvatar streaming={status === 'streaming'} />
              <AiMessageContent from="assistant">
                <AiMessageHeader name="SWHI 智能助手" badge="deepseek-v4-pro" timestamp="14:20" />
                <AiTool title="检索项目台账" state="completed" defaultOpen={true}>
                  <AiToolSection label="参数" code='{"projectId":"P-102"}' />
                </AiTool>
                <AiMessageActions>
                  <AiMessageAction label="复制回复">
                    <span>copy</span>
                  </AiMessageAction>
                </AiMessageActions>
              </AiMessageContent>
            </AiMessage>
          </AiConversation>
          <AiPromptInput onSubmit={() => submitted.push(val)}>
            <AiPromptInputTextarea
              aria-label="提问输入框"
              value={val}
              onValueChange={setVal}
              onSubmit={() => submitted.push(val)}
            />
            <AiPromptInputFooter>
              <span />
              <AiPromptInputSubmit
                status={status}
                canSubmit={val.trim().length > 0}
                onStop={stopped}
              />
            </AiPromptInputFooter>
          </AiPromptInput>
        </SystemUIProvider>
      );
    }

    await act(async () => {
      root.render(<ChatHarness status="ready" />);
    });

    const chipBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('梳理今日施工风险')
    );
    expect(chipBtn).toBeTruthy();
    await act(async () => {
      chipBtn!.click();
    });
    expect(picked).toHaveBeenCalledWith('梳理今日施工风险');

    const textarea = container.querySelector('textarea')!;
    // Shift+Enter should NOT submit
    await act(async () => {
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true })
      );
    });
    expect(submitted).toEqual([]);

    // IME composing Enter should NOT submit
    await act(async () => {
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
      );
    });
    expect(submitted).toEqual([]);

    // Plain Enter submits
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(submitted).toEqual(['帮我梳理机电提资清单']);

    // Streaming mode swaps Send icon for Stop button
    await act(async () => {
      root.render(<ChatHarness status="streaming" />);
    });
    const stopBtn = container.querySelector('[data-testid="ai-prompt-stop"]') as HTMLButtonElement;
    expect(stopBtn).toBeTruthy();
    await act(async () => {
      stopBtn.click();
    });
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('illuminates <AiBorderBeam> across presets only when active and degrades to static ring under reduced motion', async () => {
    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <div>
            <div className="relative rounded-xl">
              <AiBorderBeam active={false} preset="composer" testId="idle-beam" />
            </div>
            <div className="relative rounded-2xl">
              <AiBorderBeam active={true} preset="shell" testId="active-shell-beam" />
            </div>
            <AiReasoning isStreaming={true}>
              <AiReasoningTrigger />
              <AiReasoningContent>推理中</AiReasoningContent>
            </AiReasoning>
            <AiTool title="调用工具" state="running" />
            <AiTool title="等待审批" state="approval-requested" />
          </div>
        </SystemUIProvider>
      );
    });

    expect(container.querySelector('[data-testid="idle-beam"]')).toBeNull();
    const shellBeam = container.querySelector('[data-testid="active-shell-beam"]');
    expect(shellBeam?.getAttribute('data-preset')).toBe('shell');
    expect(shellBeam?.querySelector('[data-slot="border-beam"]')).toBeTruthy();

    // Active reasoning & running tool cards render card-preset beams; approval-requested does NOT
    expect(container.querySelector('[data-testid="ai-reasoning-beam"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="ai-tool-beam"]')).toHaveLength(1);

    // Enable InupediaOS reduced-motion flag -> moving border-beam disappears, static steady ring remains
    await act(async () => {
      document.documentElement.dataset.reduceMotion = 'true';
      await Promise.resolve();
    });
    const reducedBeam = container.querySelector('[data-testid="active-shell-beam"]');
    expect(reducedBeam?.getAttribute('data-reduced-motion')).toBe('true');
    expect(reducedBeam?.querySelector('[data-slot="border-beam"]')).toBeNull();
  });
});
