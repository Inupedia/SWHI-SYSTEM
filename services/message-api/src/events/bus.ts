import type { MessageItem } from '@swhi/system-contracts';

export interface MessageStreamEvent {
  type:
    | 'message.created'
    | 'message.updated'
    | 'message.task_linked'
    | 'member.added'
    | 'member.removed';
  conversationId: string;
  message?: MessageItem;
  messageId?: string;
  linkedTaskId?: string;
  userId?: string;
}

type Listener = (event: MessageStreamEvent) => void;

export class MessageEventBus {
  private readonly listeners = new Set<Listener>();

  publish(event: MessageStreamEvent): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
