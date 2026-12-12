import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { isAdmin, type AuthenticatedFactorySession } from '../src/auth/session.js';
import { titleFromRequirement } from '../src/domain/ids.js';
import {
  inferModelCapabilities,
  parseDiscoveredModelsPayload,
} from '../src/models/routes.js';
import {
  ModelEndpointPolicyError,
  parseAllowedModelOrigins,
  resolveModelBaseUrl,
} from '../src/models/url-policy.js';

describe('model URL policy & SSRF protection', () => {
  it('resolves built-in providers to their official endpoints regardless of input', () => {
    expect(resolveModelBaseUrl('deepseek', 'https://evil.example.com')).toBe('https://api.deepseek.com');
    expect(resolveModelBaseUrl('qwen', undefined)).toBe(
      'https://dashscope.aliyuncs.com/compatible-mode/v1'
    );
  });

  it('allows public HTTPS custom endpoints and strips trailing slash', () => {
    expect(resolveModelBaseUrl('custom', 'https://api.openai.com/v1/')).toBe('https://api.openai.com/v1');
  });

  it('blocks HTTP, loopback, private IPs, metadata IPs, and container hostnames for custom endpoints', () => {
    for (const unsafe of [
      'http://api.openai.com/v1',
      'https://localhost:8080/v1',
      'https://127.0.0.1/v1',
      'https://10.0.0.5/v1',
      'https://169.254.169.254/latest/meta-data',
      'https://192.168.1.20/v1',
      'https://platform-api:3001/v1',
      'https://user:pass@api.openai.com/v1',
      'https://api.openai.com/v1?foo=bar',
    ]) {
      expect(() => resolveModelBaseUrl('custom', unsafe)).toThrow(ModelEndpointPolicyError);
    }
  });

  it('honors operator FACTORY_ALLOWED_MODEL_ORIGINS allowlist for intranet gateways', () => {
    const allowed = parseAllowedModelOrigins('http://vllm-gateway.internal:8000, https://ai.corp.local');
    expect(resolveModelBaseUrl('custom', 'http://vllm-gateway.internal:8000/v1/', allowed)).toBe(
      'http://vllm-gateway.internal:8000/v1'
    );
  });
});

describe('dynamic model discovery payload parsing', () => {
  it('parses OpenAI /models payload, deduplicates, filters invalid IDs, and tags vision/reasoning', () => {
    const models = parseDiscoveredModelsPayload('qwen', {
      data: [
        { id: 'qwen3-vl-plus', owned_by: 'alibaba' },
        { id: 'qwen-plus', owned_by: 'alibaba' },
        { id: 'qwen-plus', owned_by: 'duplicate' },
        { id: 'qwq-32b', owned_by: 'alibaba' },
        { id: 'bad model id with spaces' },
      ],
    });
    expect(models.map((m) => m.id)).toEqual(['qwen-plus', 'qwen3-vl-plus', 'qwq-32b']);
    expect(models.find((m) => m.id === 'qwen3-vl-plus')?.supportsVisionHint).toBe(true);
    expect(models.find((m) => m.id === 'qwq-32b')?.supportsReasoningHint).toBe(true);
  });

  it('never falsely marks DeepSeek models as vision-capable', () => {
    expect(inferModelCapabilities('deepseek', 'deepseek-chat')).toEqual({
      supportsVisionHint: false,
      supportsReasoningHint: false,
    });
    expect(inferModelCapabilities('deepseek', 'deepseek-reasoner')).toEqual({
      supportsVisionHint: false,
      supportsReasoningHint: true,
    });
  });
});

describe('creation title derivation & admin role check', () => {
  it('strips polite conversational prefixes cleanly', () => {
    expect(titleFromRequirement('请帮我创建一个20关卡的马里奥游戏。')).toBe('20关卡的马里奥游戏');
    expect(titleFromRequirement('帮我做一个工程物资台账应用！')).toBe('工程物资台账应用');
    expect(titleFromRequirement('Please create a 20-level Mario game!')).toBe('20-level Mario game');
  });

  it('recognizes both platform_admin and admin roles in isAdmin()', () => {
    const makeSession = (roles: string[]): AuthenticatedFactorySession => ({
      id: 'sess-1',
      platformBusinessSessionId: 'bs-1',
      user: { id: 'u-1', login: 'admin', displayName: 'Admin', roles },
      grantedCapabilities: [],
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      csrfToken: 'csrf',
    });
    expect(isAdmin(makeSession(['platform_admin']))).toBe(true);
    expect(isAdmin(makeSession(['admin']))).toBe(true);
    expect(isAdmin(makeSession(['member']))).toBe(false);
  });
});

