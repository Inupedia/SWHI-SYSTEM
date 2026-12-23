import * as React from 'react';
import type { ThemeSceneWallpaperProps } from '../types';

/**
 * Infinitely sharp pure-SVG macOS 26 (Tahoe / Liquid Glass) wallpaper for the native `default` theme.
 * Crafted as monumental overlapping sculpted liquid-glass ribbons with inter-plane depth shadows,
 * optical refraction bands, and razor-sharp rim specular highlights across Day (light) and Night (dark) modes.
 * Uses React.useId()-scoped SVG defs so simultaneous Desktop + Settings previews never collide.
 */
export const DefaultWallpaperSvg: React.FC<ThemeSceneWallpaperProps> = ({
  resolvedTheme,
  parallaxX = 0,
  parallaxY = 0,
  reduceMotion = false,
  compact = false,
}) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const isDark = resolvedTheme === 'dark';
  const canMove = !reduceMotion && !compact;

  const p1x = canMove ? (-parallaxX * 5).toFixed(2) : '0';
  const p1y = canMove ? (-parallaxY * 3).toFixed(2) : '0';
  const p2x = canMove ? (-parallaxX * 10).toFixed(2) : '0';
  const p2y = canMove ? (-parallaxY * 6).toFixed(2) : '0';
  const p3x = canMove ? (-parallaxX * 16).toFixed(2) : '0';
  const p3y = canMove ? (-parallaxY * 9).toFixed(2) : '0';
  const p4x = canMove ? (-parallaxX * 22).toFixed(2) : '0';
  const p4y = canMove ? (-parallaxY * 12).toFixed(2) : '0';

  const opacityTransition = reduceMotion ? 'opacity 180ms ease' : 'opacity 420ms ease';
  const moveTransition = reduceMotion
    ? 'none'
    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';

  return (
    <div
      data-slot="native-svg-wallpaper"
      data-theme-wallpaper="default"
      className="relative size-full overflow-hidden"
    >
      {/* ===================== DAY (LIGHT) — TAHOE LIQUID GLASS RIBBONS ===================== */}
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full select-none"
        style={{ opacity: isDark ? 0 : 1, transition: opacityTransition }}
      >
        <defs>
          {/* Bright glacial Tahoe sky guaranteeing razor-sharp dark MenuBar contrast */}
          <linearGradient id={`${uid}-d-bg`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d8eeff" />
            <stop offset="30%" stopColor="#eaf5ff" />
            <stop offset="62%" stopColor="#f5f8ff" />
            <stop offset="100%" stopColor="#d2e7ff" />
          </linearGradient>

          {/* Warm champagne sunlight bloom upper-right */}
          <radialGradient id={`${uid}-d-sun`} cx="74%" cy="22%" r="54%">
            <stop offset="0%" stopColor="#fff6e8" stopOpacity="0.95" />
            <stop offset="42%" stopColor="#ffe7d6" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0" />
          </radialGradient>

          {/* Cool glacial cyan atmospheric wash left */}
          <radialGradient id={`${uid}-d-mist`} cx="18%" cy="32%" r="48%">
            <stop offset="0%" stopColor="#a5d8ff" stopOpacity="0.42" />
            <stop offset="60%" stopColor="#bae6fd" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0" />
          </radialGradient>

          {/* Ribbon 1 (Far upper glass arch) */}
          <linearGradient id={`${uid}-d-r1`} x1="10%" y1="15%" x2="92%" y2="85%">
            <stop offset="0%" stopColor="#a5dbff" stopOpacity="0.72" />
            <stop offset="45%" stopColor="#60b6ff" stopOpacity="0.80" />
            <stop offset="82%" stopColor="#3b82f6" stopOpacity="0.86" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.92" />
          </linearGradient>

          {/* Ribbon 2 (Luminous aqua-cerulean prism wing) */}
          <linearGradient id={`${uid}-d-r2`} x1="0%" y1="80%" x2="95%" y2="18%">
            <stop offset="0%" stopColor="#1e6ef0" stopOpacity="0.88" />
            <stop offset="38%" stopColor="#269df5" stopOpacity="0.90" />
            <stop offset="72%" stopColor="#5eead4" stopOpacity="0.68" />
            <stop offset="92%" stopColor="#e0f7ff" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#fff3e2" stopOpacity="0.94" />
          </linearGradient>

          {/* Ribbon 3 (Central sweeping sculptural cobalt-sky sheet) */}
          <linearGradient id={`${uid}-d-r3`} x1="6%" y1="90%" x2="94%" y2="25%">
            <stop offset="0%" stopColor="#0844b8" />
            <stop offset="34%" stopColor="#1268e6" />
            <stop offset="66%" stopColor="#2ea3f8" />
            <stop offset="88%" stopColor="#7dd3fc" />
            <stop offset="100%" stopColor="#dbeafe" />
          </linearGradient>

          {/* Ribbon 4 (Translucent iris-pearl caustic lens sweeping across center) */}
          <linearGradient id={`${uid}-d-r4`} x1="15%" y1="20%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.74" />
            <stop offset="36%" stopColor="#bae6fd" stopOpacity="0.46" />
            <stop offset="68%" stopColor="#818cf8" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.18" />
          </linearGradient>

          {/* Ribbon 5 (Deep royal sapphire foreground base anchoring frosted Dock) */}
          <linearGradient id={`${uid}-d-r5`} x1="0%" y1="30%" x2="100%" y2="95%">
            <stop offset="0%" stopColor="#073aa6" />
            <stop offset="44%" stopColor="#0a58cc" />
            <stop offset="78%" stopColor="#1746b8" />
            <stop offset="100%" stopColor="#082d7a" />
          </linearGradient>

          {/* Specular optical rim strokes */}
          <linearGradient id={`${uid}-d-edge-warm`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.12" />
            <stop offset="40%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="78%" stopColor="#fff1db" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.35" />
          </linearGradient>
          <linearGradient id={`${uid}-d-edge-ice`} x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.25" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#93c5fd" stopOpacity="0.22" />
          </linearGradient>

          {/* Architectural soft inter-layer glass shadows (userSpaceOnUse prevents clipping artifacts) */}
          <filter id={`${uid}-d-sh`} x="-100" y="-100" width="2120" height="1280" filterUnits="userSpaceOnUse">
            <feGaussianBlur stdDeviation="24" />
          </filter>
          <filter id={`${uid}-d-bloom`} x="-100" y="-100" width="2120" height="1280" filterUnits="userSpaceOnUse">
            <feGaussianBlur stdDeviation="44" />
          </filter>
        </defs>

        <rect width="1920" height="1080" fill={`url(#${uid}-d-bg)`} />
        <rect width="1920" height="1080" fill={`url(#${uid}-d-mist)`} />
        <rect width="1920" height="1080" fill={`url(#${uid}-d-sun)`} />

        {/* Plane 1: Distant luminous glass swell */}
        <g style={{ transform: `translate3d(${p1x}px, ${p1y}px, 0)`, transition: moveTransition }}>
          <ellipse cx="1460" cy="360" rx="580" ry="260" fill="#60a5fa" opacity="0.20" filter={`url(#${uid}-d-bloom)`} />
          <path
            d="M -120 455 C 280 390, 680 280, 1140 315 C 1520 345, 1780 185, 2060 120 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-d-r1)`}
          />
          <path
            d="M -120 455 C 280 390, 680 280, 1140 315 C 1520 345, 1780 185, 2060 120"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.62"
            strokeWidth="2"
          />
        </g>

        {/* Plane 2: Diagonal iridescent glass wing sweeping bottom-left to top-right */}
        <g style={{ transform: `translate3d(${p2x}px, ${p2y}px, 0)`, transition: moveTransition }}>
          {/* Soft depth shadow cast on Plane 1 */}
          <path
            d="M -120 675 C 320 555, 760 550, 1190 415 C 1530 308, 1765 180, 2060 225 L 2060 1160 L -120 1160 Z"
            fill="#0b3b99"
            opacity="0.16"
            transform="translate(0, 18)"
            filter={`url(#${uid}-d-sh)`}
          />
          <path
            d="M -120 675 C 320 555, 760 550, 1190 415 C 1530 308, 1765 180, 2060 225 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-d-r2)`}
          />
          <path
            d="M -120 675 C 320 555, 760 550, 1190 415 C 1530 308, 1765 180, 2060 225"
            fill="none"
            stroke={`url(#${uid}-d-edge-warm)`}
            strokeWidth="2.8"
          />
        </g>

        {/* Plane 3: Hero sculpted Liquid Glass arch + optical prism veil */}
        <g style={{ transform: `translate3d(${p3x}px, ${p3y}px, 0)`, transition: moveTransition }}>
          {/* Cast shadow */}
          <path
            d="M -120 805 C 290 660, 740 705, 1220 555 C 1595 438, 1825 480, 2060 390 L 2060 1160 L -120 1160 Z"
            fill="#062c80"
            opacity="0.22"
            transform="translate(0, 22)"
            filter={`url(#${uid}-d-sh)`}
          />
          <path
            d="M -120 805 C 290 660, 740 705, 1220 555 C 1595 438, 1825 480, 2060 390 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-d-r3)`}
          />
          {/* Translucent folded prism lens catching diagonal daylight */}
          <path
            d="M 180 1120 C 560 805, 970 670, 1420 495 C 1695 388, 1890 360, 2060 325 L 2060 725 C 1760 755, 1410 735, 1020 870 C 675 990, 420 1075, 180 1120 Z"
            fill={`url(#${uid}-d-r4)`}
          />
          <path
            d="M -120 805 C 290 660, 740 705, 1220 555 C 1595 438, 1825 480, 2060 390"
            fill="none"
            stroke={`url(#${uid}-d-edge-ice)`}
            strokeWidth="2.4"
          />
        </g>

        {/* Plane 4: Deep cobalt foreground glass fold anchoring the frosted Dock */}
        <g style={{ transform: `translate3d(${p4x}px, ${p4y}px, 0)`, transition: moveTransition }}>
          <path
            d="M -120 945 C 330 825, 790 800, 1295 855 C 1625 892, 1850 770, 2060 690 L 2060 1160 L -120 1160 Z"
            fill="#041e5e"
            opacity="0.28"
            transform="translate(0, 16)"
            filter={`url(#${uid}-d-sh)`}
          />
          <path
            d="M -120 945 C 330 825, 790 800, 1295 855 C 1625 892, 1850 770, 2060 690 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-d-r5)`}
          />
          <path
            d="M -120 945 C 330 825, 790 800, 1295 855 C 1625 892, 1850 770, 2060 690"
            fill="none"
            stroke="#bae6fd"
            strokeOpacity="0.62"
            strokeWidth="2.2"
          />
          {/* Subtle caustic reflection pooling beneath the Dock */}
          <ellipse cx="960" cy="1055" rx="640" ry="125" fill="#38bdf8" opacity="0.20" filter={`url(#${uid}-d-bloom)`} />
        </g>
      </svg>

      {/* ===================== NIGHT (DARK) — TAHOE NOCTURNE LIQUID GLASS ===================== */}
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full select-none"
        style={{ opacity: isDark ? 1 : 0, transition: opacityTransition }}
      >
        <defs>
          {/* Deep obsidian Tahoe night sky guaranteeing razor-sharp white MenuBar contrast */}
          <linearGradient id={`${uid}-n-bg`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#03060f" />
            <stop offset="38%" stopColor="#060f23" />
            <stop offset="72%" stopColor="#0a1836" />
            <stop offset="100%" stopColor="#050b1c" />
          </linearGradient>

          {/* Soft nocturnal aurora glow upper-right */}
          <radialGradient id={`${uid}-n-aurora`} cx="74%" cy="26%" r="52%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
            <stop offset="44%" stopColor="#6366f1" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#03060f" stopOpacity="0" />
          </radialGradient>

          {/* Ribbon 1 (Far twilight indigo glass arch) */}
          <linearGradient id={`${uid}-n-r1`} x1="10%" y1="15%" x2="92%" y2="85%">
            <stop offset="0%" stopColor="#0b1b42" stopOpacity="0.88" />
            <stop offset="48%" stopColor="#162d6b" stopOpacity="0.90" />
            <stop offset="85%" stopColor="#2a2a72" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#1b1b4d" stopOpacity="0.96" />
          </linearGradient>

          {/* Ribbon 2 (Luminous sapphire-cyan nocturnal prism wing) */}
          <linearGradient id={`${uid}-n-r2`} x1="0%" y1="80%" x2="95%" y2="18%">
            <stop offset="0%" stopColor="#0a2052" />
            <stop offset="36%" stopColor="#133d91" />
            <stop offset="68%" stopColor="#2563eb" />
            <stop offset="88%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>

          {/* Ribbon 3 (Central midnight cobalt sculpted arch) */}
          <linearGradient id={`${uid}-n-r3`} x1="6%" y1="90%" x2="94%" y2="25%">
            <stop offset="0%" stopColor="#05112c" />
            <stop offset="36%" stopColor="#0c2a6b" />
            <stop offset="68%" stopColor="#1d4ed8" />
            <stop offset="90%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>

          {/* Ribbon 4 (Translucent moonlit cyan-amethyst optical veil) */}
          <linearGradient id={`${uid}-n-r4`} x1="15%" y1="20%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.34" />
            <stop offset="38%" stopColor="#38bdf8" stopOpacity="0.22" />
            <stop offset="72%" stopColor="#818cf8" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.08" />
          </linearGradient>

          {/* Ribbon 5 (Obsidian sapphire foreground fold anchoring dark Dock) */}
          <linearGradient id={`${uid}-n-r5`} x1="0%" y1="30%" x2="100%" y2="95%">
            <stop offset="0%" stopColor="#040b1d" />
            <stop offset="44%" stopColor="#0a1f4f" />
            <stop offset="78%" stopColor="#161b47" />
            <stop offset="100%" stopColor="#050917" />
          </linearGradient>

          {/* Nocturnal luminous optical bevel strokes */}
          <linearGradient id={`${uid}-n-edge-glow`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.10" />
            <stop offset="42%" stopColor="#7dd3fc" stopOpacity="0.72" />
            <stop offset="76%" stopColor="#c4b5fd" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id={`${uid}-n-edge-cyan`} x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.16" />
            <stop offset="50%" stopColor="#93c5fd" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.26" />
          </linearGradient>

          <filter id={`${uid}-n-sh`} x="-100" y="-100" width="2120" height="1280" filterUnits="userSpaceOnUse">
            <feGaussianBlur stdDeviation="28" />
          </filter>
          <filter id={`${uid}-n-bloom`} x="-100" y="-100" width="2120" height="1280" filterUnits="userSpaceOnUse">
            <feGaussianBlur stdDeviation="48" />
          </filter>
        </defs>

        <rect width="1920" height="1080" fill={`url(#${uid}-n-bg)`} />
        <rect width="1920" height="1080" fill={`url(#${uid}-n-aurora)`} />

        {/* Plane 1 */}
        <g style={{ transform: `translate3d(${p1x}px, ${p1y}px, 0)`, transition: moveTransition }}>
          <ellipse cx="1460" cy="360" rx="580" ry="260" fill="#2563eb" opacity="0.20" filter={`url(#${uid}-n-bloom)`} />
          <path
            d="M -120 455 C 280 390, 680 280, 1140 315 C 1520 345, 1780 185, 2060 120 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-n-r1)`}
          />
          <path
            d="M -120 455 C 280 390, 680 280, 1140 315 C 1520 345, 1780 185, 2060 120"
            fill="none"
            stroke="#60a5fa"
            strokeOpacity="0.34"
            strokeWidth="1.8"
          />
        </g>

        {/* Plane 2 */}
        <g style={{ transform: `translate3d(${p2x}px, ${p2y}px, 0)`, transition: moveTransition }}>
          <path
            d="M -120 675 C 320 555, 760 550, 1190 415 C 1530 308, 1765 180, 2060 225 L 2060 1160 L -120 1160 Z"
            fill="#020617"
            opacity="0.52"
            transform="translate(0, 22)"
            filter={`url(#${uid}-n-sh)`}
          />
          <path
            d="M -120 675 C 320 555, 760 550, 1190 415 C 1530 308, 1765 180, 2060 225 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-n-r2)`}
          />
          <path
            d="M -120 675 C 320 555, 760 550, 1190 415 C 1530 308, 1765 180, 2060 225"
            fill="none"
            stroke={`url(#${uid}-n-edge-glow)`}
            strokeWidth="2.6"
          />
        </g>

        {/* Plane 3 */}
        <g style={{ transform: `translate3d(${p3x}px, ${p3y}px, 0)`, transition: moveTransition }}>
          <path
            d="M -120 805 C 290 660, 740 705, 1220 555 C 1595 438, 1825 480, 2060 390 L 2060 1160 L -120 1160 Z"
            fill="#020617"
            opacity="0.58"
            transform="translate(0, 24)"
            filter={`url(#${uid}-n-sh)`}
          />
          <path
            d="M -120 805 C 290 660, 740 705, 1220 555 C 1595 438, 1825 480, 2060 390 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-n-r3)`}
          />
          <path
            d="M 180 1120 C 560 805, 970 670, 1420 495 C 1695 388, 1890 360, 2060 325 L 2060 725 C 1760 755, 1410 735, 1020 870 C 675 990, 420 1075, 180 1120 Z"
            fill={`url(#${uid}-n-r4)`}
          />
          <path
            d="M -120 805 C 290 660, 740 705, 1220 555 C 1595 438, 1825 480, 2060 390"
            fill="none"
            stroke={`url(#${uid}-n-edge-cyan)`}
            strokeWidth="2.2"
          />
        </g>

        {/* Plane 4 */}
        <g style={{ transform: `translate3d(${p4x}px, ${p4y}px, 0)`, transition: moveTransition }}>
          <path
            d="M -120 945 C 330 825, 790 800, 1295 855 C 1625 892, 1850 770, 2060 690 L 2060 1160 L -120 1160 Z"
            fill="#01040d"
            opacity="0.65"
            transform="translate(0, 18)"
            filter={`url(#${uid}-n-sh)`}
          />
          <path
            d="M -120 945 C 330 825, 790 800, 1295 855 C 1625 892, 1850 770, 2060 690 L 2060 1160 L -120 1160 Z"
            fill={`url(#${uid}-n-r5)`}
          />
          <path
            d="M -120 945 C 330 825, 790 800, 1295 855 C 1625 892, 1850 770, 2060 690"
            fill="none"
            stroke="#60a5fa"
            strokeOpacity="0.48"
            strokeWidth="2"
          />
          <ellipse cx="960" cy="1055" rx="640" ry="125" fill="#2563eb" opacity="0.20" filter={`url(#${uid}-n-bloom)`} />
        </g>
      </svg>
    </div>
  );
};
