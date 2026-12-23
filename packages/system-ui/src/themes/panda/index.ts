import wallpaperDay from '../../assets/themes/panda/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/panda/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/panda/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/panda/wallpapers/night-preview.webp';
import spotlightPeek from '../../assets/themes/panda/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/panda/shell/auth-idle.webp';
import authCover from '../../assets/themes/panda/shell/auth-cover.webp';
import authPeek from '../../assets/themes/panda/shell/auth-peek.webp';
import authHappy from '../../assets/themes/panda/shell/auth-happy.webp';
import authConfused from '../../assets/themes/panda/shell/auth-confused.webp';
import menubarEmblem from '../../assets/themes/panda/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/panda/shell/click-particle.webp';
import emojiThumbsUp from '../../assets/themes/panda/emojis/thumbs-up.webp';
import emojiOkHand from '../../assets/themes/panda/emojis/ok-hand.webp';
import emojiClap from '../../assets/themes/panda/emojis/clap.webp';
import emojiRaisedHands from '../../assets/themes/panda/emojis/raised-hands.webp';
import emojiHandshake from '../../assets/themes/panda/emojis/handshake.webp';
import emojiFoldedHands from '../../assets/themes/panda/emojis/folded-hands.webp';
import emojiBlushSmile from '../../assets/themes/panda/emojis/blush-smile.webp';
import emojiOpenLaugh from '../../assets/themes/panda/emojis/open-laugh.webp';
import emojiBigGrin from '../../assets/themes/panda/emojis/big-grin.webp';
import emojiThinking from '../../assets/themes/panda/emojis/thinking.webp';
import emojiSweatSmile from '../../assets/themes/panda/emojis/sweat-smile.webp';
import emojiPartyHorn from '../../assets/themes/panda/emojis/party-horn.webp';
import emojiLightbulb from '../../assets/themes/panda/emojis/lightbulb.webp';
import emojiPushpin from '../../assets/themes/panda/emojis/pushpin.webp';
import emojiCheckBadge from '../../assets/themes/panda/emojis/check-badge.webp';
import emojiFlexMuscle from '../../assets/themes/panda/emojis/flex-muscle.webp';
import emojiTeaCup from '../../assets/themes/panda/emojis/tea-cup.webp';
import emojiConfettiPopper from '../../assets/themes/panda/emojis/confetti-popper.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const PANDA_SCENE_ANCHORS = [
  { id: 'bamboo-grove', label: '翠竹林', xPct: 0.12, yPct: 0.60, actionLabel: '摇竹落露' },
  { id: 'tea-stone', label: '青石茶席', xPct: 0.74, yPct: 0.79, actionLabel: '青石品茶' },
  { id: 'bamboo-shoot', label: '嫩竹笋', xPct: 0.87, yPct: 0.73, actionLabel: '轻触竹笋' },
] as const satisfies readonly SceneAnchorDefinition[];

export const PANDA_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'panda',
  anchors: PANDA_SCENE_ANCHORS,
  accentRgb: '21, 122, 84',
  wallpapers: {
    day: wallpaperDay,
    night: wallpaperNight,
    dayPreview: wallpaperDayPreview,
    nightPreview: wallpaperNightPreview,
  },
  shell: {
    spotlightPeek,
    authIdle,
    authCover,
    authPeek,
    authHappy,
    authConfused,
    menubarEmblem,
    clickParticle,
  },
  emojis: {
    '👍': emojiThumbsUp,
    '👌': emojiOkHand,
    '👏': emojiClap,
    '🙌': emojiRaisedHands,
    '🤝': emojiHandshake,
    '🙏': emojiFoldedHands,
    '😊': emojiBlushSmile,
    '😄': emojiOpenLaugh,
    '😁': emojiBigGrin,
    '🤔': emojiThinking,
    '😅': emojiSweatSmile,
    '🥳': emojiPartyHorn,
    '💡': emojiLightbulb,
    '📌': emojiPushpin,
    '✅': emojiCheckBadge,
    '💪': emojiFlexMuscle,
    '☕': emojiTeaCup,
    '🎉': emojiConfettiPopper,
  },
});
