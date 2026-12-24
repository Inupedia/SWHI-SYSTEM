import React from 'react';
import {
  isSameAvatarSpec,
  type BotAvatarSpec,
  type UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  BOT_ACCESSORY_OPTIONS,
  BOT_BACK_HAIR_OPTIONS,
  BOT_BACKGROUND_OPTIONS,
  BOT_BLUSH_OPTIONS,
  BOT_CURATED_PRESETS,
  BOT_EYE_COLOR_OPTIONS,
  BOT_EYE_STYLE_OPTIONS,
  BOT_FRONT_HAIR_OPTIONS,
  BOT_HAIR_COLOR_OPTIONS,
  BOT_HEADWEAR_OPTIONS,
  BOT_SKIN_TONE_OPTIONS,
  cn,
  SegmentedControl,
  UserAvatar,
  type BotOptionMeta,
  type BotPartTag,
} from '@swhi/system-ui';
import { Check } from '@swhi/system-ui/icons';

export type AvatarStudioTab = 'presets' | 'hair' | 'face' | 'accessories';
export type AvatarStyleFilter = 'all' | 'male' | 'female' | 'cute';

const FILTER_OPTIONS: ReadonlyArray<{ value: AvatarStyleFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'male', label: '男款' },
  { value: 'female', label: '女款' },
  { value: 'cute', label: '萌系' },
];

const TAG_BADGE_LABELS: Record<BotPartTag, string> = {
  male: '男',
  female: '女',
  unisex: '通用',
  cute: '萌',
};

function matchesFilter(tag: BotPartTag | undefined, filter: AvatarStyleFilter): boolean {
  if (filter === 'all' || !tag) return true;
  if (filter === 'cute') return tag === 'cute';
  return tag === filter || tag === 'unisex';
}

function findLabel<T extends string>(items: readonly BotOptionMeta<T>[], id: T): string {
  return items.find((item) => item.id === id)?.label ?? id;
}

