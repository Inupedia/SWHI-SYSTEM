import * as React from 'react';
import {
  LayoutGrid,
  Search,
  Settings,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { cn } from '../lib/cn.js';
import { BrandLogo } from './BrandLogo.js';

/**
 * Built-in OS utility icons (Launchpad, Spotlight, Settings, AI, Terminal) keep crisp
 * functional glyphs tuned to the S01 / InupediaOS palette, while all brand & business
 * app icons render the unified favicon.svg BrandLogo on a refined macOS squircle surface.
 */
const SYSTEM_UTILITY_ICONS: Record<
  string,
  { Icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; gradient: string }
> = {
  'icon:launchpad': {
    Icon: LayoutGrid,
    gradient: 'linear-gradient(155deg, #0A6CAF 0%, #0A5FD6 54%, #1E40AF 100%)',
  },
  'icon:spotlight': {
    Icon: Search,
    gradient: 'linear-gradient(155deg, #2589E5 0%, #0A5FD6 58%, #084FB3 100%)',
  },
  'icon:settings': {
    Icon: Settings,
    gradient: 'linear-gradient(155deg, #64748B 0%, #475569 52%, #1E293B 100%)',
  },
  'icon:terminal': {
    Icon: Terminal,
    gradient: 'linear-gradient(155deg, #334155 0%, #1E293B 54%, #0F172A 100%)',
  },
  'icon:ai': {
    Icon: Sparkles,
    gradient: 'linear-gradient(155deg, #0A6CAF 0%, #0A5FD6 50%, #4DB276 100%)',
  },
};

export interface AppIconProps {
  icon: string;
  name: string;
  size?: number;
  fluid?: boolean;
  accentColor?: string;
  className?: string;
}

export const AppIcon: React.FC<AppIconProps> = ({
  icon,
  name,
  size = 48,
  fluid = false,
  className,
}) => {
  const [imgError, setImgError] = React.useState(false);
  const utilityPreset = SYSTEM_UTILITY_ICONS[icon];
  const isCustomImageUrl =
    !utilityPreset &&
    icon !== '/favicon.svg' &&
    icon !== 'icon:brand' &&
    (icon.startsWith('/') || icon.startsWith('http://') || icon.startsWith('https://'));

  const radius = fluid ? '22.5%' : Math.max(10, Math.round(size * 0.225));
  const glyphStyle: React.CSSProperties = fluid
    ? { width: '50%', height: '50%' }
    : { width: Math.max(16, Math.round(size * 0.5)), height: Math.max(16, Math.round(size * 0.5)) };
  const logoStyle: React.CSSProperties = fluid
    ? { width: '74%', height: '74%' }
    : { width: Math.max(20, Math.round(size * 0.74)), height: Math.max(20, Math.round(size * 0.74)) };

  // Built-in utility icons keep clean S01-aligned macOS gradient tiles
  if (utilityPreset) {
    return (
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center overflow-hidden text-white select-none',
          className
        )}
        style={{
          width: fluid ? '100%' : size,
          height: fluid ? '100%' : size,
          borderRadius: radius,
          background: utilityPreset.gradient,
          boxShadow:
            'inset 0 1px 0.5px rgba(255,255,255,0.38), inset 0 -1.5px 3px rgba(0,0,0,0.24), 0 4px 12px rgba(15,23,42,0.22)',
        }}
        aria-hidden="true"
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[44%]"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 100%)',
          }}
        />
        <utilityPreset.Icon className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]" style={glyphStyle} />
      </div>
    );
  }

  // Unified InupediaOS / SWHI BrandLogo squircle (favicon.svg) for all workspace & business apps
  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden bg-white dark:bg-[#1b2232] select-none',
        className
      )}
      style={{
        width: fluid ? '100%' : size,
        height: fluid ? '100%' : size,
        borderRadius: radius,
        boxShadow:
          'inset 0 1px 0 rgba(255,255,255,0.9), inset 0 0 0 1px rgba(15,23,42,0.08), 0 4px 12px rgba(15,23,42,0.20)',
      }}
      aria-hidden="true"
    >
      {isCustomImageUrl && !imgError ? (
        <img
          src={icon}
          alt={name}
          className="h-full w-full object-cover"
          loading="eager"
          onError={() => setImgError(true)}
        />
      ) : (
        <BrandLogo className="relative z-10" style={logoStyle} />
      )}
    </div>
  );
};
