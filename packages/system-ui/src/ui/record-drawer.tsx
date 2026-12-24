'use client';

import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Drawer } from '@animate-ui/react/primitives/base-ui/drawer';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';
import { Button } from './button';
import { ScrollArea } from './scroll-area';

const peek = '196px';
const full = 0.82;
const snapPoints = [peek, full];

export function RecordDrawer({
  open,
  onClose,
  triggerRef,
  direction = 'right',
  title,
  description,
  action,
  children,
}: {
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  direction?: 'right' | 'bottom';
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const bottom = direction === 'bottom';
  const bodyId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [snap, setSnap] = useState<number | string | null>(peek);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSnap(peek);
  }
  const expanded = snap === full;
  const showDetails = !bottom || expanded;

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      swipeDirection={bottom ? 'down' : 'right'}
      {...(bottom && { snapPoints, snapPoint: snap, onSnapPointChange: setSnap })}
    >
      <Drawer.Portal>
        <Drawer.Backdrop
          data-glass-skip=""
          className="fixed inset-0 z-[var(--z-dialog)] bg-black/30"
        />
        <Drawer.Viewport className="fixed inset-0 z-[var(--z-dialog)]">
          <Drawer.Popup
            data-glass-host=""
            data-slot="record-drawer"
            className={cn(
              'fixed isolate flex min-h-0 min-w-0 flex-col overflow-hidden rounded-3xl border border-border/80 bg-card/85 text-foreground shadow-modal outline-none',
              bottom
                ? 'inset-x-2 bottom-2 h-[82dvh] [--closed-transform:translate3d(0,calc(100%+10px),0)]'
                : 'inset-y-2 right-2 w-[min(calc(100%-1rem),24rem)] [--closed-transform:translate3d(calc(100%+10px),0,0)]'
            )}
            initialFocus={closeRef}
            finalFocus={() => (triggerRef.current?.isConnected ? triggerRef.current : false)}
          >
            <LiquidGlassPaneLayer kind="pane" />
            <div className="relative z-10 flex min-h-0 flex-1 flex-col">
              {bottom && (
                <div
                  className="grid h-8 shrink-0 cursor-grab touch-none select-none place-items-center active:cursor-grabbing"
                  data-slot="drawer-grip"
                  aria-hidden="true"
                >
                  <span className="h-1 w-12 rounded-full bg-muted-foreground/30" />
                </div>
              )}
              <Drawer.Content className="flex min-h-0 flex-1 flex-col">
                <header
                  className={cn(
                    'relative shrink-0 px-4 pr-14 sm:px-5 sm:pr-16',
                    bottom ? 'pt-1 pb-3' : 'py-5'
                  )}
                >
                  <Drawer.Close
                    render={<Button ref={closeRef} variant="ghost" size="icon" />}
                    className="absolute right-3 text-muted-foreground"
                    style={{ top: bottom ? 0 : 12 }}
                    aria-label="关闭快览"
                  >
                    <X aria-hidden="true" />
                  </Drawer.Close>
                  <Drawer.Title className="line-clamp-2 text-section-title font-semibold">
                    {title}
                  </Drawer.Title>
                  <Drawer.Description className="mt-1 text-supporting text-muted-foreground">
                    {description}
                  </Drawer.Description>
                  {bottom && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {action}
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        aria-expanded={expanded}
                        aria-controls={bodyId}
                        onClick={() => setSnap(expanded ? peek : full)}
                      >
                        {expanded ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
                        {expanded ? '收起详细信息' : '展开详细信息'}
                      </Button>
                    </div>
                  )}
                </header>
                <ScrollArea
                  id={bodyId}
                  inert={!showDetails}
                  aria-hidden={!showDetails}
                  className={cn('flex-1', bottom && 'border-t border-border/70', !showDetails && 'invisible')}
                  contentClassName="px-4 py-3 sm:px-5"
                >
                  {children}
                </ScrollArea>
                {!bottom && action && (
                  <footer className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5">
                    {action}
                  </footer>
                )}
              </Drawer.Content>
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
