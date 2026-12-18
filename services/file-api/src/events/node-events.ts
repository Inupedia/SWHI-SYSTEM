export interface NodeChangedVisibility {
  locationCategory: string;
  ownerUserId?: string | null;
  ownerLogin?: string | null;
}

export interface NodeChangedWirePayload {
  type: 'node.changed';
  seq?: number;
  eventId?: string;
  locationId: string;
  parentId: string | null;
  nodeId: string;
  action: string;
  at: string;
}

export interface NodeChangedEvent extends NodeChangedWirePayload {
  /** Internal permission-routing metadata; never serialized onto the SSE wire. */
  visibility: NodeChangedVisibility;
}

export type NodeEventListener = (event: NodeChangedEvent) => void;

/**
 * Pluggable lightweight invalidation event bus.
 * Default implementation is process-local; can be backed by Redis Pub/Sub or PostgreSQL LISTEN/NOTIFY
 * across multiple file-api instances without changing route handlers.
 */
export interface FileEventBus {
  publish(event: NodeChangedEvent): void;
  subscribe(listener: NodeEventListener): () => void;
}

export class InMemoryFileEventBus implements FileEventBus {
  private readonly listeners = new Set<NodeEventListener>();

  publish(event: NodeChangedEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors so one broken stream never blocks others
      }
    }
  }

  subscribe(listener: NodeEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export function toWirePayload(event: NodeChangedEvent): NodeChangedWirePayload {
  return {
    type: event.type,
    ...(event.seq !== undefined ? { seq: event.seq } : {}),
    ...(event.eventId !== undefined ? { eventId: event.eventId } : {}),
    locationId: event.locationId,
    parentId: event.parentId,
    nodeId: event.nodeId,
    action: event.action,
    at: event.at,
  };
}
