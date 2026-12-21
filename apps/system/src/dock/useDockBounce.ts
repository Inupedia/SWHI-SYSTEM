import { useEffect, useRef, useState } from 'react';

export function useDockBounce(reduceMotion: boolean) {
  const [bouncingIds, setBouncingIds] = useState<ReadonlySet<string>>(() => new Set());
  // One timer per app so launching several apps in a row never cancels an earlier bounce
  const bounceTimersRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    const timers = bounceTimersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  const triggerBounce = (id: string) => {
    if (reduceMotion) return;
    const timers = bounceTimersRef.current;
    const existing = timers.get(id);
    if (existing !== undefined) window.clearTimeout(existing);
    setBouncingIds((prev) => new Set(prev).add(id));
    timers.set(
      id,
      window.setTimeout(() => {
        timers.delete(id);
        setBouncingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, 620)
    );
  };

  return { bouncingIds, triggerBounce };
}
