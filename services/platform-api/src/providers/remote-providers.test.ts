import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { TodoAggregatorService } from '../todos/todo-routes.js';
import { ServerWidgetProviderRegistry } from '../widgets/widget-routes.js';
import { loadRemoteProviders, registerRemoteProviders } from './remote-providers.js';

it('uses the configured service endpoint and app scope for real HTTP provider requests', async () => {
  const upstream = Fastify();
  const token = 'a'.repeat(43);
  const appId = 'work.app';
  const updatedAt = new Date().toISOString();
  const metric = { kind: 'metric', headline: '项目数', value: '3', updatedAt };
  const todo = {
    id: 'approval',
    providerId: 'work-todos',
    appId,
    externalId: '1234',
    title: '审批',
    status: 'pending',
    sourceLabel: '项目',
    updatedAt,
    deepLink: { appId, route: '/approvals' },
  };
  upstream.post('/widget', (request, reply) => {
    expect(request.headers.authorization).toBe(`Bearer ${token}`);
    const body = request.body as Record<string, unknown>;
    expect(body).toMatchObject({ appId, providerId: 'work-widget', userId: 'user-1', widgetId: 'work.app.metric' });
    return reply.send(
      body.config
        ? { ...metric, delta: `cfg:${JSON.stringify(body.config)}` }
        : metric
    );
  });
  upstream.post('/todo', (request, reply) => {
    expect(request.headers.authorization).toBe(`Bearer ${token}`);
    expect(request.body).toEqual({ appId, providerId: 'work-todos', userId: 'user-1', status: 'open' });
    return reply.send([todo]);
  });
  upstream.post('/redirect', (_request, reply) => reply.redirect('/widget', 307));
  const base = await upstream.listen({ host: '127.0.0.1', port: 0 });
  try {
    const config = JSON.stringify([
      { kind: 'widget', appId, id: 'work-widget', endpoint: `${base}/widget`, token },
      { kind: 'widget', appId, id: 'work-redirect', endpoint: `${base}/redirect`, token },
      { kind: 'todo', appId, id: 'work-todos', endpoint: `${base}/todo`, token, label: '项目' },
    ]);
    expect(() => loadRemoteProviders(config, true)).toThrow(/HTTPS/);
    const widgets = new ServerWidgetProviderRegistry();
    const todos = new TodoAggregatorService();
    registerRemoteProviders(loadRemoteProviders(config, false), widgets, todos);
    const context = {
      userId: 'user-1',
      widgetId: 'work.app.metric',
      sourceAppId: appId,
      signal: AbortSignal.timeout(1_000),
    };
    expect(widgets.get('other.app', 'work-widget')).toBeUndefined();
    await expect(widgets.get(appId, 'work-widget')?.(context)).resolves.toEqual(metric);
    await expect(
      widgets.get(appId, 'work-widget')?.({ ...context, config: { projectId: 'proj-ydjm' } })
    ).resolves.toMatchObject({ delta: 'cfg:{"projectId":"proj-ydjm"}' });
    await expect(widgets.get(appId, 'work-redirect')?.(context)).rejects.toThrow();
    const feed = await todos.aggregateForUser({
      userId: 'user-1',
      grantedAppIds: new Set([appId]),
      status: 'open',
      limit: 20,
    });
    expect(feed.items).toMatchObject([todo]);
    expect(feed.providers).toMatchObject([{ status: 'ok' }]);
  } finally {
    await upstream.close();
  }
});