function isLightHex(hex: string | undefined): boolean {
  if (!hex || !hex.startsWith('#') || hex.length !== 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function SwatchGrid<T extends string>({
  title,
  items,
  selectedId,
  onSelect,
}: {
  title: string;
  items: readonly BotOptionMeta<T>[];
  selectedId: T;
  onSelect: (id: T) => void;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-control font-semibold text-foreground">{title}</h3>
        <span className="text-caption text-muted-foreground">{findLabel(items, selectedId)}</span>
      </div>
      <div
        role="radiogroup"
        aria-label={title}
        className="grid grid-cols-5 gap-2"
      >
        {items.map((item) => {
          const selected = selectedId === item.id;
          const light = isLightHex(item.hex);
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(item.id)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2 transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                  : 'border-border/75 bg-card hover:bg-muted/45'
              )}
            >
              <span
                className="grid size-6 place-items-center rounded-full ring-1 ring-inset ring-foreground/15"
                style={{ backgroundColor: item.hex }}
              >
                {selected && (
                  <Check
                    size={13}
                    strokeWidth={2.75}
                    style={{ color: light ? '#18181b' : '#ffffff' }}
                  />
                )}
              </span>
              <span className="w-full truncate text-center text-caption font-medium text-foreground">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PreviewOptionGrid<T extends string>({
  title,
  items,
  selectedId,
  buildPreview,
  onSelect,
  showTags = false,
}: {
  title: string;
  items: readonly BotOptionMeta<T>[];
  selectedId: T;
  buildPreview: (id: T) => BotAvatarSpec;
  onSelect: (id: T) => void;
  showTags?: boolean;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-control font-semibold text-foreground">{title}</h3>
        <span className="text-caption text-muted-foreground">{findLabel(items, selectedId)}</span>
      </div>
      <div
        role="radiogroup"
        aria-label={title}
        className="grid grid-cols-3 gap-2 @[27rem]/avatar:grid-cols-4"
      >
        {items.map((item) => {
          const selected = selectedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(item.id)}
              className={cn(
                'group relative flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2 text-center transition-[border-color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
              {showTags && item.tag && item.tag !== 'unisex' && !selected && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 rounded bg-muted px-1 py-0.5 text-[10px] leading-none text-muted-foreground"
                >
                  {TAG_BADGE_LABELS[item.tag]}
                </span>
              )}
              <UserAvatar avatar={buildPreview(item.id)} displayName={item.label} size="xl" decorative />
              <span className="w-full truncate text-caption font-medium text-foreground">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export interface AvatarStudioGridsProps {
  studioTab: AvatarStudioTab;
  styleFilter: AvatarStyleFilter;
  onStyleFilterChange: (next: AvatarStyleFilter) => void;
  draft: UserAvatarSpec;
  activeBot: BotAvatarSpec;
  onSelectPreset: (spec: BotAvatarSpec) => void;
  onUpdateField: <K extends keyof Omit<BotAvatarSpec, 'kind' | 'version'>>(
    key: K,
    value: BotAvatarSpec[K]
  ) => void;
}

export const AvatarStudioGrids: React.FC<AvatarStudioGridsProps> = ({
  studioTab,
  styleFilter,
  onStyleFilterChange,
  draft,
  activeBot,
  onSelectPreset,
  onUpdateField,
}) => {
  const filterBar = (
    <div className="mb-3 flex items-center justify-between gap-2">
      <span className="text-caption text-muted-foreground">风格筛选</span>
      <SegmentedControl<AvatarStyleFilter>
        size="md"
        ariaLabel="男女与风格筛选"
        value={styleFilter}
        onValueChange={onStyleFilterChange}
        options={FILTER_OPTIONS}
      />
    </div>
  );

  if (studioTab === 'presets') {
    const presets = BOT_CURATED_PRESETS.filter((p) => matchesFilter(p.tag, styleFilter));
    return (
      <div>
        {filterBar}
        <div
          role="radiogroup"
          aria-label="精选 2.5D 预设方案"
          className="grid grid-cols-2 gap-2.5 @[27rem]/avatar:grid-cols-4"
        >
          {presets.map((preset) => {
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
                  'group relative flex flex-col items-center gap-2 rounded-xl border p-2.5 text-center transition-[border-color,background-color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
      </div>
    );
  }

  if (studioTab === 'hair') {
    const backOptions = BOT_BACK_HAIR_OPTIONS.filter((o) => matchesFilter(o.tag, styleFilter));
    const frontOptions = BOT_FRONT_HAIR_OPTIONS.filter((o) => matchesFilter(o.tag, styleFilter));
    return (
      <div className="space-y-4">
        {filterBar}
        <PreviewOptionGrid
          title="后发轮廓"
          items={backOptions}
          selectedId={activeBot.backHair}
          buildPreview={(backHair) => ({ ...activeBot, backHair, headwear: 'none' })}
          onSelect={(backHair) => onUpdateField('backHair', backHair)}
          showTags
        />
        <PreviewOptionGrid
          title="前发与刘海"
          items={frontOptions}
          selectedId={activeBot.frontHair}
          buildPreview={(frontHair) => ({ ...activeBot, frontHair, headwear: 'none' })}
          onSelect={(frontHair) => onUpdateField('frontHair', frontHair)}
          showTags
        />
        <SwatchGrid
          title="发色"
          items={BOT_HAIR_COLOR_OPTIONS}
          selectedId={activeBot.hairColor}
          onSelect={(hairColor) => onUpdateField('hairColor', hairColor)}
        />
      </div>
    );
  }

  if (studioTab === 'face') {
    return (
      <div className="space-y-4">
        <SwatchGrid
          title="肤色"
          items={BOT_SKIN_TONE_OPTIONS}
          selectedId={activeBot.skinTone}
          onSelect={(skinTone) => onUpdateField('skinTone', skinTone)}
        />
        <PreviewOptionGrid
          title="眼型"
          items={BOT_EYE_STYLE_OPTIONS}
          selectedId={activeBot.eyeStyle}
          buildPreview={(eyeStyle) => ({ ...activeBot, eyeStyle, accessory: 'none' })}
          onSelect={(eyeStyle) => onUpdateField('eyeStyle', eyeStyle)}
          showTags
        />
        <SwatchGrid
          title="瞳色"
          items={BOT_EYE_COLOR_OPTIONS}
          selectedId={activeBot.eyeColor}
          onSelect={(eyeColor) => onUpdateField('eyeColor', eyeColor)}
        />
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-control font-semibold text-foreground">腮红</h3>
            <span className="text-caption text-muted-foreground">
              {findLabel(BOT_BLUSH_OPTIONS, activeBot.blush)}
            </span>
          </div>
          <div role="radiogroup" aria-label="腮红" className="grid grid-cols-3 gap-2">
            {BOT_BLUSH_OPTIONS.map((item) => {
              const selected = activeBot.blush === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onUpdateField('blush', item.id)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-supporting font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-primary/8 text-primary ring-1 ring-primary/40'
                      : 'border-border/75 bg-card text-foreground hover:bg-muted/45'
                  )}
                >
                  {selected && <Check size={13} strokeWidth={2.5} />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  const headwearOptions = BOT_HEADWEAR_OPTIONS.filter((o) => matchesFilter(o.tag, styleFilter));
  const accessoryOptions = BOT_ACCESSORY_OPTIONS.filter((o) => matchesFilter(o.tag, styleFilter));
  return (
    <div className="space-y-4">
      {filterBar}
      <PreviewOptionGrid
        title="头饰与动物耳"
        items={headwearOptions}
        selectedId={activeBot.headwear}
        buildPreview={(headwear) => ({ ...activeBot, headwear })}
        onSelect={(headwear) => onUpdateField('headwear', headwear)}
        showTags
      />
      <PreviewOptionGrid
        title="眼镜与配饰"
        items={accessoryOptions}
        selectedId={activeBot.accessory}
        buildPreview={(accessory) => ({ ...activeBot, accessory })}
        onSelect={(accessory) => onUpdateField('accessory', accessory)}
        showTags
      />
      <SwatchGrid
        title="背景底色"
        items={BOT_BACKGROUND_OPTIONS}
        selectedId={activeBot.background}
        onSelect={(background) => onUpdateField('background', background)}
      />
    </div>
  );
};
