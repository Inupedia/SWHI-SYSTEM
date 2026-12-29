import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SERVICE_INPUT_SPECS,
  computeDistFingerprint,
  computeServiceFingerprints,
  hashInputPaths,
} from './deploy/lib/fingerprint.mjs';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');

function collectComposeBuildServices() {
  const composeFiles = [
    'infra/compose.yml',
    'infra/compose.production.yml',
    'infra/compose.files.yml',
    'infra/compose.message.yml',
    'infra/compose.ai.yml',
    'infra/compose.factory.yml',
    'infra/compose.sdk-demo.yml',
  ];
  const discovered = new Map();
  for (const rel of composeFiles) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    const lines = text.split(/\r?\n/);
    let inServices = false;
    let currentSvc = null;
    let blockLines = [];
    const flush = () => {
      if (currentSvc && blockLines.some((l) => /^\s{4}build:\s*$/.test(l))) {
        discovered.set(currentSvc, { file: rel, block: blockLines.join('\n') });
      }
    };
    for (const line of lines) {
      if (/^services:\s*$/.test(line)) {
        inServices = true;
        continue;
      }
      if (inServices && /^[a-zA-Z0-9_-]+:\s*$/.test(line)) {
        flush();
        inServices = false;
        currentSvc = null;
        blockLines = [];
        continue;
      }
      if (!inServices) continue;
      const svcMatch = line.match(/^ {2}([a-z0-9-]+):\s*$/);
      if (svcMatch) {
        flush();
        currentSvc = svcMatch[1];
        blockLines = [];
      } else if (currentSvc) {
        blockLines.push(line);
      }
    }
    flush();
  }
  return discovered;
}

