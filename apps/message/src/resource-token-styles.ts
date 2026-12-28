import { MENTION_ALL_USER_ID, type BusinessResourceRef } from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';

export type ResourceVisualKind =
  | 'mention-self'
  | 'mention-user'
  | 'mention-agent'
  | 'task'
  | 'project'
  | 'app'
  | 'file'
  | 'message'
  | 'other';

export function resolveResourceVisualKind(
  resource: BusinessResourceRef,
  currentUserId: string | null
): ResourceVisualKind {
  if (resource.type === 'user') {
    const isAll = resource.id === MENTION_ALL_USER_ID;
    const isMe = isAll || Boolean(currentUserId && resource.id === currentUserId);
    return isMe ? 'mention-self' : 'mention-user';
  }
  if (resource.type === 'agent') return 'mention-agent';
  if (resource.type === 'task') return 'task';
  if (resource.type === 'project') return 'project';
  if (resource.type === 'app') return 'app';
  if (
    resource.type === 'file' ||
    resource.type === 'drawing' ||
    resource.type === 'submission'
  ) {
    return 'file';
  }
  if (resource.type === 'message' || resource.type === 'conversation') return 'message';
  return 'other';
}

export function getResourceTokenClassName(
  kind: ResourceVisualKind,
  options: { inOwnBubble?: boolean } = {}
): string {
  switch (kind) {
    case 'mention-self':
      return 'rounded-full bg-amber-500/16 px-1.5 py-0.5 text-amber-800 dark:bg-amber-500/24 dark:text-amber-200';
    case 'mention-user':
      return cn(
        'rounded-full px-1.5 py-0.5',
        options.inOwnBubble
          ? 'bg-background/90 text-primary shadow-soft dark:text-blue-200'
          : 'bg-primary/[0.09] text-primary dark:bg-primary/22 dark:text-blue-200'
      );
    case 'mention-agent':
      return cn(
        'rounded-full px-1.5 py-0.5',
        options.inOwnBubble
          ? 'bg-background/90 text-violet-700 shadow-soft dark:text-violet-200'
          : 'bg-violet-500/12 text-violet-700 dark:bg-violet-500/24 dark:text-violet-200'
      );
    case 'task':
      return 'rounded-sm border border-emerald-500/32 bg-emerald-500/10 px-1.5 py-[1px] text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/18 dark:text-emerald-200';
    case 'project':
      return 'rounded-md border border-indigo-500/28 bg-indigo-500/[0.08] px-1.5 py-[1px] text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-500/18 dark:text-indigo-200';
    case 'app':
      return 'rounded-md border border-border bg-card px-1.5 py-[1px] text-foreground shadow-soft dark:border-white/15 dark:bg-white/[0.09]';
    case 'file':
      return 'rounded-sm border border-amber-500/30 bg-amber-500/[0.08] px-1.5 py-[1px] text-amber-900 dark:border-amber-400/28 dark:bg-amber-500/15 dark:text-amber-200';
    case 'message':
      return 'rounded-md border border-border/90 bg-muted/85 px-1.5 py-[1px] text-foreground/90';
    default:
      return 'rounded-sm border border-border/80 bg-secondary/80 px-1.5 py-[1px] text-secondary-foreground';
  }
}

export function getResourceIconWellClass(kind: ResourceVisualKind): string {
  switch (kind) {
    case 'mention-agent':
      return 'inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-violet-500/18 text-violet-700 dark:bg-violet-400/25 dark:text-violet-200';
    case 'task':
      return 'text-emerald-600 dark:text-emerald-300';
    case 'project':
      return 'inline-flex size-4 shrink-0 items-center justify-center rounded-xs bg-indigo-500/16 text-indigo-700 dark:bg-indigo-400/22 dark:text-indigo-200';
    case 'app':
      return 'inline-flex size-4 shrink-0 items-center justify-center rounded-xs bg-orange-500/16 text-orange-700 dark:bg-orange-400/22 dark:text-orange-200';
    case 'file':
      return 'text-amber-700 dark:text-amber-300';
    case 'message':
      return 'text-muted-foreground';
    default:
      return 'text-muted-foreground';
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const GLYPH_PATHS: Record<Exclude<ResourceVisualKind, 'mention-self' | 'mention-user'>, string[]> = {
  'mention-agent': [
    'M12 8V4H8',
    'M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z',
    'M2 14h2',
    'M20 14h2',
    'M9 13v2',
    'M15 13v2',
  ],
  task: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  project: [
    'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16',
    'M2 6h20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
  ],
  app: [
    'M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6Z',
    'M2 10h20',
    'M6 7h.01',
    'M10 7h.01',
  ],
  file: [
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z',
    'M14 2v6h6',
    'M16 13H8',
    'M16 17H8',
  ],
  message: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  other: ['M4 9h16', 'M4 15h16', 'M10 3L8 21', 'M16 3l-2 18'],
};

export function createResourceGlyphSvg(
  kind: Exclude<ResourceVisualKind, 'mention-self' | 'mention-user'>,
  sizePx = 12
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(sizePx));
  svg.setAttribute('height', String(sizePx));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.1');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of GLYPH_PATHS[kind]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}
