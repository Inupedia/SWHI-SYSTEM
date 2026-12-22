import wallpaperDay from '../../assets/themes/shiba/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/shiba/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/shiba/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/shiba/wallpapers/night-preview.webp';
import petIdle from '../../assets/themes/shiba/pet/pet-idle.webp';
import petWalk1 from '../../assets/themes/shiba/pet/pet-walk-1.webp';
import petWalk2 from '../../assets/themes/shiba/pet/pet-walk-2.webp';
import petSit from '../../assets/themes/shiba/pet/pet-sit.webp';
import petHappy from '../../assets/themes/shiba/pet/pet-happy.webp';
import petSleep from '../../assets/themes/shiba/pet/pet-sleep.webp';
import petDragged from '../../assets/themes/shiba/pet/pet-dragged.webp';
import petInteract from '../../assets/themes/shiba/pet/pet-interact.webp';
import spotlightPeek from '../../assets/themes/shiba/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/shiba/shell/auth-idle.webp';
import authCover from '../../assets/themes/shiba/shell/auth-cover.webp';
import authPeek from '../../assets/themes/shiba/shell/auth-peek.webp';
import authHappy from '../../assets/themes/shiba/shell/auth-happy.webp';
import authConfused from '../../assets/themes/shiba/shell/auth-confused.webp';
import windowEarLeft from '../../assets/themes/shiba/shell/window-ear-left.webp';
import windowEarRight from '../../assets/themes/shiba/shell/window-ear-right.webp';
import menubarEmblem from '../../assets/themes/shiba/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/shiba/shell/click-particle.webp';
import emojiThumbsUp from '../../assets/themes/shiba/emojis/thumbs-up.webp';
import emojiOkHand from '../../assets/themes/shiba/emojis/ok-hand.webp';
import emojiClap from '../../assets/themes/shiba/emojis/clap.webp';
import emojiRaisedHands from '../../assets/themes/shiba/emojis/raised-hands.webp';
import emojiHandshake from '../../assets/themes/shiba/emojis/handshake.webp';
import emojiFoldedHands from '../../assets/themes/shiba/emojis/folded-hands.webp';
import emojiBlushSmile from '../../assets/themes/shiba/emojis/blush-smile.webp';
import emojiOpenLaugh from '../../assets/themes/shiba/emojis/open-laugh.webp';
import emojiBigGrin from '../../assets/themes/shiba/emojis/big-grin.webp';
import emojiThinking from '../../assets/themes/shiba/emojis/thinking.webp';
import emojiSweatSmile from '../../assets/themes/shiba/emojis/sweat-smile.webp';
import emojiPartyHorn from '../../assets/themes/shiba/emojis/party-horn.webp';
import emojiLightbulb from '../../assets/themes/shiba/emojis/lightbulb.webp';
import emojiPushpin from '../../assets/themes/shiba/emojis/pushpin.webp';
import emojiCheckBadge from '../../assets/themes/shiba/emojis/check-badge.webp';
import emojiFlexMuscle from '../../assets/themes/shiba/emojis/flex-muscle.webp';
import emojiTeaCup from '../../assets/themes/shiba/emojis/tea-cup.webp';
import emojiConfettiPopper from '../../assets/themes/shiba/emojis/confetti-popper.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const SHIBA_SCENE_ANCHORS = [
  { id: 'frisbee', label: '庭院飞盘', xPct: 0.19, yPct: 0.76, actionLabel: '叼起飞盘' },
  { id: 'dandelion', label: '向阳花丛', xPct: 0.48, yPct: 0.71, actionLabel: '吹散蒲公英' },
  { id: 'doghouse', label: '红顶小屋', xPct: 0.80, yPct: 0.64, actionLabel: '回窝摇尾巴' },
] as const satisfies readonly SceneAnchorDefinition[];

export const SHIBA_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'shiba',
  anchors: SHIBA_SCENE_ANCHORS,
  accentRgb: '217, 119, 6',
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
