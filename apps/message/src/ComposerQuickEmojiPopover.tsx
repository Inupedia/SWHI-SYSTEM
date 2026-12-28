import React from 'react';
import {
  IconButton,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@swhi/system-ui';
import { SmileAnimatedIcon } from '@swhi/system-ui/icons';
import { ThemedEmoji } from '@swhi/system-ui/themed-emoji';
import { toAnchorBox, type ActiveMessagePopover } from './popover-types';

const QUICK_EMOJIS = [
  '👍', '👌', '👏', '🙌', '🤝', '🙏',
  '😊', '😄', '😁', '🤔', '😅', '🥳',
  '💡', '📌', '✅', '💪', '☕', '🎉',
];

export function ComposerQuickEmojiPopover({
  disabled,
  activePopover,
  onSetPopover,
  onSelectEmoji,
}: {
  disabled: boolean;
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onSelectEmoji: (emoji: string) => void;
}) {
  const emojiOpen = activePopover?.kind === 'emoji';
  const emojiTriggerRef = React.useRef<HTMLButtonElement>(null);

  return (
    <Popover
      open={emojiOpen}
      onOpenChange={(next) => {
        if (!next) {
          if (emojiOpen) onSetPopover(null);
        } else {
          const rect = emojiTriggerRef.current?.getBoundingClientRect();
          onSetPopover({
            kind: 'emoji',
            anchor: rect
              ? toAnchorBox(rect)
              : { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
          });
        }
      }}
    >
      <PopoverTrigger asChild>
        <IconButton
          ref={emojiTriggerRef}
          type="button"
          size="sm"
          variant={emojiOpen ? 'secondary' : 'ghost'}
          aria-label="表情"
          tooltip="表情"
          disabled={disabled}
        >
          <SmileAnimatedIcon className="size-[19px]" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        data-message-popover="emoji"
        aria-label="选择表情"
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="grid w-72 grid-cols-6 gap-1 p-2"
      >
        {QUICK_EMOJIS.map((em) => (
          <button
            key={em}
            type="button"
            data-ui-surface="custom-trigger"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onSelectEmoji(em);
              onSetPopover(null);
            }}
            aria-label={`表情 ${em}`}
            className="flex h-11 items-center justify-center rounded-md text-section-title transition-colors hover:bg-muted"
          >
            <ThemedEmoji emoji={em} size={26} />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
