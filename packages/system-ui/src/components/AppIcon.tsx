import * as React from 'react';
import {
  AppWindow,
  BarChart3,
  Briefcase,
  Compass,
  FolderKanban,
  FolderOpen,
  Layers,
  LayoutGrid,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { cn } from '../lib/cn.js';
import { BrandLogo } from './BrandLogo.js';

const ICON_PRESETS: Record<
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
  'icon:projects': {
    Icon: FolderKanban,
    gradient: 'linear-gradient(155deg, #38bdf8 0%, #0284c7 52%, #1d4ed8 100%)',
  },
  'icon:files': {
    Icon: FolderOpen,
    gradient: 'linear-gradient(155deg, #60a5fa 0%, #0a5fd6 52%, #1e40af 100%)',
  },
  'icon:analytics': {
    Icon: BarChart3,
    gradient: 'linear-gradient(155deg, #34d399 0%, #10b981 52%, #047857 100%)',
  },
  'icon:operations': {
    Icon: Layers,
    gradient: 'linear-gradient(155deg, #fbbf24 0%, #f59e0b 52%, #d97706 100%)',
  },
  'icon:compass': {
    Icon: Compass,
    gradient: 'linear-gradient(155deg, #22d3ee 0%, #0891b2 52%, #0369a1 100%)',
  },
  'icon:briefcase': {
    Icon: Briefcase,
    gradient: 'linear-gradient(155deg, #818cf8 0%, #6366f1 52%, #4338ca 100%)',
  },
  'icon:shield': {
    Icon: ShieldCheck,
    gradient: 'linear-gradient(155deg, #2dd4bf 0%, #14b8a6 52%, #0f766e 100%)',
  },
  'icon:tools': {
    Icon: Wrench,
    gradient: 'linear-gradient(155deg, #a78bfa 0%, #8b5cf6 52%, #6d28d9 100%)',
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
  accentColor,
  className,
}) => {
  const [failedIcon, setFailedIcon] = React.useState<string | null>(null);
  const imgError = failedIcon === icon;
  const preset = ICON_PRESETS[icon];
  const isBrandIcon = icon === 'icon:brand';
  const isImageUrl = !preset && !isBrandIcon && (icon.startsWith('/') || icon.startsWith('http://') || icon.startsWith('https://'));
  const radius = fluid ? '22.5%' : Math.max(10, Math.round(size * 0.225));
  const glyphStyle: React.CSSProperties = fluid
    ? { width: '50%', height: '50%' }
    : { width: Math.max(16, Math.round(size * 0.5)), height: Math.max(16, Math.round(size * 0.5)) };
  const logoStyle: React.CSSProperties = fluid
    ? { width: '74%', height: '74%' }
    : { width: Math.max(20, Math.round(size * 0.74)), height: Math.max(20, Math.round(size * 0.74)) };

  if (isBrandIcon) {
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
        <BrandLogo className="relative z-10" style={logoStyle} />
      </div>
    );
  }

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
        background:
          preset?.gradient ??
          (accentColor
            ? `linear-gradient(155deg, ${accentColor}, #1e293b)`
            : 'linear-gradient(155deg, #3b82f6 0%, #1d4ed8 100%)'),
        boxShadow:
          'inset 0 1px 0.5px rgba(255,255,255,0.42), inset 0 -1.5px 3px rgba(0,0,0,0.28), 0 4px 12px rgba(0,0,0,0.28)',
      }}
      aria-hidden="true"
    >
      {/* Subtle macOS top-glass specular sheen */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[44%]"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 100%)',
        }}
      />

      {isImageUrl && !imgError ? (
        <img
          src={icon}
          alt={name}
          className="h-full w-full object-cover"
          loading="eager"
          onError={() => setFailedIcon(icon)}
        />
      ) : preset ? (
        <preset.Icon className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]" style={glyphStyle} />
      ) : (
        <AppWindow className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]" style={glyphStyle} />
      )}
    </div>
  );
};
