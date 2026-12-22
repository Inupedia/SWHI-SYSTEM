import type {
  AgentStatusEvent,
  MessageDeltaEvent,
  MessageItem,
} from '@swhi/system-contracts';

export type MessageStreamEvent =
  | {
      type: 'message.created' | 'message.updated';
      conversationId: string;
      message: MessageItem;
    }
  | {
      type: 'message.task_linked';
      conversationId: string;
      messageId: string;
      linkedTaskId: string;
    }
  | {
      type: 'conversation.updated';
      conversationId: string;
      title?: string;
      announcement?: string | null;
      announcementUpdatedAt?: string | null;
    }
  | {
      type: 'member.added' | 'member.removed';
      conversationId: string;
      userId: string;
    }
  | MessageDeltaEvent
  | AgentStatusEvent;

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
