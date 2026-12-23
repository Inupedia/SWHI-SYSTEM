import * as React from 'react';
import type { Variants } from 'motion/react';
import * as m from 'motion/react-m';
import {
  useAnimatedIcon,
  type AnimatedIconHandle,
  type AnimatedIconProps,
} from './base';

const SEND_VARIANTS: Variants = {
  normal: { x: 0, y: 0, scale: 1 },
  animate: {
    x: [0, 2.5, 0],
    y: [0, -2.5, 0],
    scale: [1, 1.04, 1],
    transition: { duration: 0.42, ease: 'easeInOut' },
  },
};

export const SendAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function SendAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="send">
        <m.g
          variants={SEND_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        >
          <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
          <path d="m21.854 2.147-10.94 10.939" />
        </m.g>
      </svg>
    );
  }
);

const SMILE_FACE_VARIANTS: Variants = {
  normal: { scale: 1, rotate: 0 },
  animate: {
    scale: [1, 1.1, 0.98, 1],
    rotate: [0, -6, 6, 0],
    transition: { duration: 0.48, ease: 'easeInOut' },
  },
};

const SMILE_MOUTH_VARIANTS: Variants = {
  normal: { scale: 1 },
  animate: {
    scale: [1, 1.16, 1],
    transition: { duration: 0.42, ease: 'easeInOut' },
  },
};

export const SmileAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function SmileAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="smile">
        <m.g
          variants={SMILE_FACE_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        >
          <circle cx="12" cy="12" r="10" />
          <m.path
            d="M8 14s1.5 2 4 2 4-2 4-2"
            variants={SMILE_MOUTH_VARIANTS}
            initial="normal"
            animate={controls}
            style={{ transformOrigin: '12px 15px' }}
          />
          <line x1="9" x2="9.01" y1="9" y2="9" />
          <line x1="15" x2="15.01" y1="9" y2="9" />
        </m.g>
      </svg>
    );
  }
);

const PAPERCLIP_VARIANTS: Variants = {
  normal: { pathLength: 1, rotate: 0 },
  animate: {
    rotate: [0, -10, 6, 0],
    transition: { duration: 0.44, ease: 'easeInOut' },
  },
};

export const PaperclipAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function PaperclipAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="paperclip">
        <m.path
          d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
          variants={PAPERCLIP_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 12px' }}
        />
      </svg>
    );
  }
);

const AT_PATH_VARIANTS: Variants = {
  normal: { pathLength: 1, opacity: 1 },
  animate: {
    pathLength: [0.25, 1],
    opacity: [0.5, 1],
    transition: { duration: 0.44, ease: 'easeOut' },
  },
};

export const AtSignAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function AtSignAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="at-sign">
        <circle cx="12" cy="12" r="4" />
        <m.path
          d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"
          variants={AT_PATH_VARIANTS}
          initial="normal"
          animate={controls}
        />
      </svg>
    );
  }
);

const CHECK_PATH_VARIANTS: Variants = {
  normal: { pathLength: 1, opacity: 1 },
  animate: {
    pathLength: [0, 1],
    opacity: [0.4, 1],
    transition: { duration: 0.36, ease: 'easeOut' },
  },
};

export const CheckSquareAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function CheckSquareAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="check-square">
        <path d="M21 10.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.5" />
        <m.path
          d="m9 11 3 3L22 4"
          variants={CHECK_PATH_VARIANTS}
          initial="normal"
          animate={controls}
        />
      </svg>
    );
  }
);

const THUMBS_UP_VARIANTS: Variants = {
  normal: { rotate: 0, y: 0 },
  animate: {
    rotate: [0, -16, 6, 0],
    y: [0, -2, 0],
    transition: { duration: 0.46, ease: 'easeInOut' },
  },
};

export const ThumbsUpAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function ThumbsUpAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="thumbs-up">
        <m.g
          variants={THUMBS_UP_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '7px 18px' }}
        >
          <path d="M7 10v12" />
          <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
        </m.g>
      </svg>
    );
  }
);

const UPLOAD_ARROW_VARIANTS: Variants = {
  normal: {
    y: 0,
    transition: { type: 'spring', stiffness: 320, damping: 22 },
  },
  animate: {
    y: -2.2,
    transition: { type: 'spring', stiffness: 320, damping: 18 },
  },
};

export const UploadAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function UploadAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="upload">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <m.g variants={UPLOAD_ARROW_VARIANTS} initial="normal" animate={controls}>
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" x2="12" y1="3" y2="15" />
        </m.g>
      </svg>
    );
  }
);

const DOWNLOAD_ARROW_VARIANTS: Variants = {
  normal: {
    y: 0,
    transition: { type: 'spring', stiffness: 320, damping: 22 },
  },
  animate: {
    y: 2.2,
    transition: { type: 'spring', stiffness: 320, damping: 18 },
  },
};

export const DownloadAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function DownloadAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="download">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <m.g variants={DOWNLOAD_ARROW_VARIANTS} initial="normal" animate={controls}>
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" x2="12" y1="15" y2="3" />
        </m.g>
      </svg>
    );
  }
);

const FOLDER_PLUS_MARK_VARIANTS: Variants = {
  normal: {
    scale: 1,
    rotate: 0,
    transition: { type: 'spring', stiffness: 320, damping: 22 },
  },
  animate: {
    scale: [1, 1.18, 1],
    rotate: 90,
    transition: { duration: 0.36, ease: 'easeInOut' },
  },
};

export const FolderPlusAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function FolderPlusAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="folder-plus">
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
        <m.g
          variants={FOLDER_PLUS_MARK_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '12px 13px' }}
        >
          <path d="M12 10v6" />
          <path d="M9 13h6" />
        </m.g>
      </svg>
    );
  }
);

const TRASH_LID_VARIANTS: Variants = {
  normal: {
    y: 0,
    rotate: 0,
    transition: { type: 'spring', stiffness: 320, damping: 22 },
  },
  animate: {
    y: -1.4,
    rotate: -8,
    transition: { type: 'spring', stiffness: 320, damping: 18 },
  },
};

export const TrashAnimatedIcon = React.forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  function TrashAnimatedIcon(props, ref) {
    const { svgRef, controls, svgProps } = useAnimatedIcon(ref, props);
    return (
      <svg ref={svgRef} {...svgProps} data-animated-icon="trash">
        <m.g
          variants={TRASH_LID_VARIANTS}
          initial="normal"
          animate={controls}
          style={{ transformOrigin: '6px 6px' }}
        >
          <path d="M3 6h18" />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </m.g>
        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
        <line x1="10" x2="10" y1="11" y2="17" />
        <line x1="14" x2="14" y1="11" y2="17" />
      </svg>
    );
  }
);
