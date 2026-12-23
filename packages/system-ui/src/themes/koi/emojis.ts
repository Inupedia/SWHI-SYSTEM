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
import type { ThemeCoreEmoji } from '../types';

export const KOI_THEME_EMOJIS: Readonly<Record<ThemeCoreEmoji, string>> = {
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
