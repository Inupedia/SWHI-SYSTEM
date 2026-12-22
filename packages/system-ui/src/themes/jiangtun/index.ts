import wallpaperDay from '../../assets/themes/jiangtun/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/jiangtun/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/jiangtun/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/jiangtun/wallpapers/night-preview.webp';
import petIdle from '../../assets/themes/jiangtun/pet/pet-idle.webp';
import petWalk1 from '../../assets/themes/jiangtun/pet/pet-walk-1.webp';
import petWalk2 from '../../assets/themes/jiangtun/pet/pet-walk-2.webp';
import petSit from '../../assets/themes/jiangtun/pet/pet-sit.webp';
import petHappy from '../../assets/themes/jiangtun/pet/pet-happy.webp';
import petSleep from '../../assets/themes/jiangtun/pet/pet-sleep.webp';
import petDragged from '../../assets/themes/jiangtun/pet/pet-dragged.webp';
import petInteract from '../../assets/themes/jiangtun/pet/pet-interact.webp';
import spotlightPeek from '../../assets/themes/jiangtun/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/jiangtun/shell/auth-idle.webp';
import authCover from '../../assets/themes/jiangtun/shell/auth-cover.webp';
import authPeek from '../../assets/themes/jiangtun/shell/auth-peek.webp';
import authHappy from '../../assets/themes/jiangtun/shell/auth-happy.webp';
import authConfused from '../../assets/themes/jiangtun/shell/auth-confused.webp';
import windowEarLeft from '../../assets/themes/jiangtun/shell/window-ear-left.webp';
import windowEarRight from '../../assets/themes/jiangtun/shell/window-ear-right.webp';
import menubarEmblem from '../../assets/themes/jiangtun/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/jiangtun/shell/click-particle.webp';
import emojiThumbsUp from '../../assets/themes/jiangtun/emojis/thumbs-up.webp';
import emojiOkHand from '../../assets/themes/jiangtun/emojis/ok-hand.webp';
import emojiClap from '../../assets/themes/jiangtun/emojis/clap.webp';
import emojiRaisedHands from '../../assets/themes/jiangtun/emojis/raised-hands.webp';
import emojiHandshake from '../../assets/themes/jiangtun/emojis/handshake.webp';
import emojiFoldedHands from '../../assets/themes/jiangtun/emojis/folded-hands.webp';
import emojiBlushSmile from '../../assets/themes/jiangtun/emojis/blush-smile.webp';
import emojiOpenLaugh from '../../assets/themes/jiangtun/emojis/open-laugh.webp';
import emojiBigGrin from '../../assets/themes/jiangtun/emojis/big-grin.webp';
import emojiThinking from '../../assets/themes/jiangtun/emojis/thinking.webp';
import emojiSweatSmile from '../../assets/themes/jiangtun/emojis/sweat-smile.webp';
import emojiPartyHorn from '../../assets/themes/jiangtun/emojis/party-horn.webp';
import emojiLightbulb from '../../assets/themes/jiangtun/emojis/lightbulb.webp';
import emojiPushpin from '../../assets/themes/jiangtun/emojis/pushpin.webp';
import emojiCheckBadge from '../../assets/themes/jiangtun/emojis/check-badge.webp';
import emojiFlexMuscle from '../../assets/themes/jiangtun/emojis/flex-muscle.webp';
import emojiTeaCup from '../../assets/themes/jiangtun/emojis/tea-cup.webp';
import emojiConfettiPopper from '../../assets/themes/jiangtun/emojis/confetti-popper.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const JIANGTUN_SCENE_ANCHORS = [
  { id: 'river-wave', label: '碧波江面', xPct: 0.17, yPct: 0.68, actionLabel: '跃浪激花' },
  { id: 'lighthouse', label: '观江灯塔', xPct: 0.53, yPct: 0.54, actionLabel: '巡航灯塔' },
  { id: 'hydro-buoy', label: '水文浮标', xPct: 0.82, yPct: 0.65, actionLabel: '遥测水位' },
] as const satisfies readonly SceneAnchorDefinition[];

export const JIANGTUN_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'jiangtun',
  anchors: JIANGTUN_SCENE_ANCHORS,
  accentRgb: '3, 105, 161',
  wallpapers: {
    day: wallpaperDay,
    night: wallpaperNight,
    dayPreview: wallpaperDayPreview,
    nightPreview: wallpaperNightPreview,
  },
  pet: {
    idle: petIdle,
    walk1: petWalk1,
    walk2: petWalk2,
    sit: petSit,
    happy: petHappy,
    sleep: petSleep,
    dragged: petDragged,
    interact: petInteract,
  },
  shell: {
    spotlightPeek,
    authIdle,
    authCover,
    authPeek,
    authHappy,
    authConfused,
    windowEarLeft,
    windowEarRight,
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
