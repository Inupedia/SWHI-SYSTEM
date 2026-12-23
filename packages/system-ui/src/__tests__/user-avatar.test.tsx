import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BOT_AVATAR,
  parseUserAvatarSpec,
  WATERLINE_PORTRAITS,
} from '@swhi/system-contracts';
import {
  AppShellIdentityFooter,
  AvatarGroup,
  BOT_CURATED_PRESETS,
  BOT_HEADWEAR_OPTIONS,
  generateRandomBotAvatar,
  getAvatarMonogram,
  getAvatarToneClass,
  UserAvatar,
} from '../index';

describe('UserAvatar & modular 2.5D Bot Avatar helpers', () => {
  it('renders each validated Waterline portrait at a distinct position', () => {
    const positions = WATERLINE_PORTRAITS.map((portrait) => {
      const avatar = parseUserAvatarSpec({ kind: 'waterline', version: 1, portrait });
      const html = renderToStaticMarkup(<UserAvatar avatar={avatar} displayName="林川" size="2xs" />);
      expect(html).toContain('data-avatar-kind="waterline"');
      expect(html).toContain('林川的头像');
      expect(html).toContain('background-position:');
      return html.split('background-position:')[1]?.split('"')[0];
    });
    expect(new Set(positions).size).toBe(8);
    expect(parseUserAvatarSpec({ kind: 'waterline', version: 1, portrait: 'unknown' })).toBeNull();
  });

  it('smoothly maps legacy pinecone specs into deterministic BotAvatarSpec', () => {
    const legacy = parseUserAvatarSpec({
      kind: 'pinecone',
      version: 1,
      background: 'mintGreen',
      skin: 'softPeach',
      tshirt: 'blue',
      expression: 'happy',
      hair: 'shortBuzz',
    });
    expect(legacy).not.toBeNull();
    expect(legacy?.kind).toBe('bot');
    if (legacy?.kind === 'bot') {
      expect(legacy.background).toBe('mint');
    }
  });

  it('derives crisp non-wrapping monograms and deterministic tone classes', () => {
    expect(getAvatarMonogram('林知夏')).toBe('林');
    expect(getAvatarMonogram('Alice Chen')).toBe('AC');
    expect(getAvatarMonogram('bob')).toBe('BO');
    expect(getAvatarMonogram('')).toBe('?');
    expect(getAvatarToneClass('user-1')).toBe(getAvatarToneClass('user-1'));
  });

  it('renders monogram fallback when avatar is absent or kind is monogram', () => {
    const html1 = renderToStaticMarkup(<UserAvatar displayName="张敏" seed="u-1" />);
    expect(html1).toContain('data-avatar-kind="monogram"');
    expect(html1).toContain('>张<');

    const html2 = renderToStaticMarkup(
      <UserAvatar avatar={{ kind: 'monogram' }} displayName="Alice Chen" seed="u-2" />
    );
    expect(html2).toContain('data-avatar-kind="monogram"');
    expect(html2).toContain('>AC<');
  });

  it('renders SSR-safe 2.5D Bot Avatar surface with interactivity tier metadata', () => {
    const staticHtml = renderToStaticMarkup(
      <UserAvatar avatar={DEFAULT_BOT_AVATAR} displayName="水工设总" presence="online" />
    );
    expect(staticHtml).toContain('data-avatar-kind="bot"');
    expect(staticHtml).toContain('data-bot-interactive="static"');
    expect(staticHtml).toContain('水工设总的头像');
    expect(staticHtml).toContain('data-presence="online"');

    const pageHtml = renderToStaticMarkup(
      <UserAvatar
        avatar={DEFAULT_BOT_AVATAR}
        displayName="水工设总"
        interactive="page"
      />
    );
    expect(pageHtml).toContain('data-bot-interactive="page"');
  });

  it('provides male/female/cute presets, animal headwear, randomizer, AvatarGroup, and hover-active AppShellIdentityFooter', () => {
    const nextMale = generateRandomBotAvatar(DEFAULT_BOT_AVATAR, 'male');
    expect(nextMale.kind).toBe('bot');
    expect(nextMale.version).toBe(1);

    expect(BOT_CURATED_PRESETS.some((p) => p.tag === 'male')).toBe(true);
    expect(BOT_CURATED_PRESETS.some((p) => p.tag === 'female')).toBe(true);
    expect(BOT_CURATED_PRESETS.some((p) => p.tag === 'cute')).toBe(true);
    expect(BOT_HEADWEAR_OPTIONS.some((h) => h.id === 'catEars')).toBe(true);
    expect(BOT_HEADWEAR_OPTIONS.some((h) => h.id === 'bearEars')).toBe(true);

    const groupHtml = renderToStaticMarkup(
      <AvatarGroup
        max={2}
        items={[
          { id: '1', displayName: '张敏', avatar: DEFAULT_BOT_AVATAR },
          { id: '2', displayName: '李明' },
          { id: '3', displayName: '王芳' },
        ]}
      />
    );
    expect(groupHtml).toContain('另外 1 位成员');
    expect(groupHtml).toContain('+1');

    const footerHtml = renderToStaticMarkup(
      <AppShellIdentityFooter
        user={{ id: 'u-1', displayName: '张敏', login: 'alice', avatar: DEFAULT_BOT_AVATAR }}
        collapsed={false}
      />
    );
    expect(footerHtml).toContain('data-avatar-kind="bot"');
    expect(footerHtml).toContain('data-bot-zone=""');
    expect(footerHtml).toContain('data-bot-interactive="hover"');
    expect(footerHtml).toContain('张敏');
  });
});
