import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_BOT_AVATAR } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import {
  createInitialAvatarEditorState,
  pushAvatarDraft,
  redoAvatarDraft,
  switchAvatarMode,
  undoAvatarDraft,
  updateBotField,
} from './avatar-editor-state';
import { AccountSettingsTab } from './AccountSettingsTab';

describe('Avatar editor history state & AccountSettingsTab avatar integration', () => {
  it('restores the selected Waterline portrait across editing modes and history', () => {
    const saved = { kind: 'waterline', version: 1, portrait: 'spring' } as const;
    let state = createInitialAvatarEditorState(saved);
    state = pushAvatarDraft(state, { ...saved, portrait: 'tide' });
    expect(undoAvatarDraft(state).present).toEqual(saved);
    state = redoAvatarDraft(undoAvatarDraft(state));
    state = switchAvatarMode(state, 'bot');
    state = switchAvatarMode(state, 'monogram');
    expect(switchAvatarMode(state, 'waterline').present).toEqual({ ...saved, portrait: 'tide' });
  });

  it('supports undo, redo, modular field updates, and remembers 2.5D Bot draft across mode toggles', () => {
    let state = createInitialAvatarEditorState(null);
    expect(state.present).toEqual({ kind: 'monogram' });

    state = switchAvatarMode(state, 'bot');
    expect(state.present).toEqual(DEFAULT_BOT_AVATAR);

    state = updateBotField(state, 'backHair', 'ponytail');
    state = updateBotField(state, 'headwear', 'catEars');
    state = updateBotField(state, 'accessory', 'whiskers');
    expect(state.present).toMatchObject({
      kind: 'bot',
      backHair: 'ponytail',
      headwear: 'catEars',
      accessory: 'whiskers',
    });

    // Switch to monogram and back: remembers customized Bot draft
    state = switchAvatarMode(state, 'monogram');
    expect(state.present).toEqual({ kind: 'monogram' });
    state = switchAvatarMode(state, 'bot');
    expect(state.present).toMatchObject({
      kind: 'bot',
      backHair: 'ponytail',
      headwear: 'catEars',
      accessory: 'whiskers',
    });

    // Undo / redo traverse history cleanly
    state = undoAvatarDraft(state);
    expect(state.present).toEqual({ kind: 'monogram' });
    state = redoAvatarDraft(state);
    expect(state.present).toMatchObject({ kind: 'bot', backHair: 'ponytail', headwear: 'catEars' });

    // No-op push does not pollute history
    const pastLen = state.past.length;
    state = pushAvatarDraft(state, state.present);
    expect(state.past.length).toBe(pastLen);
  });

  it('renders 2.5D Bot avatar and hover-zone edit trigger in AccountSettingsTab', () => {
    const html = renderToStaticMarkup(
      <AccountSettingsTab
        session={{
          status: 'authenticated',
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            login: 'alice',
            displayName: '张敏',
            roles: ['employee'],
            status: 'active',
            avatar: DEFAULT_BOT_AVATAR,
            avatarRevision: 2,
          },
          expiresAt: '2027-01-01T00:00:00.000Z',
          lockedAt: null,
          csrfToken: 'csrf-1234567890abcdef',
          serverTime: '2026-12-21T10:00:00.000Z',
          timezone: 'Asia/Shanghai',
        }}
        onLock={() => {}}
        onLogout={() => {}}
        onUpdateAvatar={async () => {}}
      />
    );

    expect(html).toContain('data-avatar-kind="bot"');
    expect(html).toContain('data-bot-zone=""');
    expect(html).toContain('data-testid="account-edit-avatar-btn"');
    expect(html).toContain('更换头像');
    expect(html).toContain('2.5D 形象');
  });
});
