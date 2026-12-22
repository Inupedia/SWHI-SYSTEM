import wallpaperDay from '../../assets/themes/cyber-cat/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/cyber-cat/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/cyber-cat/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/cyber-cat/wallpapers/night-preview.webp';
import petIdle from '../../assets/themes/cyber-cat/pet/pet-idle.webp';
import petWalk1 from '../../assets/themes/cyber-cat/pet/pet-walk-1.webp';
import petWalk2 from '../../assets/themes/cyber-cat/pet/pet-walk-2.webp';
import petSit from '../../assets/themes/cyber-cat/pet/pet-sit.webp';
import petHappy from '../../assets/themes/cyber-cat/pet/pet-happy.webp';
import petSleep from '../../assets/themes/cyber-cat/pet/pet-sleep.webp';
import petDragged from '../../assets/themes/cyber-cat/pet/pet-dragged.webp';
import petInteract from '../../assets/themes/cyber-cat/pet/pet-interact.webp';
import spotlightPeek from '../../assets/themes/cyber-cat/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/cyber-cat/shell/auth-idle.webp';
import authCover from '../../assets/themes/cyber-cat/shell/auth-cover.webp';
import authPeek from '../../assets/themes/cyber-cat/shell/auth-peek.webp';
import authHappy from '../../assets/themes/cyber-cat/shell/auth-happy.webp';
import authConfused from '../../assets/themes/cyber-cat/shell/auth-confused.webp';
import windowEarLeft from '../../assets/themes/cyber-cat/shell/window-ear-left.webp';
import windowEarRight from '../../assets/themes/cyber-cat/shell/window-ear-right.webp';
import menubarEmblem from '../../assets/themes/cyber-cat/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/cyber-cat/shell/click-particle.webp';
import emojiThumbsUp from '../../assets/themes/cyber-cat/emojis/thumbs-up.webp';
import emojiOkHand from '../../assets/themes/cyber-cat/emojis/ok-hand.webp';
import emojiClap from '../../assets/themes/cyber-cat/emojis/clap.webp';
import emojiRaisedHands from '../../assets/themes/cyber-cat/emojis/raised-hands.webp';
import emojiHandshake from '../../assets/themes/cyber-cat/emojis/handshake.webp';
import emojiFoldedHands from '../../assets/themes/cyber-cat/emojis/folded-hands.webp';
import emojiBlushSmile from '../../assets/themes/cyber-cat/emojis/blush-smile.webp';
import emojiOpenLaugh from '../../assets/themes/cyber-cat/emojis/open-laugh.webp';
import emojiBigGrin from '../../assets/themes/cyber-cat/emojis/big-grin.webp';
import emojiThinking from '../../assets/themes/cyber-cat/emojis/thinking.webp';
import emojiSweatSmile from '../../assets/themes/cyber-cat/emojis/sweat-smile.webp';
import emojiPartyHorn from '../../assets/themes/cyber-cat/emojis/party-horn.webp';
import emojiLightbulb from '../../assets/themes/cyber-cat/emojis/lightbulb.webp';
import emojiPushpin from '../../assets/themes/cyber-cat/emojis/pushpin.webp';
import emojiCheckBadge from '../../assets/themes/cyber-cat/emojis/check-badge.webp';
import emojiFlexMuscle from '../../assets/themes/cyber-cat/emojis/flex-muscle.webp';
import emojiTeaCup from '../../assets/themes/cyber-cat/emojis/tea-cup.webp';
import emojiConfettiPopper from '../../assets/themes/cyber-cat/emojis/confetti-popper.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const CYBER_CAT_SCENE_ANCHORS = [
  { id: 'charge-pad', label: '充能矩阵', xPct: 0.19, yPct: 0.77, actionLabel: '超频充能' },
  { id: 'signal-tower', label: '全息信号塔', xPct: 0.52, yPct: 0.61, actionLabel: '扫频脉冲' },
  { id: 'holo-city', label: '霓虹天际线', xPct: 0.81, yPct: 0.62, actionLabel: '链路巡检' },
] as const satisfies readonly SceneAnchorDefinition[];

export const CYBER_CAT_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'cyber-cat',
  anchors: CYBER_CAT_SCENE_ANCHORS,
  accentRgb: '34, 211, 238',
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
