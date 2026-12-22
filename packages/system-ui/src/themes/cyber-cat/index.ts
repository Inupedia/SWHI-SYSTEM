import type { ThemeVisualPack } from '../types';
import { CyberCatMascotRig, CyberCatSpotlightPeek, CyberCatAuthPeek } from './mascot-rig';
import { CYBER_CAT_SCENE_ANCHORS, CyberCatSceneWallpaper } from './scene-wallpaper';
import {
  CyberCatWindowChromeSkin,
  CyberCatTrafficLight,
  CyberCatDockChrome,
  CyberCatSpotlightAura,
  CyberCatWidgetFrame,
  CyberCatMenubarEmblem,
  CyberCatClickParticle,
} from './window-chrome-skin';
import { CyberCatEmojiGlyph } from './emojis';

export const CYBER_CAT_THEME_PACK: ThemeVisualPack = {
  id: 'cyber-cat',
  anchors: CYBER_CAT_SCENE_ANCHORS,
  MascotRig: CyberCatMascotRig,
  SpotlightPeek: CyberCatSpotlightPeek,
  AuthPeek: CyberCatAuthPeek,
  SceneWallpaper: CyberCatSceneWallpaper,
  WindowChromeSkin: CyberCatWindowChromeSkin,
  TrafficLight: CyberCatTrafficLight,
  DockChrome: CyberCatDockChrome,
  SpotlightAura: CyberCatSpotlightAura,
  WidgetFrame: CyberCatWidgetFrame,
  MenubarEmblem: CyberCatMenubarEmblem,
  ClickParticle: CyberCatClickParticle,
  EmojiGlyph: CyberCatEmojiGlyph,
};
