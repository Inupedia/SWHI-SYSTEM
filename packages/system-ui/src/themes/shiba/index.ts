import type { ThemeVisualPack } from '../types';
import { ShibaMascotRig, ShibaSpotlightPeek, ShibaAuthPeek } from './mascot-rig';
import { SHIBA_SCENE_ANCHORS, ShibaSceneWallpaper } from './scene-wallpaper';
import {
  ShibaWindowChromeSkin,
  ShibaTrafficLight,
  ShibaDockChrome,
  ShibaSpotlightAura,
  ShibaWidgetFrame,
  ShibaMenubarEmblem,
  ShibaClickParticle,
} from './window-chrome-skin';
import { ShibaEmojiGlyph } from './emojis';

export const SHIBA_THEME_PACK: ThemeVisualPack = {
  id: 'shiba',
  anchors: SHIBA_SCENE_ANCHORS,
  MascotRig: ShibaMascotRig,
  SpotlightPeek: ShibaSpotlightPeek,
  AuthPeek: ShibaAuthPeek,
  SceneWallpaper: ShibaSceneWallpaper,
  WindowChromeSkin: ShibaWindowChromeSkin,
  TrafficLight: ShibaTrafficLight,
  DockChrome: ShibaDockChrome,
  SpotlightAura: ShibaSpotlightAura,
  WidgetFrame: ShibaWidgetFrame,
  MenubarEmblem: ShibaMenubarEmblem,
  ClickParticle: ShibaClickParticle,
  EmojiGlyph: ShibaEmojiGlyph,
};
