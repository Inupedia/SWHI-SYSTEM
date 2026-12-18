import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { isTrustedSingleHopProxy } from './app.js';

describe('isTrustedSingleHopProxy', () => {
  it('trusts only hop 0 from loopback or RFC1918 private reverse-proxy peers', () => {
    expect(isTrustedSingleHopProxy('127.0.0.1', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('::1', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('::ffff:127.0.0.1', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('172.18.0.8', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('::ffff:172.18.0.8', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('10.0.0.10', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('192.168.1.2', 0)).toBe(true);

    // Reject second hop (prevents client-spoofed left-hand X-Forwarded-For values)
    expect(isTrustedSingleHopProxy('172.18.0.8', 1)).toBe(false);
    expect(isTrustedSingleHopProxy('10.0.0.55', 1)).toBe(false);
    expect(isTrustedSingleHopProxy('127.0.0.1', 1)).toBe(false);

    // Reject non-private direct peers (fail closed)
    expect(isTrustedSingleHopProxy('172.15.0.1', 0)).toBe(false);
    expect(isTrustedSingleHopProxy('172.32.0.1', 0)).toBe(false);
    expect(isTrustedSingleHopProxy('8.8.8.8', 0)).toBe(false);
  });

  it('resolves the real rightmost client IP from X-Forwarded-For while ignoring spoofed left entries', async () => {
    const app = Fastify({ logger: false, trustProxy: isTrustedSingleHopProxy });
    app.get('/whoami', async (req) => ({ ip: req.ip }));

    try {
      const direct = await app.inject({ method: 'GET', url: '/whoami' });
      expect(direct.json()).toEqual({ ip: '127.0.0.1' });

      const behindNginx = await app.inject({
        method: 'GET',
        url: '/whoami',
        headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.55' },
      });
      expect(behindNginx.json()).toEqual({ ip: '10.0.0.55' });

      const singleClient = await app.inject({
        method: 'GET',
        url: '/whoami',
        headers: { 'x-forwarded-for': '10.0.0.77' },
      });
      expect(singleClient.json()).toEqual({ ip: '10.0.0.77' });
    } finally {
      await app.close();
    }
  });
});
