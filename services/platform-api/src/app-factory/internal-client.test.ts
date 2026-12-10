import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/env.js';
import {
  FactoryUpstreamUnavailableError,
  callFactoryInternal,
  resolveFactoryInternalConfig,
} from './internal-client.js';

const servers: http.Server[] = [];

function startCaptureServer(
  handler: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    body: string
  ) => void
): Promise<{ baseUrl: string; server: http.Server }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => handler(req, res, body));
    });
    server.listen(0, '127.0.0.1', () => {
      servers.push(server);
      const address = server.address() as AddressInfo;
      resolve({ baseUrl: `http://127.0.0.1:${address.port}`, server });
    });
  });
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        })
    )
  );
});

describe('factory internal client (AF-S4/AF-S5)', () => {
  it('sends the internal token header and JSON body, then returns status/body', async () => {
    let captured: {
      token: string | undefined;
      contentType: string | undefined;
      body: string;
      url: string | undefined;
    } | null = null;

    const { baseUrl } = await startCaptureServer((req, res, body) => {
      captured = {
        token: req.headers['x-factory-internal-token'] as string | undefined,
        contentType: req.headers['content-type'] as string | undefined,
        body,
        url: req.url,
      };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });

    const result = await callFactoryInternal(
      { baseUrl, token: 't'.repeat(32) },
      '/internal/platform/previews/11111111-1111-4111-8111-111111111111',
      { userId: '22222222-2222-4222-8222-222222222222', userLogin: 'alice' }
    );

    expect(result).toEqual({ status: 200, body: { ok: true } });
    expect(captured).not.toBeNull();
    expect(captured!.token).toBe('t'.repeat(32));
    expect(captured!.contentType).toBe('application/json');
    expect(captured!.url).toBe(
      '/internal/platform/previews/11111111-1111-4111-8111-111111111111'
    );
    expect(JSON.parse(captured!.body)).toEqual({
      userId: '22222222-2222-4222-8222-222222222222',
      userLogin: 'alice',
    });
  });

  it('returns upstream status codes for route-level 404 mapping', async () => {
    const { baseUrl } = await startCaptureServer((_req, res) => {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'PREVIEW_NOT_FOUND' } }));
    });
    const result = await callFactoryInternal(
      { baseUrl, token: 't'.repeat(32) },
      '/internal/platform/access-ticket',
      { appId: 'factory.generated.calc-01', userId: 'u', userLogin: 'alice' }
    );
    expect(result.status).toBe(404);
    expect(result.body).toMatchObject({ error: { code: 'PREVIEW_NOT_FOUND' } });
  });

  it('fails closed when the BFF is unreachable or the integration is unconfigured', async () => {
    await expect(
      callFactoryInternal(
        { baseUrl: 'http://127.0.0.1:1', token: 't'.repeat(32) },
        '/internal/platform/access-ticket',
        { appId: 'factory.generated.calc-01', userId: 'u', userLogin: 'alice' },
        200
      )
    ).rejects.toBeInstanceOf(FactoryUpstreamUnavailableError);

    const config = loadConfig({
      DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
    });
    expect(resolveFactoryInternalConfig(config)).toBeNull();
  });

  it('normalizes configured internal URLs and never exposes the token in config errors', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
      APP_FACTORY_INTERNAL_URL: 'https://factory-bff.example.internal/',
      APP_FACTORY_INTERNAL_TOKEN: 's'.repeat(32),
      APP_FACTORY_PUBLISHER_SERVICE_ID: 'factory.publisher',
    });
    expect(resolveFactoryInternalConfig(config)).toEqual({
      baseUrl: 'https://factory-bff.example.internal',
      token: 's'.repeat(32),
    });
    expect(() =>
      loadConfig({
        DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
        APP_FACTORY_INTERNAL_URL: 'ftp://factory-bff.example.internal',
      })
    ).toThrow(/http\(s\)/);
  });
});
