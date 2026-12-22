import wallpaperDay from '../../assets/themes/koi/wallpapers/day.webp';
import wallpaperNight from '../../assets/themes/koi/wallpapers/night.webp';
import wallpaperDayPreview from '../../assets/themes/koi/wallpapers/day-preview.webp';
import wallpaperNightPreview from '../../assets/themes/koi/wallpapers/night-preview.webp';
import petIdle from '../../assets/themes/koi/pet/pet-idle.webp';
import petWalk1 from '../../assets/themes/koi/pet/pet-walk-1.webp';
import petWalk2 from '../../assets/themes/koi/pet/pet-walk-2.webp';
import petSit from '../../assets/themes/koi/pet/pet-sit.webp';
import petHappy from '../../assets/themes/koi/pet/pet-happy.webp';
import petSleep from '../../assets/themes/koi/pet/pet-sleep.webp';
import petDragged from '../../assets/themes/koi/pet/pet-dragged.webp';
import petInteract from '../../assets/themes/koi/pet/pet-interact.webp';
import spotlightPeek from '../../assets/themes/koi/shell/spotlight-peek.webp';
import authIdle from '../../assets/themes/koi/shell/auth-idle.webp';
import authCover from '../../assets/themes/koi/shell/auth-cover.webp';
import authPeek from '../../assets/themes/koi/shell/auth-peek.webp';
import authHappy from '../../assets/themes/koi/shell/auth-happy.webp';
import authConfused from '../../assets/themes/koi/shell/auth-confused.webp';
import windowEarLeft from '../../assets/themes/koi/shell/window-ear-left.webp';
import windowEarRight from '../../assets/themes/koi/shell/window-ear-right.webp';
import menubarEmblem from '../../assets/themes/koi/shell/menubar-emblem.webp';
import clickParticle from '../../assets/themes/koi/shell/click-particle.webp';
import emojiThumbsUp from '../../assets/themes/koi/emojis/thumbs-up.webp';
import emojiOkHand from '../../assets/themes/koi/emojis/ok-hand.webp';
import emojiClap from '../../assets/themes/koi/emojis/clap.webp';
import emojiRaisedHands from '../../assets/themes/koi/emojis/raised-hands.webp';
import emojiHandshake from '../../assets/themes/koi/emojis/handshake.webp';
import emojiFoldedHands from '../../assets/themes/koi/emojis/folded-hands.webp';
import emojiBlushSmile from '../../assets/themes/koi/emojis/blush-smile.webp';
import emojiOpenLaugh from '../../assets/themes/koi/emojis/open-laugh.webp';
import emojiBigGrin from '../../assets/themes/koi/emojis/big-grin.webp';
import emojiThinking from '../../assets/themes/koi/emojis/thinking.webp';
import emojiSweatSmile from '../../assets/themes/koi/emojis/sweat-smile.webp';
import emojiPartyHorn from '../../assets/themes/koi/emojis/party-horn.webp';
import emojiLightbulb from '../../assets/themes/koi/emojis/lightbulb.webp';
import emojiPushpin from '../../assets/themes/koi/emojis/pushpin.webp';
import emojiCheckBadge from '../../assets/themes/koi/emojis/check-badge.webp';
import emojiFlexMuscle from '../../assets/themes/koi/emojis/flex-muscle.webp';
import emojiTeaCup from '../../assets/themes/koi/emojis/tea-cup.webp';
import emojiConfettiPopper from '../../assets/themes/koi/emojis/confetti-popper.webp';
import { createRasterThemePack } from '../raster-pack';
import type { SceneAnchorDefinition, ThemeVisualPack } from '../types';

export const KOI_SCENE_ANCHORS = [
  { id: 'lotus-pond', label: '翠荷莲池', xPct: 0.18, yPct: 0.66, actionLabel: '戏荷荡漪' },
  { id: 'river-lantern', label: '朱砂荷灯', xPct: 0.53, yPct: 0.70, actionLabel: '点亮河灯' },
  { id: 'jade-bridge', label: '白玉拱桥', xPct: 0.82, yPct: 0.64, actionLabel: '鱼跃龙门' },
] as const satisfies readonly SceneAnchorDefinition[];

export const KOI_THEME_PACK: ThemeVisualPack = createRasterThemePack({
  id: 'koi',
  anchors: KOI_SCENE_ANCHORS,
  accentRgb: '217, 68, 54',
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
