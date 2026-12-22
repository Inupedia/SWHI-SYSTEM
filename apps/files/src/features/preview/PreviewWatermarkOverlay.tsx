import React from 'react';

export const PreviewWatermarkOverlay: React.FC<{ text?: string | null }> = ({ text }) => {
  if (!text) return null;
  const stamps = Array.from({ length: 12 }, (_, idx) => idx);
  return (
    <div
      aria-hidden="true"
      data-testid="preview-watermark-overlay"
      className="pointer-events-none absolute inset-0 z-20 grid select-none grid-cols-2 place-items-center gap-12 overflow-hidden p-8 sm:grid-cols-3"
    >
      {stamps.map((idx) => (
        <span
          key={idx}
          className="-rotate-24 whitespace-nowrap font-mono text-caption font-medium tracking-wide text-foreground/15"
        >
          {text}
        </span>
      ))}
    </div>
  );
};
