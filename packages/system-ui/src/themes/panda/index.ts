import type { ThemeVisualPack } from '../types';
import { PandaMascotRig, PandaSpotlightPeek, PandaAuthPeek } from './mascot-rig';
import { PANDA_SCENE_ANCHORS, PandaSceneWallpaper } from './scene-wallpaper';
import { PandaWindowChromeSkin, PandaTrafficLight, PandaDockChrome, PandaSpotlightAura, PandaWidgetFrame, PandaMenubarEmblem, PandaClickParticle } from './window-chrome-skin';
import { PandaEmojiGlyph } from './emojis';

export const PANDA_THEME_PACK: ThemeVisualPack = {
  id: 'panda',
  anchors: PANDA_SCENE_ANCHORS,
  MascotRig: PandaMascotRig,
  SpotlightPeek: PandaSpotlightPeek,
  AuthPeek: PandaAuthPeek,
  SceneWallpaper: PandaSceneWallpaper,
  WindowChromeSkin: PandaWindowChromeSkin,
  TrafficLight: PandaTrafficLight,
  DockChrome: PandaDockChrome,
  SpotlightAura: PandaSpotlightAura,
  WidgetFrame: PandaWidgetFrame,
  MenubarEmblem: PandaMenubarEmblem,
  ClickParticle: PandaClickParticle,
  EmojiGlyph: PandaEmojiGlyph,
};
