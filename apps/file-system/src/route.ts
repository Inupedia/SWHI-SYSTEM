export type Mode = 'browse' | 'picker' | 'save';

/** Prefer Host `swhi_route` query (EmbeddedAppHost), fall back to top-level search. */
export function readHostRouteParams(search = window.location.search): URLSearchParams {
  const top = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const nested = top.get('swhi_route');
  if (nested) {
    try {
      const routeUrl = new URL(nested, 'http://filesystem.local');
      return routeUrl.searchParams;
    } catch {
      const q = nested.includes('?') ? nested.slice(nested.indexOf('?') + 1) : '';
      return new URLSearchParams(q);
    }
  }
  return top;
}

export function resolveMode(params: URLSearchParams): Mode {
  const mode = params.get('mode');
  if (mode === 'picker' || mode === 'save') return mode;
  const path = params.get('path') ?? '';
  if (path.includes('picker')) return 'picker';
  if (path.includes('save')) return 'save';
  return 'browse';
}
