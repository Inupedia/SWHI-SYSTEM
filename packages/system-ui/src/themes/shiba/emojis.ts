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
import type { ThemeCoreEmoji } from '../types';

export const SHIBA_THEME_EMOJIS: Readonly<Record<ThemeCoreEmoji, string>> = {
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
};
