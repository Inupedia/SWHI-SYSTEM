import React from 'react';
import {
  isSameAvatarSpec,
  type PineconeAvatarSpec,
  type PineconeBackground,
  type PineconeExpression,
  type PineconeHair,
  type PineconeTshirt,
  type UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  cn,
  PINECONE_BACKGROUND_OPTIONS,
  PINECONE_CURATED_PRESETS,
  PINECONE_EXPRESSION_OPTIONS,
  PINECONE_HAIR_OPTIONS,
  PINECONE_TSHIRT_OPTIONS,
  UserAvatar,
} from '@swhi/system-ui';
import { Check } from '@swhi/system-ui/icons';

export type AvatarStudioTab = 'presets' | 'hair' | 'expression' | 'style';

function findLabel<T extends string>(
  items: readonly { id: T; label: string }[],
  id: T
): string {
  return items.find((item) => item.id === id)?.label ?? id;
}

function isLightHex(hex: string | undefined): boolean {
  if (!hex || !hex.startsWith('#') || hex.length !== 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

export interface AvatarStudioGridsProps {
  studioTab: AvatarStudioTab;
  draft: UserAvatarSpec;
  activePinecone: PineconeAvatarSpec;
  onSelectPreset: (spec: PineconeAvatarSpec) => void;
  onSelectHair: (hair: PineconeHair) => void;
  onSelectExpression: (expression: PineconeExpression) => void;
  onSelectTshirt: (tshirt: PineconeTshirt) => void;
  onSelectBackground: (background: PineconeBackground) => void;
}

export const AvatarStudioGrids: React.FC<AvatarStudioGridsProps> = ({
  studioTab,
  draft,
  activePinecone,
  onSelectPreset,
  onSelectHair,
  onSelectExpression,
  onSelectTshirt,
  onSelectBackground,
}) => {
  if (studioTab === 'presets') {
    return (
      <div
        role="radiogroup"
        aria-label="精选预设方案"
        className="grid grid-cols-2 gap-2.5 @[27rem]/avatar:grid-cols-4"
      >
        {PINECONE_CURATED_PRESETS.map((preset) => {
          const selected = isSameAvatarSpec(draft, preset.spec);
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`avatar-preset-${preset.id}`}
              onClick={() => onSelectPreset(preset.spec)}
              className={cn(
                'group relative flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition-[border-color,background-color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                  : 'border-border/80 bg-card hover:border-border hover:bg-muted/45 active:scale-[0.98]'
              )}
            >
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute right-2 top-2 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"
                >
                  <Check size={11} strokeWidth={2.5} />
                </span>
              )}
              <UserAvatar avatar={preset.spec} displayName={preset.label} size="xl" decorative />
              <span className="truncate text-supporting font-medium text-foreground">
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  if (studioTab === 'hair') {
    return (
      <div
        role="radiogroup"
        aria-label="发型选择"
        className="grid grid-cols-3 gap-2 @[27rem]/avatar:grid-cols-4"
      >
        {PINECONE_HAIR_OPTIONS.map((item) => {
          const selected = activePinecone.hair === item.id;
          const previewSpec: PineconeAvatarSpec = {
            ...activePinecone,
            hair: item.id,
          };
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelectHair(item.id)}
              className={cn(
                'group relative flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-[border-color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                  : 'border-border/75 bg-card hover:border-border hover:bg-muted/45 active:scale-[0.98]'
              )}
            >
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"
                >
                  <Check size={10} strokeWidth={2.5} />
                </span>
              )}
              <UserAvatar avatar={previewSpec} displayName={item.label} size="xl" decorative />
              <span className="w-full truncate text-caption font-medium text-foreground">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  if (studioTab === 'expression') {
    return (
      <div
        role="radiogroup"
        aria-label="表情选择"
        className="grid grid-cols-3 gap-2 @[27rem]/avatar:grid-cols-4"
      >
        {PINECONE_EXPRESSION_OPTIONS.map((item) => {
          const selected = activePinecone.expression === item.id;
          const previewSpec: PineconeAvatarSpec = {
            ...activePinecone,
            expression: item.id,
          };
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelectExpression(item.id)}
              className={cn(
                'group relative flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-[border-color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                  : 'border-border/75 bg-card hover:border-border hover:bg-muted/45 active:scale-[0.98]'
              )}
            >
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"
                >
                  <Check size={10} strokeWidth={2.5} />
                </span>
              )}
              <UserAvatar avatar={previewSpec} displayName={item.label} size="xl" decorative />
              <span className="w-full truncate text-caption font-medium text-foreground">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-control font-semibold text-foreground">服饰颜色</h3>
          <span className="text-caption text-muted-foreground">
            {findLabel(PINECONE_TSHIRT_OPTIONS, activePinecone.tshirt)}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="服饰颜色"
          className="grid grid-cols-3 gap-2 @[27rem]/avatar:grid-cols-5"
        >
          {PINECONE_TSHIRT_OPTIONS.map((item) => {
            const selected = activePinecone.tshirt === item.id;
            const light = isLightHex(item.hex);
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelectTshirt(item.id)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-xl border px-2 py-2 transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                    : 'border-border/75 bg-card hover:bg-muted/45'
                )}
              >
                <span
                  className="grid size-7 place-items-center rounded-full ring-1 ring-inset ring-foreground/15"
                  style={{ backgroundColor: item.hex }}
                >
                  {selected && (
                    <Check
                      size={14}
                      strokeWidth={2.75}
                      style={{ color: light ? '#18181b' : '#ffffff' }}
                    />
                  )}
                </span>
                <span className="text-caption font-medium text-foreground">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-control font-semibold text-foreground">背景底色</h3>
          <span className="text-caption text-muted-foreground">
            {findLabel(PINECONE_BACKGROUND_OPTIONS, activePinecone.background)}
          </span>
        </div>
        <div role="radiogroup" aria-label="背景底色" className="grid grid-cols-4 gap-2">
          {PINECONE_BACKGROUND_OPTIONS.map((item) => {
            const selected = activePinecone.background === item.id;
            const light = isLightHex(item.hex);
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelectBackground(item.id)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-xl border px-2 py-2 transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                    : 'border-border/75 bg-card hover:bg-muted/45'
                )}
              >
                <span
                  className="grid size-7 place-items-center rounded-full ring-1 ring-inset ring-foreground/15"
                  style={{ backgroundColor: item.hex }}
                >
                  {selected && (
                    <Check
                      size={14}
                      strokeWidth={2.75}
                      style={{ color: light ? '#18181b' : '#ffffff' }}
                    />
                  )}
                </span>
                <span className="text-caption font-medium text-foreground">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
