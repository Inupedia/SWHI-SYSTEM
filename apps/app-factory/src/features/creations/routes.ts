export type FactoryView = 'create' | 'apps';

export interface FactoryRoute {
  view: FactoryView;
  creationId: string | null;
  openModelSettings?: boolean;
}

const CREATION_ROUTE =
  /^\/creations\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

/**
 * Host routes are plain paths (no router dependency in this app):
 * `/create`, `/apps`, `/creations/<creationId>` and `/` (defaults to create).
 */
export function parseFactoryRoute(rawRoute: string): FactoryRoute {
  const path = ((rawRoute.split('?')[0] ?? '/').split('#')[0] ?? '/').replace(/\/+$/, '') || '/';

  if (path === '/create' || path === '/' || path === '') {
    return { view: 'create', creationId: null };
  }
  if (path === '/apps' || path === '/creations') {
    return { view: 'apps', creationId: null };
  }
  if (path === '/model-settings') return { view: 'create', creationId: null, openModelSettings: true };

  const match = CREATION_ROUTE.exec(path);
  const creationId = match?.[1] ?? null;
  if (creationId) {
    return { view: 'apps', creationId };
  }
  return { view: 'create', creationId: null };
}
