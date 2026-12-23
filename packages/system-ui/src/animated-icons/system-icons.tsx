import * as React from 'react';
import type { Variants } from 'motion/react';
import * as m from 'motion/react-m';
import {
  useAnimatedIcon,
  type AnimatedIconHandle,
  type AnimatedIconProps,
} from './base';

const BELL_VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: {
    rotate: [0, -14, 12, -8, 5, 0],
    transition: { duration: 0.55, ease: 'easeInOut' },
  },
};

export const BellAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function BellAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="bell">
        <m.g
          variants={BELL_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 3px' }}
        >
          <path d="M10.268 21a2 2 0 0 0 3.464 0" />
          <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
        </m.g>
      </svg>
    );
  }
);

const SEARCH_VARIANTS: Variants = {
  normal: { x: 0, y: 0, rotate: 0 },
  animate: {
    x: [0, 0, -1.5, 0],
    y: [0, -1.8, 0, 0],
    rotate: [0, -8, 4, 0],
    transition: { duration: 0.5, ease: 'easeInOut' },
  },
};

export const SearchAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function SearchAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="search">
        <m.g
          variants={SEARCH_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '11px 11px' }}
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </m.g>
      </svg>
    );
  }
);

const SETTINGS_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    transition: { type: 'spring', stiffness: 260, damping: 22 },
  },
  animate: {
    rotate: 180,
    transition: { type: 'spring', stiffness: 220, damping: 20 },
  },
};

export const SettingsAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function SettingsAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="settings">
        <m.g
          variants={SETTINGS_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        >
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </m.g>
      </svg>
    );
  }
);

const SLIDER_SPRING = { type: 'spring' as const, stiffness: 320, damping: 24 };

export const SlidersHorizontalAnimatedIcon = React.forwardRef<
  AnimatedIconHandle,
  AnimatedIconProps
>(function SlidersHorizontalAnimatedIcon(props, ref) {
  const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
  return (
    <svg ref={svgRef} {...svgProps} data-animated-icon="sliders-horizontal">
      <line x1="21" x2="14" y1="4" y2="4" />
      <line x1="10" x2="3" y1="4" y2="4" />
      <line x1="21" x2="12" y1="12" y2="12" />
      <line x1="8" x2="3" y1="12" y2="12" />
      <line x1="21" x2="16" y1="20" y2="20" />
      <line x1="12" x2="3" y1="20" y2="20" />
      <m.line
        x1="14"
        x2="14"
        y1="2"
        y2="6"
        initial="normal"
        animate={controls}
        variants={{
          normal: { x: 0, transition: SLIDER_SPRING },
          animate: { x: -3, transition: SLIDER_SPRING },
        }}
      />
      <m.line
        x1="8"
        x2="8"
        y1="10"
        y2="14"
        initial="normal"
        animate={controls}
        variants={{
          normal: { x: 0, transition: SLIDER_SPRING },
          animate: { x: 4, transition: SLIDER_SPRING },
        }}
      />
      <m.line
        x1="16"
        x2="16"
        y1="18"
        y2="22"
        initial="normal"
        animate={controls}
        variants={{
          normal: { x: 0, transition: SLIDER_SPRING },
          animate: { x: -3.5, transition: SLIDER_SPRING },
        }}
      />
    </svg>
  );
});

const SPARKLE_MAIN_VARIANTS: Variants = {
  normal: { scale: 1, rotate: 0 },
  animate: {
    scale: [1, 1.12, 0.96, 1],
    rotate: [0, 8, -4, 0],
    transition: { duration: 0.52, ease: 'easeInOut' },
  },
};

const SPARKLE_TINY_VARIANTS: Variants = {
  normal: { opacity: 1, scale: 1 },
  animate: {
    opacity: [1, 0.25, 1],
    scale: [1, 0.72, 1.15, 1],
    transition: { duration: 0.48, delay: 0.08, ease: 'easeInOut' },
  },
};

export const SparklesAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function SparklesAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="sparkles">
        <m.path
          d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"
          variants={SPARKLE_MAIN_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        />
        <m.g
          variants={SPARKLE_TINY_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '20px 4px' }}
        >
          <path d="M20 3v4" />
          <path d="M22 5h-4" />
        </m.g>
        <m.g
          variants={SPARKLE_TINY_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '4px 19px' }}
        >
          <path d="M4 17v2" />
          <path d="M5 18H3" />
        </m.g>
      </svg>
    );
  }
);

const SUN_RAYS = [
  'M12 2v2',
  'm19.07 4.93-1.41 1.41',
  'M20 12h2',
  'm17.66 17.66 1.41 1.41',
  'M12 20v2',
  'm6.34 17.66-1.41 1.41',
  'M2 12h2',
  'm4.93 4.93 1.41 1.41',
] as const;

export const SunAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function SunAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="sun">
        <circle cx="12" cy="12" r="4" />
        {SUN_RAYS.map((d, index) => (
          <m.path
            key={d}
            d={d}
            initial="normal"
            animate={controls}
            variants={{
              normal: { opacity: 1 },
              animate: {
                opacity: [0.35, 1],
                transition: { duration: 0.28, delay: index * 0.04, ease: 'easeOut' },
              },
            }}
          />
        ))}
      </svg>
    );
  }
);

const MOON_VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: {
    rotate: [0, -14, 10, -5, 0],
    transition: { duration: 0.55, ease: 'easeInOut' },
  },
};

export const MoonAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function MoonAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="moon">
        <m.path
          d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"
          variants={MOON_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        />
      </svg>
    );
  }
);

const LOCK_SHACKLE_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: {
    y: [0, -2, 0],
    transition: { duration: 0.36, ease: 'easeInOut' },
  },
};

const LOCK_BODY_VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: {
    rotate: [0, -4, 3, 0],
    transition: { duration: 0.42, ease: 'easeInOut' },
  },
};

export const LockAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function LockAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="lock">
        <m.g
          variants={LOCK_BODY_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 15px' }}
        >
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
          <m.path
            d="M7 11V7a5 5 0 0 1 10 0v4"
            variants={LOCK_SHACKLE_VARIANTS}
            initial="normal"
            animate={controls}
          />
        </m.g>
      </svg>
    );
  }
);

const REFRESH_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    transition: { type: 'spring', stiffness: 260, damping: 24 },
  },
  animate: {
    rotate: 180,
    transition: { type: 'spring', stiffness: 240, damping: 20 },
  },
};

export const RefreshCwAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function RefreshCwAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="refresh-cw">
        <m.g
          variants={REFRESH_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        >
          <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
          <path d="M8 16H3v5" />
        </m.g>
      </svg>
    );
  }
);

const GRID_RECTS = [
  { x: 3, y: 3, origin: '6.5px 6.5px', delay: 0 },
  { x: 14, y: 3, origin: '17.5px 6.5px', delay: 0.04 },
  { x: 14, y: 14, origin: '17.5px 17.5px', delay: 0.08 },
  { x: 3, y: 14, origin: '6.5px 17.5px', delay: 0.12 },
] as const;

export const LayoutGridAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function LayoutGridAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="layout-grid">
        {GRID_RECTS.map((rect) => (
          <m.rect
            key={`${rect.x}-${rect.y}`}
            width="7"
            height="7"
            x={rect.x}
            y={rect.y}
            rx="1"
            initial="normal"
            animate={controls}
            style={{ transformOrigin: rect.origin }}
            variants={{
              normal: { scale: 1 },
              animate: {
                scale: [1, 0.84, 1.06, 1],
                transition: { duration: 0.36, delay: rect.delay, ease: 'easeInOut' },
              },
            }}
          />
        ))}
      </svg>
    );
  }
);
