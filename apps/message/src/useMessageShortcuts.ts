import { useEffect } from 'react';
import type { ConversationSummary } from '@swhi/system-contracts';

export interface ShortcutEntry {
  keys: string[];
  label: string;
}

export interface ShortcutGroup {
  title: string;
  items: ShortcutEntry[];
}

export const MESSAGE_SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: '全局检索与导航',
    items: [
      { keys: ['⌘', 'K'], label: '打开跨会话全局搜索' },
      { keys: ['⌘', '⇧', 'A'], label: '打开文件 / 链接 / 任务聚合视图' },
      { keys: ['Alt', '↑ / ↓'], label: '在会话列表中上下切换会话' },
      { keys: ['⌘', '/'], label: '打开快捷键速查面板（非输入态亦可按 ?）' },
    ],
  },
  {
    title: '消息编辑与协作',
    items: [
      { keys: ['Enter'], label: '发送消息（编辑态为保存修改）' },
      { keys: ['Shift', 'Enter'], label: '在输入框内换行' },
      { keys: ['@'], label: '提及会话成员或群主 @所有人' },
      { keys: ['Esc'], label: '关闭浮层/面板，或取消回复、编辑与多选' },
    ],
  },
];

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useMessageShortcuts(params: {
  enabled: boolean;
  conversations: readonly ConversationSummary[];
  activeConvId: string | null;
  onSelectConversation: (convId: string) => void;
  onToggleGlobalSearch: () => void;
  onToggleAssetsHub: () => void;
  onToggleShortcuts: () => void;
}) {
  const {
    enabled,
    conversations,
    activeConvId,
    onSelectConversation,
    onToggleGlobalSearch,
    onToggleAssetsHub,
    onToggleShortcuts,
  } = params;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const keyLower = e.key.toLowerCase();

      if (mod && !e.altKey && !e.shiftKey && keyLower === 'k') {
        e.preventDefault();
        onToggleGlobalSearch();
        return;
      }

      if (mod && e.shiftKey && !e.altKey && keyLower === 'a') {
        e.preventDefault();
        onToggleAssetsHub();
        return;
      }

      if (mod && !e.altKey && (e.key === '/' || e.key === '?')) {
        e.preventDefault();
        onToggleShortcuts();
        return;
      }

      if (!mod && !e.altKey && e.key === '?' && !isEditableTarget(e.target)) {
        e.preventDefault();
        onToggleShortcuts();
        return;
      }

      if (e.altKey && !mod && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (conversations.length === 0) return;
        e.preventDefault();
        const idx = conversations.findIndex((c) => c.id === activeConvId);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          idx === -1
            ? 0
            : (idx + delta + conversations.length) % conversations.length;
        const target = conversations[nextIdx];
        if (target) onSelectConversation(target.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeConvId,
    conversations,
    enabled,
    onSelectConversation,
    onToggleAssetsHub,
    onToggleGlobalSearch,
    onToggleShortcuts,
  ]);
}
