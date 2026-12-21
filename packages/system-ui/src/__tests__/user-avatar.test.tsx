import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PINECONE_AVATAR, parseUserAvatarSpec, WATERLINE_PORTRAITS } from '@swhi/system-contracts';
import {
  AppShellIdentityFooter,
  AvatarGroup,
  generateRandomPineconeAvatar,
  getAvatarMonogram,
  getAvatarToneClass,
  getPineconeAvatarDataUrl,
  PINECONE_CURATED_PRESETS,
  UserAvatar,
} from '../index';

describe('UserAvatar & Pinecone avatar helpers', () => {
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

  it('renders isolated SVG data URL image for Pinecone avatars and memoizes output', () => {
    const urlA = getPineconeAvatarDataUrl(DEFAULT_PINECONE_AVATAR);
    const urlB = getPineconeAvatarDataUrl({ ...DEFAULT_PINECONE_AVATAR });
    expect(urlA).toBe(urlB);
    expect(urlA.startsWith('data:image/svg+xml;base64,')).toBe(true);

    const html = renderToStaticMarkup(
      <UserAvatar avatar={DEFAULT_PINECONE_AVATAR} displayName="水工设总" presence="online" />
    );
    expect(html).toContain('data-avatar-kind="pinecone"');
    expect(html).toContain(`src="${urlA}"`);
    expect(html).toContain('alt="水工设总的头像"');
    expect(html).toContain('data-presence="online"');
  });

  it('generates valid random Pinecone configs, renders AvatarGroup, and wires AppShellIdentityFooter', () => {
    const next = generateRandomPineconeAvatar(DEFAULT_PINECONE_AVATAR);
    expect(next.kind).toBe('pinecone');
    expect(next.version).toBe(1);
    expect(PINECONE_CURATED_PRESETS.length).toBeGreaterThanOrEqual(6);

    const groupHtml = renderToStaticMarkup(
      <AvatarGroup
        max={2}
        items={[
          { id: '1', displayName: '张敏', avatar: DEFAULT_PINECONE_AVATAR },
          { id: '2', displayName: '李明' },
          { id: '3', displayName: '王芳' },
        ]}
      />
    );
    expect(groupHtml).toContain('另外 1 位成员');
    expect(groupHtml).toContain('+1');

    const footerHtml = renderToStaticMarkup(
      <AppShellIdentityFooter
        user={{ id: 'u-1', displayName: '张敏', login: 'alice', avatar: DEFAULT_PINECONE_AVATAR }}
        collapsed={false}
      />
    );
    expect(footerHtml).toContain('data-avatar-kind="pinecone"');
    expect(footerHtml).toContain('张敏');
  });
});
