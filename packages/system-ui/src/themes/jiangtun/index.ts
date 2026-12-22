import type { ThemeVisualPack } from '../types';
import { JiangtunMascotRig, JiangtunAuthPeek, JiangtunSpotlightPeek } from './mascot-rig';
import { JIANGTUN_SCENE_ANCHORS, JiangtunSceneWallpaper } from './scene-wallpaper';
import {
  JiangtunWindowChromeSkin,
  JiangtunTrafficLight,
  JiangtunDockChrome,
  JiangtunSpotlightAura,
  JiangtunWidgetFrame,
  JiangtunMenubarEmblem,
  JiangtunClickParticle,
} from './window-chrome-skin';
import { JiangtunEmojiGlyph } from './emojis';

export const JIANGTUN_THEME_PACK: ThemeVisualPack = {
  id: 'jiangtun',
  anchors: JIANGTUN_SCENE_ANCHORS,
  MascotRig: JiangtunMascotRig,
  SpotlightPeek: JiangtunSpotlightPeek,
  AuthPeek: JiangtunAuthPeek,
  SceneWallpaper: JiangtunSceneWallpaper,
  WindowChromeSkin: JiangtunWindowChromeSkin,
  TrafficLight: JiangtunTrafficLight,
  DockChrome: JiangtunDockChrome,
  SpotlightAura: JiangtunSpotlightAura,
  WidgetFrame: JiangtunWidgetFrame,
  MenubarEmblem: JiangtunMenubarEmblem,
  ClickParticle: JiangtunClickParticle,
  EmojiGlyph: JiangtunEmojiGlyph,
};
