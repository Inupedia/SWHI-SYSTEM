import { useEffect } from 'react';
import type { ConversationSummary } from '@swhi/system-contracts';
import { isOverlayOpen } from '@swhi/system-ui';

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
    title: '系统与会话导航',
    items: [
      { keys: ['⌘', 'K'], label: '打开系统 Spotlight（搜消息、跳转会话、创建项目群、查快捷键）' },
      { keys: ['Alt', '↑ / ↓'], label: '在会话列表中上下切换会话' },
    ],
  },
  {
    title: '消息编辑与协作',
    items: [
      { keys: ['Enter'], label: '发送消息（编辑态为保存修改）' },
      { keys: ['Shift', 'Enter'], label: '在输入框内换行' },
      { keys: ['@'], label: '提及会话成员、智能体或群主 @所有人' },
      { keys: ['Esc'], label: '关闭浮层/面板，或取消回复、编辑与多选' },
    ],
  },
];

export function useMessageShortcuts(params: {
  enabled: boolean;
  conversations: readonly ConversationSummary[];
  activeConvId: string | null;
  onSelectConversation: (convId: string) => void;
}) {
  const { enabled, conversations, activeConvId, onSelectConversation } = params;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isOverlayOpen()) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.altKey && !mod && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (conversations.length === 0) return;
        e.preventDefault();
        const idx = conversations.findIndex((c) => c.id === activeConvId);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          idx === -1 ? 0 : (idx + delta + conversations.length) % conversations.length;
        const target = conversations[nextIdx];
        if (target) onSelectConversation(target.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeConvId, conversations, enabled, onSelectConversation]);
}
