import type {
  BotBackHair,
  BotFrontHair,
  BotHeadwear,
} from '@swhi/system-contracts';

export const BOT_FACE_ASSET_URL = new URL('./assets/face.webp', import.meta.url).href;

export const BOT_BACK_HAIR_ASSETS: Record<BotBackHair, string> = {
  bob: new URL('./assets/back-bob.webp', import.meta.url).href,
  shortNeat: new URL('./assets/back-shortNeat.webp', import.meta.url).href,
  shortFluffy: new URL('./assets/back-shortFluffy.webp', import.meta.url).href,
  buzzCrop: new URL('./assets/back-buzzCrop.webp', import.meta.url).href,
  wavyMedium: new URL('./assets/back-wavyMedium.webp', import.meta.url).href,
  shoulder: new URL('./assets/back-shoulder.webp', import.meta.url).href,
  ponytail: new URL('./assets/back-ponytail.webp', import.meta.url).href,
  twinBuns: new URL('./assets/back-twinBuns.webp', import.meta.url).href,
};

export const BOT_FRONT_HAIR_ASSETS: Record<BotFrontHair, string> = {
  straightBob: new URL('./assets/front-straightBob.webp', import.meta.url).href,
  centerPart: new URL('./assets/front-centerPart.webp', import.meta.url).href,
  airyBangs: new URL('./assets/front-airyBangs.webp', import.meta.url).href,
  sideSweep: new URL('./assets/front-sideSweep.webp', import.meta.url).href,
  commaBangs: new URL('./assets/front-commaBangs.webp', import.meta.url).href,
  shortFringe: new URL('./assets/front-shortFringe.webp', import.meta.url).href,
  sweptBack: new URL('./assets/front-sweptBack.webp', import.meta.url).href,
  ahoge: new URL('./assets/front-ahoge.webp', import.meta.url).href,
};

export const BOT_HEADWEAR_ASSETS: Record<Exclude<BotHeadwear, 'none'>, string> = {
  hardHat: new URL('./assets/headwear-hardHat.webp', import.meta.url).href,
  cap: new URL('./assets/headwear-cap.webp', import.meta.url).href,
  beanie: new URL('./assets/headwear-beanie.webp', import.meta.url).href,
  beret: new URL('./assets/headwear-beret.webp', import.meta.url).href,
  headphones: new URL('./assets/headwear-headphones.webp', import.meta.url).href,
  catEars: new URL('./assets/headwear-catEars.webp', import.meta.url).href,
  bearEars: new URL('./assets/headwear-bearEars.webp', import.meta.url).href,
  waterClip: new URL('./assets/headwear-waterClip.webp', import.meta.url).href,
  ribbon: new URL('./assets/headwear-ribbon.webp', import.meta.url).href,
};
