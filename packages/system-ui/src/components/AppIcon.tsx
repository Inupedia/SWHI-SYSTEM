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
  MessageSquare,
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
    gradient: 'linear-gradient(175deg, #2b82e8 0%, #0a5fd6 58%, #1649b0 100%)',
  },
  'icon:spotlight': {
    Icon: Search,
    gradient: 'linear-gradient(175deg, #3898f2 0%, #0a5fd6 62%, #0a4aa6 100%)',
  },
  'icon:settings': {
    Icon: Settings,
    gradient: 'linear-gradient(175deg, #748398 0%, #526074 58%, #364152 100%)',
  },
  'icon:terminal': {
    Icon: Terminal,
    gradient: 'linear-gradient(175deg, #3b4759 0%, #242d3b 58%, #151b26 100%)',
  },
  'icon:projects': {
    Icon: FolderKanban,
    gradient: 'linear-gradient(175deg, #38bdf8 0%, #0284c7 58%, #1d4ed8 100%)',
  },
  'icon:files': {
    Icon: FolderOpen,
    gradient: 'linear-gradient(175deg, #60a5fa 0%, #0a5fd6 58%, #1e40af 100%)',
  },
  'icon:message': {
    Icon: MessageSquare,
    gradient: 'linear-gradient(175deg, #38bdf8 0%, #0ea5e9 58%, #0369a1 100%)',
  },
  'icon:analytics': {
    Icon: BarChart3,
    gradient: 'linear-gradient(175deg, #34d399 0%, #10b981 58%, #047857 100%)',
  },
  'icon:operations': {
    Icon: Layers,
    gradient: 'linear-gradient(175deg, #fbbf24 0%, #f59e0b 58%, #d97706 100%)',
  },
  'icon:compass': {
    Icon: Compass,
    gradient: 'linear-gradient(175deg, #22d3ee 0%, #0891b2 58%, #0369a1 100%)',
  },
  'icon:briefcase': {
    Icon: Briefcase,
    gradient: 'linear-gradient(175deg, #818cf8 0%, #6366f1 58%, #4338ca 100%)',
  },
  'icon:shield': {
    Icon: ShieldCheck,
    gradient: 'linear-gradient(175deg, #2dd4bf 0%, #14b8a6 58%, #0f766e 100%)',
  },
  'icon:tools': {
    Icon: Wrench,
    gradient: 'linear-gradient(175deg, #a78bfa 0%, #8b5cf6 58%, #6d28d9 100%)',
  },
  'icon:ai': {
    Icon: Sparkles,
    gradient: 'linear-gradient(175deg, #1b85c9 0%, #0a5fd6 54%, #3aa374 100%)',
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
            'inset 0 0.5px 0 rgba(255,255,255,0.8), inset 0 0 0 0.5px rgba(15,23,42,0.08), 0 4px 12px -3px rgba(15,23,42,0.22), 0 1px 2px rgba(15,23,42,0.1)',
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
            ? `linear-gradient(175deg, ${accentColor}, #1e293b)`
            : 'linear-gradient(175deg, #3b82f6 0%, #1d4ed8 100%)'),
        boxShadow:
          'inset 0 0.5px 0 rgba(255,255,255,0.34), inset 0 0 0 0.5px rgba(255,255,255,0.14), 0 4px 12px -3px rgba(15,23,42,0.24), 0 1px 2px rgba(15,23,42,0.14)',
      }}
      aria-hidden="true"
    >
      {/* Unified soft top-down ambient sheen (macOS 26 icon lighting without heavy 3D button bevel) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[34%]"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 100%)',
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
        <preset.Icon className="relative z-10 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.22)]" style={glyphStyle} />
      ) : (
        <AppWindow className="relative z-10 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.22)]" style={glyphStyle} />
      )}
    </div>
  );
};
