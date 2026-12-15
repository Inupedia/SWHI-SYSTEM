# Shelf binding events (PM consumption reserve)

Future project-management apps may subscribe to filesystem Shelf binding changes without embedding canvas/GIS.

## Event kinds (planned wire format)

| Event | Payload (no paths) |
|---|---|
| `shelf.item.added` | `{ bindingId, sourceKind, resourceId?, fingerprint? }` |
| `shelf.item.removed` | `{ bindingId }` |
| `shelf.item.missing` | `{ bindingId, fingerprint? }` |
| `shelf.item.rebound` | `{ bindingId, resourceId, fingerprint }` |

Transport: Host-mediated SDK event or filesystem-api SSE under authenticated session. Business apps never receive absolute paths or FSA handles.