describe('workspace verifier Canvas 2D & interactive game support', () => {
  it('allows Canvas 2D color palettes in pure .ts modules and supports wait/holdKey/expectAttribute', async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), 'swhi-mario-verify-'));
    const jobId = '11111111-1111-4111-8111-111111111111';
    const requirementSha256 = 'b'.repeat(64);
    const verifier = path.resolve(
      import.meta.dirname,
      '../engineering/templates/app-template/.factory/verify.mjs'
    );
    try {
      await mkdir(path.join(workspace, '.factory'), { recursive: true });
      await mkdir(path.join(workspace, 'src/game'), { recursive: true });
      await mkdir(path.join(workspace, 'vendor/@swhi/system-ui/src'), { recursive: true });
      await writeFile(
        path.join(workspace, '.factory/job-context.json'),
        JSON.stringify({ jobId, requirementSha256 }),
        'utf8'
      );
      await writeFile(
        path.join(workspace, '.factory/plan.md'),
        `# Mario 20 Levels Plan\nREQ-01 covers 20-level Mario movement, jumping, and level switching with acceptance criteria. ${'Pure engine in src/game/engine.ts and Canvas 2D renderer in src/game/renderer.ts. '.repeat(8)}`,
        'utf8'
      );
      await writeFile(
        path.join(workspace, '.factory/design-decisions.md'),
        `# Decisions\n${'Responsive canvas with aspect-video inside bg-background shell, semantic HUD, keyboard arrows without blocking Tab. '.repeat(4)}`,
        'utf8'
      );
      await writeFile(
        path.join(workspace, '.factory/acceptance-criteria.json'),
        JSON.stringify({
          schemaVersion: 2,
          jobId,
          requirementSha256,
          criteria: [
            {
              id: 'GAME-01',
              statement: 'Player moves and enters playing state on Level 1',
              requirementRefs: ['REQ-01'],
              severity: 'blocker',
              verification: {
                kind: 'browser',
                steps: [
                  { action: 'click', target: { by: 'role', role: 'button', name: '开始' } },
                  { action: 'holdKey', target: { by: 'testId', value: 'game-canvas' }, value: 'ArrowRight', durationMs: 250 },
                  { action: 'wait', durationMs: 150 },
                  {
                    action: 'expectAttribute',
                    target: { by: 'testId', value: 'game-canvas' },
                    attribute: 'data-game-state',
                    value: 'playing',
                    match: 'exact',
                  },
                ],
              },
            },
          ],
        }),
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'vendor/@swhi/system-ui/src/index.ts'),
        "export { Button } from './ui/button';\n",
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'src/index.css'),
        '@import "@swhi/system-ui/theme.css";\n',
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'src/game/renderer.ts'),
        "export const MARIO_PALETTE = { sky: '#5c94fc', brick: '#c84c0c', coin: 'rgba(255, 215, 0, 0.95)' };\n",
        'utf8'
      );
      await writeFile(
        path.join(workspace, 'src/App.tsx'),
        [
          "import { Button } from '@swhi/system-ui';",
          "export function App() {",
          "  useWorkspaceSession({ appTitle: '马里奥 20 关' });",
          '  return (<main className="min-h-screen bg-background text-foreground text-body">',
          '    <h1 className="text-page-title">马里奥 20 关</h1>',
          '    <canvas data-testid="game-canvas" data-game-state="playing" className="block w-full max-w-full aspect-video" />',
          '    <Button>开始</Button>',
          '  </main>);',
          '}',
        ].join('\n'),
        'utf8'
      );

      const passRun = spawnSync(process.execPath, [verifier, '--design'], {
        cwd: workspace,
        encoding: 'utf8',
      });
      expect(passRun.status, passRun.stdout + passRun.stderr).toBe(0);

      // Still rejects hardcoded color inside JSX UI style/className!
      await writeFile(
        path.join(workspace, 'src/App.tsx'),
        [
          "import { Button } from '@swhi/system-ui';",
          "export function App() {",
          "  useWorkspaceSession({ appTitle: '马里奥 20 关' });",
          '  return (<main className="min-h-screen bg-[#5c94fc] text-foreground text-body"><Button>开始</Button></main>);',
          '}',
        ].join('\n'),
        'utf8'
      );
      const failRun = spawnSync(process.execPath, [verifier, '--design'], {
        cwd: workspace,
        encoding: 'utf8',
      });
      expect(failRun.status).toBe(1);
      expect(failRun.stdout).toContain('hardcoded colour');
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