describe('deploy pipeline optimization contracts', () => {
  it('keeps SERVICE_INPUT_SPECS in 1:1 sync with all buildable Compose services and labels', () => {
    const composeBuildServices = collectComposeBuildServices();
    const specServices = Object.keys(SERVICE_INPUT_SPECS).sort();
    expect([...composeBuildServices.keys()].sort()).toEqual(specServices);

    for (const [svc, { file, block }] of composeBuildServices.entries()) {
      const prefix = svc.toUpperCase().replace(/-/g, '_');
      expect(block, `${file}:${svc} must support per-service image tag override`).toContain(
        `\${SWHI_${prefix}_IMAGE_TAG:-\${SWHI_IMAGE_TAG:-latest}}`
      );
      expect(block, `${file}:${svc} must stamp org.swhi.input-fingerprint build label`).toContain(
        `org.swhi.input-fingerprint: \${SWHI_${prefix}_FINGERPRINT:-}`
      );
    }
  });

  it('computes deterministic input and dist fingerprints and ignores irrelevant paths', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-fp-test-'));
    try {
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'node_modules/pkg'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'dist/assets'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'src/index.ts'), 'export const v = 1;\n');
      fs.writeFileSync(path.join(tmpDir, 'node_modules/pkg/index.js'), 'ignored');
      fs.writeFileSync(path.join(tmpDir, 'dist/index.html'), '<script src="/assets/a.js"></script>');
      fs.writeFileSync(path.join(tmpDir, 'dist/assets/a.js'), 'console.log(1);');

      const fp1 = hashInputPaths(tmpDir, ['src']);
      const fp2 = hashInputPaths(tmpDir, ['src']);
      expect(fp1).toMatch(/^[0-9a-f]{16}$/);
      expect(fp1).toBe(fp2);

      // Mutating node_modules does not affect src fingerprint
      fs.writeFileSync(path.join(tmpDir, 'node_modules/pkg/index.js'), 'changed-ignored');
      expect(hashInputPaths(tmpDir, ['src'])).toBe(fp1);

      // Mutating tracked source file changes fingerprint
      fs.writeFileSync(path.join(tmpDir, 'src/index.ts'), 'export const v = 2;\n');
      expect(hashInputPaths(tmpDir, ['src'])).not.toBe(fp1);

      // computeDistFingerprint ignores .dist-fingerprint marker
      const distFp1 = computeDistFingerprint(path.join(tmpDir, 'dist'));
      fs.writeFileSync(path.join(tmpDir, 'dist/.dist-fingerprint'), `${distFp1}\n`);
      expect(computeDistFingerprint(path.join(tmpDir, 'dist'))).toBe(distFp1);

      fs.writeFileSync(path.join(tmpDir, 'dist/assets/a.js'), 'console.log(2);');
      expect(computeDistFingerprint(path.join(tmpDir, 'dist'))).not.toBe(distFp1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('computes fingerprints for every repo service cleanly via CLI and API', () => {
    const fps = computeServiceFingerprints(REPO_ROOT);
    expect(Object.keys(fps)).toContain('platform-api');
    expect(fps['platform-api'].inputFingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(fps['platform-api'].migrationFingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(fps['files-preview'].migrationFingerprint).toBe('none');

    const tsv = execFileSync(
      'node',
      [path.join(REPO_ROOT, 'scripts/deploy/lib/fingerprint.mjs'), 'services', 'platform-api', 'swhi-web'],
      { encoding: 'utf8' }
    );
    const lines = tsv.trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(
      `platform-api\t${fps['platform-api'].inputFingerprint}\t${fps['platform-api'].migrationFingerprint}`
    );
    expect(lines[1]).toBe(`swhi-web\t${fps['swhi-web'].inputFingerprint}\tnone`);

    const compact = execFileSync(
      'node',
      [
        path.join(REPO_ROOT, 'scripts/deploy/lib/fingerprint.mjs'),
        'services',
        'platform-api',
        'swhi-web',
        '--format=compact',
      ],
      { encoding: 'utf8' }
    ).trim();
    expect(compact).not.toMatch(/\s/);
    expect(compact).toBe(
      `platform-api=${fps['platform-api'].inputFingerprint}:${fps['platform-api'].migrationFingerprint},swhi-web=${fps['swhi-web'].inputFingerprint}:none`
    );
  });

  it('layers gateway Dockerfile manifests before source copy', () => {
    const dockerfile = fs.readFileSync(
      path.join(REPO_ROOT, 'services/app-factory/gateway/Dockerfile'),
      'utf8'
    );
    const copyManifestIdx = dockerfile.indexOf('COPY services/app-factory/gateway/package.json');
    const npmInstallIdx = dockerfile.indexOf('RUN --mount=type=cache,id=swhi-gateway-npm');
    const copySrcIdx = dockerfile.indexOf('COPY services/app-factory/gateway/src');
    expect(copyManifestIdx).toBeGreaterThan(-1);
    expect(npmInstallIdx).toBeGreaterThan(copyManifestIdx);
    expect(copySrcIdx).toBeGreaterThan(npmInstallIdx);
  });

  it('plans selective rebuilds, reuses unchanged tags, and skips redundant migrations', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-plan-test-'));
    const fakeBin = path.join(tmpDir, 'bin');
    const remoteDir = path.join(tmpDir, 'remote');
    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(path.join(remoteDir, 'runtime/.deploy-state/migrations'), { recursive: true });
    fs.writeFileSync(
      path.join(remoteDir, 'runtime/.deploy-state/migrations/platform-api.fp'),
      'mig-platform-1\n'
    );
    fs.writeFileSync(
      path.join(remoteDir, 'runtime/.deploy-state/migrations/file-api.fp'),
      'mig-file-1\n'
    );

    // Stub docker CLI: platform-api matches fp1 (running), file-api has outdated fp, files-preview matches fp3 (running)
    fs.writeFileSync(
      path.join(fakeBin, 'docker'),
      `#!/usr/bin/env bash
set -euo pipefail
cmd="\${1:-}"
shift || true
if [[ "$cmd" == "inspect" ]]; then
  fmt=""
  target=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --format) fmt="$2"; shift 2 ;;
      *) target="$1"; shift ;;
    esac
  done
  if [[ "$fmt" == "{{.Config.Image}}" ]]; then
    case "$target" in
      swhi-system-platform-api-1) echo "swhi-system-platform-api:20261228-010000-oldsha1" ;;
      swhi-system-file-api-1) echo "swhi-system-file-api:20261228-010000-oldsha1" ;;
      swhi-system-files-preview-1) echo "swhi-system-files-preview:20261220-010000-oldsha0" ;;
    esac
  elif [[ "$fmt" == "{{.State.Running}}" ]]; then
    echo "true"
  fi
  exit 0
fi
if [[ "$cmd" == "image" && "\${1:-}" == "inspect" ]]; then
  shift
  fmt=""
  ref=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --format) fmt="$2"; shift 2 ;;
      *) ref="$1"; shift ;;
    esac
  done
  if [[ -z "$fmt" ]]; then
    case "$ref" in
      swhi-system-platform-api:20261228-010000-oldsha1|swhi-system-file-api:20261228-010000-oldsha1|swhi-system-files-preview:20261220-010000-oldsha0) exit 0 ;;
      *) exit 1 ;;
    esac
  fi
  case "$ref" in
    swhi-system-platform-api:20261228-010000-oldsha1) echo "fp-platform-1" ;;
    swhi-system-file-api:20261228-010000-oldsha1) echo "fp-file-old" ;;
    swhi-system-files-preview:20261220-010000-oldsha0) echo "fp-preview-1" ;;
  esac
  exit 0
fi
if [[ "$cmd" == "images" ]]; then
  exit 0
fi
exit 0
`,
      { mode: 0o755 }
    );

    try {
      const script = `
set -euo pipefail
ROOT_DIR="${REPO_ROOT}"
DEPLOY_LIB_DIR="${REPO_ROOT}/scripts/deploy/lib"
source "\${DEPLOY_LIB_DIR}/compose-plan.sh"
REMOTE_DIR="${remoteDir}"
IMAGE_TAG="20261229-120000-newsha9"
eval "$(emit_remote_compose_plan_helpers)"
SPEC="platform-api=fp-platform-1:mig-platform-1,file-api=fp-file-new:mig-file-1,files-preview=fp-preview-1:none"
load_target_fingerprints "$SPEC"
plan_service_builds 0 platform-api file-api files-preview
echo "BUILD_LIST=\${SERVICES_TO_BUILD[*]}"
echo "TAG_PLATFORM=\${SWHI_PLATFORM_API_IMAGE_TAG}"
echo "TAG_FILE=\${SWHI_FILE_API_IMAGE_TAG}"
echo "TAG_PREVIEW=\${SWHI_FILES_PREVIEW_IMAGE_TAG}"
if should_run_migration platform-api 0 0; then echo "MIG_PLATFORM=yes"; else echo "MIG_PLATFORM=no"; fi
if should_run_migration file-api 0 0; then echo "MIG_FILE=yes"; else echo "MIG_FILE=no"; fi
# Force rebuild must rebuild all 3
plan_service_builds 1 platform-api file-api files-preview
echo "FORCE_BUILD_LIST=\${SERVICES_TO_BUILD[*]}"
`;
      const out = execFileSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` },
      });

      expect(out).toContain('BUILD_LIST=file-api');
      expect(out).toContain('TAG_PLATFORM=20261228-010000-oldsha1');
      expect(out).toContain('TAG_FILE=20261229-120000-newsha9');
      expect(out).toContain('TAG_PREVIEW=20261220-010000-oldsha0');
      expect(out).toContain('MIG_PLATFORM=no');
      expect(out).toContain('MIG_FILE=yes');
      expect(out).toContain('FORCE_BUILD_LIST=platform-api file-api files-preview');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('batches frontend builds into one Turbo call and skips unchanged dist uploads', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-web-batch-test-'));
    const fakeBin = path.join(tmpDir, 'bin');
    const fakeRoot = path.join(tmpDir, 'repo');
    const callLog = path.join(tmpDir, 'calls.log');
    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(path.join(fakeRoot, 'apps/system/dist/assets'), { recursive: true });
    fs.mkdirSync(path.join(fakeRoot, 'apps/ai/dist/assets'), { recursive: true });
    fs.writeFileSync(path.join(fakeRoot, 'apps/system/dist/index.html'), '<script src="/assets/s.js"></script>');
    fs.writeFileSync(path.join(fakeRoot, 'apps/system/dist/assets/s.js'), 'system-bundle');
    fs.writeFileSync(path.join(fakeRoot, 'apps/ai/dist/index.html'), '<script src="/assets/a.js"></script>');
    fs.writeFileSync(path.join(fakeRoot, 'apps/ai/dist/assets/a.js'), 'ai-bundle');

    const systemDistFp = computeDistFingerprint(path.join(fakeRoot, 'apps/system/dist'));

    // Stub pnpm, ssh, and rsync
    fs.writeFileSync(
      path.join(fakeBin, 'pnpm'),
      `#!/usr/bin/env bash
echo "PNPM:$*" >> "${callLog}"
exit 0
`,
      { mode: 0o755 }
    );
    fs.writeFileSync(
      path.join(fakeBin, 'rsync'),
      `#!/usr/bin/env bash
echo "RSYNC:$*" >> "${callLog}"
exit 0
`,
      { mode: 0o755 }
    );
    fs.writeFileSync(
      path.join(fakeBin, 'ssh'),
      `#!/usr/bin/env bash
body="$(cat)"
if grep -q "has_cur=0" <<< "$body"; then
  echo "SSH:INSPECT" >> "${callLog}"
  printf 'system\\t1\\t${systemDistFp}\\n'
  printf 'ai\\t1\\toutdated-fp-0000\\n'
  exit 0
fi
if grep -q "activate_single_web_release" <<< "$body"; then
  echo "SSH:ACTIVATE:$*" >> "${callLog}"
  exit 0
fi
if grep -q "mkdir -p" <<< "$body"; then
  echo "SSH:PREPARE:$*" >> "${callLog}"
  exit 0
fi
echo "SSH:OTHER:$*" >> "${callLog}"
exit 0
`,
      { mode: 0o755 }
    );

    try {
      const script = `
set -euo pipefail
ROOT_DIR="${fakeRoot}"
DEPLOY_LIB_DIR="${REPO_ROOT}/scripts/deploy/lib"
SWHI_APPS_CATALOG_PATH="${REPO_ROOT}/infra/apps.catalog.json"
SWHI_SSH_MULTIPLEX=0
SSH_HOST="mock-host"
REMOTE_DIR="/opt/swhi"
REMOTE_BUILD=0
SWHI_FORCE_REBUILD=0
source "\${DEPLOY_LIB_DIR}/common.sh"
source "\${DEPLOY_LIB_DIR}/web-release.sh"
source "\${DEPLOY_LIB_DIR}/web-batch.sh"
release_web_apps 1 system ai
`;
      const out = execFileSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` },
      });
      const calls = fs.readFileSync(callLog, 'utf8').trim().split('\n');

      // Exactly ONE turbo build covering both apps
      const pnpmCalls = calls.filter((c) => c.startsWith('PNPM:'));
      expect(pnpmCalls).toHaveLength(1);
      expect(pnpmCalls[0]).toBe('PNPM:exec turbo run build --filter=@swhi/system --filter=@swhi/ai');

      // System was reused, only AI was rsynced & activated
      expect(out).toContain('[reuse] web/system unchanged');
      const rsyncCalls = calls.filter((c) => c.startsWith('RSYNC:'));
      expect(rsyncCalls).toHaveLength(1);
      expect(rsyncCalls[0]).toContain('/apps/ai/dist/');
      expect(rsyncCalls[0]).toContain('--copy-dest=/opt/swhi/runtime/web/ai/current');

      const activateCalls = calls.filter((c) => c.startsWith('SSH:ACTIVATE:'));
      expect(activateCalls).toHaveLength(1);
      expect(activateCalls[0]).toContain('ai:3088:');
      expect(activateCalls[0]).not.toContain('system:3080:');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('uses 168h build-cache retention and auto-detects --reserved-space in prune.sh', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-prune-test-'));
    const fakeBin = path.join(tmpDir, 'bin');
    const dockerLog = path.join(tmpDir, 'docker.log');
    fs.mkdirSync(fakeBin, { recursive: true });

    fs.writeFileSync(
      path.join(fakeBin, 'docker'),
      `#!/usr/bin/env bash
echo "DOCKER:$*" >> "${dockerLog}"
if [[ "$1" == "builder" && "$2" == "prune" && "$3" == "--help" ]]; then
  echo "  --reserved-space bytes   Amount of disk space always allowed to keep for cache"
  exit 0
fi
if [[ "$1" == "builder" && "$2" == "prune" ]]; then
  echo "Total: 120MB"
  exit 0
fi
exit 0
`,
      { mode: 0o755 }
    );
    fs.writeFileSync(
      path.join(fakeBin, 'ssh'),
      `#!/usr/bin/env bash
shift # host
exec "$@"
`,
      { mode: 0o755 }
    );

    try {
      const script = `
set -euo pipefail
ROOT_DIR="${REPO_ROOT}"
DEPLOY_LIB_DIR="${REPO_ROOT}/scripts/deploy/lib"
SWHI_SSH_MULTIPLEX=0
SSH_HOST="mock-host"
source "\${DEPLOY_LIB_DIR}/common.sh"
source "\${DEPLOY_LIB_DIR}/prune.sh"
prune_swhi_images_and_cache "20261229-120000-abc1234"
`;
      const out = execFileSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` },
      });
      const logText = fs.readFileSync(dockerLog, 'utf8');
      expect(out).toContain('until=168h, reserve=8GB');
      expect(logText).toContain('DOCKER:builder prune -f --filter until=168h --reserved-space 8GB');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('runs isolated module migrations in parallel and fails closed if any module errors', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-mig-test-'));
    const remoteDir = path.join(tmpDir, 'remote');
    const fakeBin = path.join(tmpDir, 'bin');
    const traceFile = path.join(tmpDir, 'trace.log');
    fs.mkdirSync(remoteDir, { recursive: true });
    fs.mkdirSync(fakeBin, { recursive: true });

    fs.writeFileSync(
      path.join(fakeBin, 'docker'),
      `#!/usr/bin/env bash
set -euo pipefail
echo "DOCKER:$*" >> "${traceFile}"
if [[ "$*" == *"message-api/dist/scripts/migrate.js"* && "\${FAIL_MSG:-0}" == "1" ]]; then
  echo "simulated message migration failure" >&2
  exit 1
fi
exit 0
`,
      { mode: 0o755 }
    );

    try {
      const baseScript = `
set -euo pipefail
ROOT_DIR="${REPO_ROOT}"
DEPLOY_LIB_DIR="${REPO_ROOT}/scripts/deploy/lib"
REMOTE_DIR="${remoteDir}"
POSTGRES_MIGRATOR_USER="swhi_migrator"
POSTGRES_MIGRATOR_PASSWORD="secret"
POSTGRES_DB="swhi_system"
POSTGRES_FILES_DB="swhi_files"
POSTGRES_FILES_APP_USER="swhi_files_app"
POSTGRES_FILES_APP_PASSWORD="p1"
POSTGRES_MSG_DB="swhi_message"
POSTGRES_MSG_APP_USER="swhi_msg_app"
POSTGRES_MSG_APP_PASSWORD="p2"
DC=(docker compose)
source "\${DEPLOY_LIB_DIR}/compose-plan.sh"
source "\${DEPLOY_LIB_DIR}/migrate.sh"
eval "$(emit_remote_compose_plan_helpers)"
eval "$(emit_remote_migrate_helpers)"
TSV="$(printf 'file-api\\tfp1\\tmig-file-1\\nmessage-api\\tfp2\\tmig-msg-1\\n')"
load_target_fingerprints "$TSV"
run_parallel_module_migrations file-api message-api
`;

      const out = execFileSync('bash', ['-c', baseScript], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` },
      });
      expect(out).toContain('Running 2 isolated module migration(s) in parallel: file-api message-api');
      expect(
        fs.readFileSync(path.join(remoteDir, 'runtime/.deploy-state/migrations/file-api.fp'), 'utf8').trim()
      ).toBe('mig-file-1');
      expect(
        fs.readFileSync(path.join(remoteDir, 'runtime/.deploy-state/migrations/message-api.fp'), 'utf8').trim()
      ).toBe('mig-msg-1');

      expect(() =>
        execFileSync('bash', ['-c', baseScript], {
          encoding: 'utf8',
          stdio: 'pipe',
          env: { ...process.env, FAIL_MSG: '1', PATH: `${fakeBin}:${process.env.PATH}` },
        })
      ).toThrow(/Parallel migration FAILED for message-api/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
