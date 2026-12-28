import { useEffect, useState } from 'react';
import type { CalendarWidgetTodoItem } from '@swhi/system-ui';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

const CALENDAR_TODOS_REFRESH_MS = 45_000;

/**
 * Fetches open cross-app todos (chat collab tasks + business app todos) so the desktop
 * Calendar widget highlights due dates and opens the linked task/app on click.
 */
export function useCalendarTodos(disabled = false): readonly CalendarWidgetTodoItem[] {
  const workspace = useWorkspace();
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const authenticated = useWorkspaceSnapshot((s) => s.session?.status === 'authenticated');
  const [todos, setTodos] = useState<CalendarWidgetTodoItem[]>([]);

  useEffect(() => {
    if (disabled || !authenticated || typeof workspace.api?.listMyTodos !== 'function') {
      setTodos([]);
      return;
    }

    let cancelled = false;
    let activeController: AbortController | null = null;

    const load = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      try {
        const res = await workspace.api.listMyTodos(
          { status: 'open', limit: 50 },
          controller.signal
        );
        if (cancelled) return;
        const mapped: CalendarWidgetTodoItem[] = (res?.items ?? []).map((item) => ({
          id: item.id,
          title: item.title,
          dueAt: item.dueAt ?? null,
          priority: item.priority,
          sourceLabel: item.sourceLabel,
          deepLink: item.deepLink,
        }));
        setTodos(mapped);
      } catch {
        // Keep last known calendar todo indicators on transient network errors
      }
    };

    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    }, CALENDAR_TODOS_REFRESH_MS);

    const handleFocus = () => {
      void load();
    };
    window.addEventListener('focus', handleFocus);
    const unsubSync = workspace.sync?.subscribe?.((event) => {
      if (
        event.topic === 'todos.changed' ||
        event.topic === 'pm.task.changed' ||
        event.topic === 'pm.project.changed'
      ) {
        void load();
      }
    });

    return () => {
      cancelled = true;
      activeController?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
      unsubSync?.();
    };
  }, [authenticated, disabled, sessionEpoch, workspace]);

  return todos;
}
