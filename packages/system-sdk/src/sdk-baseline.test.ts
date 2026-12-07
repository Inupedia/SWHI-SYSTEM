import { describe, expect, it } from 'vitest';
import { RPC_PROTOCOL, RPC_VERSION, WorkspaceSdkError } from './index.js';

describe('@swhi/system-sdk (T03 framework-agnostic)', () => {
  it('exports protocol constants and typed errors without React/Core', () => {
    expect(RPC_PROTOCOL).toBe('swhi.workspace');
    expect(RPC_VERSION).toBe(1);
    const err = new WorkspaceSdkError('CAPABILITY_DENIED', 'denied');
    expect(err.code).toBe('CAPABILITY_DENIED');
  });
});
