# Shelf binding events (filesystem → future project apps)

> Status: **documented contract**; no project-management consumer in this sprint.

## Payload (Host-mediated; no absolute paths)

When `filesystem.workspace` or a future binder publishes shelf items for a project, consumers receive:

```ts
type ShelfBindingEvent = {
  bindingId: string;
  sourceKind: 'enterprise' | 'local-ref' | 'upload-pending';
  /** Present for enterprise / uploaded objects; omitted for pure local refs. */
  ref?: {
    resourceId: string;
    kind: 'file' | 'directory';
    appId: string;
    locationId: string;
    name: string;
    mimeType?: string;
    sizeBytes?: number;
  };
  /** Content fingerprint for local-ref recovery; never a filesystem path. */
  fingerprint?: string;
  status: 'ok' | 'missing' | 'forbidden';
};
```

## Rules

- Business apps bind **ResourceRef / fingerprint** only.
- Local originals stay on-disk until an **explicit** upload Intent.
- Project management is a separate consumer of these events; filesystem does not own case workflows.
