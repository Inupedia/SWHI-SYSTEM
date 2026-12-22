import type { ThemeVisualPack } from '../types';
import { KoiMascotRig, KoiSpotlightPeek, KoiAuthPeek } from './mascot-rig';
import { KOI_SCENE_ANCHORS, KoiSceneWallpaper } from './scene-wallpaper';
import {
  KoiWindowChromeSkin, KoiTrafficLight, KoiDockChrome, KoiSpotlightAura,
  KoiWidgetFrame, KoiMenubarEmblem, KoiClickParticle,
} from './window-chrome-skin';
import { KoiEmojiGlyph } from './emojis';

export const KOI_THEME_PACK: ThemeVisualPack = {
  id: 'koi',
  anchors: KOI_SCENE_ANCHORS,
  MascotRig: KoiMascotRig,
  SpotlightPeek: KoiSpotlightPeek,
  AuthPeek: KoiAuthPeek,
  SceneWallpaper: KoiSceneWallpaper,
  WindowChromeSkin: KoiWindowChromeSkin,
  TrafficLight: KoiTrafficLight,
  DockChrome: KoiDockChrome,
  SpotlightAura: KoiSpotlightAura,
  WidgetFrame: KoiWidgetFrame,
  MenubarEmblem: KoiMenubarEmblem,
  ClickParticle: KoiClickParticle,
  EmojiGlyph: KoiEmojiGlyph,
};
