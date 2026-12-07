import * as React from 'react';
import {
  AppWindow,
  BarChart3,
  Briefcase,
  Compass,
  FolderKanban,
  Layers,
  LayoutGrid,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { cn } from '../lib/cn.js';

const ICON_PRESETS: Record<
  string,
  { Icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; gradient: string }
> = {
  'icon:launchpad': {
    Icon: LayoutGrid,
    gradient: 'linear-gradient(145deg, #3b82f6 0%, #6366f1 55%, #8b5cf6 100%)',
  },
  'icon:settings': {
    Icon: Settings,
    gradient: 'linear-gradient(145deg, #64748b 0%, #475569 55%, #334155 100%)',
  },
  'icon:terminal': {
    Icon: Terminal,
    gradient: 'linear-gradient(145deg, #1e293b 0%, #0f172a 100%)',
  },
  'icon:projects': {
    Icon: FolderKanban,
    gradient: 'linear-gradient(145deg, #0ea5e9 0%, #2563eb 100%)',
  },
  'icon:analytics': {
    Icon: BarChart3,
    gradient: 'linear-gradient(145deg, #10b981 0%, #059669 100%)',
  },
  'icon:operations': {
    Icon: Layers,
    gradient: 'linear-gradient(145deg, #f59e0b 0%, #d97706 100%)',
  },
  'icon:compass': {
    Icon: Compass,
    gradient: 'linear-gradient(145deg, #06b6d4 0%, #0284c7 100%)',
  },
  'icon:briefcase': {
    Icon: Briefcase,
    gradient: 'linear-gradient(145deg, #6366f1 0%, #4338ca 100%)',
  },
  'icon:shield': {
    Icon: ShieldCheck,
    gradient: 'linear-gradient(145deg, #14b8a6 0%, #0f766e 100%)',
  },
  'icon:tools': {
    Icon: Wrench,
    gradient: 'linear-gradient(145deg, #8b5cf6 0%, #6d28d9 100%)',
  },
  'icon:ai': {
    Icon: Sparkles,
    gradient: 'linear-gradient(145deg, #38bdf8 0%, #818cf8 55%, #c084fc 100%)',
  },
};

export interface AppIconProps {
  icon: string;
  name: string;
  size?: number;
  accentColor?: string;
  className?: string;
}

export const AppIcon: React.FC<AppIconProps> = ({
  icon,
  name,
  size = 48,
  accentColor,
  className,
}) => {
  const [imgError, setImgError] = React.useState(false);
  const preset = ICON_PRESETS[icon];
  const isImageUrl = !preset && (icon.startsWith('/') || icon.startsWith('http://') || icon.startsWith('https://'));
  const radius = Math.max(10, Math.round(size * 0.225));
  const glyphSize = Math.max(16, Math.round(size * 0.5));

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden text-white select-none',
        className
      )}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background:
          preset?.gradient ??
          (accentColor
            ? `linear-gradient(145deg, ${accentColor}, #1e293b)`
            : 'linear-gradient(145deg, #2563eb 0%, #1d4ed8 100%)'),
        boxShadow:
          'inset 0 1px 1px rgba(255,255,255,0.35), inset 0 -2px 4px rgba(0,0,0,0.25), 0 6px 14px rgba(0,0,0,0.28)',
      }}
      aria-hidden="true"
    >
      {isImageUrl && !imgError ? (
        <img
          src={icon}
          alt={name}
          className="h-full w-full object-cover"
          loading="eager"
          onError={() => setImgError(true)}
        />
      ) : preset ? (
        <preset.Icon className="drop-shadow-sm" style={{ width: glyphSize, height: glyphSize }} />
      ) : (
        <AppWindow className="drop-shadow-sm" style={{ width: glyphSize, height: glyphSize }} />
      )}
    </div>
  );
};
