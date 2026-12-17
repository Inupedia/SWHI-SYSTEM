# App Factory V1 — runtime / deployment bootstrap

This directory owns the **runtime contract** for App Factory V1: the isolated
Node 24 DSH Runner, the dedicated PostgreSQL database, the pre-allocated
Origin/port plan, container mounts, secrets and retention rules. It is **not**
application source. Service code and engineering assets stay in their Sprints'
paths (`services/app-factory/**`, `apps/app-factory/**`, `tests/app-factory/**`)
and are only referenced/mounted here.

Specs: [`docs/app-factory/plan.md`](../../docs/app-factory/plan.md) §2 §5 ·
[`architecture.md`](../../docs/app-factory/architecture.md) §1 §6 ·
[`security.md`](../../docs/app-factory/security.md) §1–§2 ·
[`v1-implementation-contract.md`](../../docs/app-factory/v1-implementation-contract.md).
Compose: [`infra/compose.yml`](../compose.yml) + [`infra/compose.factory.yml`](../compose.factory.yml).
Deploy: [`scripts/deploy-local.sh`](../../scripts/deploy-local.sh) `--factory` (or `pnpm deploy:local:full`).

## 1. Units, ports and Origins

| Unit | Compose service | Port | Exposure |
| --- | --- | --- | --- |
| Factory UI (static release via `swhi-web`, `apps/app-factory`) | `swhi-web` | `8085` internal → `FACTORY_HTTP_PORT` (3085) host | browser |
| Engineering Service / BFF (`services/app-factory`) | `factory-api` | `3004` internal | **never published**; reached via UI nginx `/api/` |
| SDK Runner (`services/app-factory/runner`) | `factory-runner` | `3010` internal | **never published**; BFF only |
| Artifact gateway (`services/app-factory/gateway`) | `factory-gateway` | `3110–3309` host reserved (default active `20 + 20 = 40` origins: `3110–3129` + `3210–3229`) | browser |
| Factory PostgreSQL | `postgres` | `5432` internal, DB `swhi_factory` | internal only |

Origin allocation is fixed and pre-registered (exact-origin policy, no wildcards):

- Factory UI: `http(s)://<host>:3085` — `factory.workspace`.
- Official generated apps: `http(s)://<host>:3110–3129` by default (`FACTORY_OFFICIAL_PORT_COUNT=20`, host range reserved up to `3110–3209`) — one **stable** Origin per
  generated app, retained across uninstall/reinstall and rollback.
- Preview artifacts: `http(s)://<host>:3210–3229` by default (`FACTORY_PREVIEW_PORT_COUNT=20`, host range reserved up to `3210–3309`) — one Origin per isolated
  preview task; never reused across users/tasks and never enters Catalog.
- `factory.publisher` is an internal service identity, audience = Factory UI Origin.

`scripts/deploy-local.sh --factory` writes `ALLOWED_APP_ORIGINS` and
`CSP_FRAME_SRC_ORIGINS_1`..`CSP_FRAME_SRC_ORIGINS_8` (clearing legacy singular
`CSP_FRAME_SRC_ORIGINS`) with the Factory UI Origin **plus all configured
gateway Origins** (default `20 + 20 = 40`, within the 200-port reserved host
range), and injects `factory.workspace` + `factory.publisher` hashes into
`INTERNAL_SERVICE_CREDENTIALS`. Platform API's exact-Origin allowlist, System's
`frame-src`, the Factory UI's `frame-ancestors` and the generated apps'
`frame-ancestors` must agree. Do not add an Origin by hand on only one side.
Changing the base/count requires ensuring the published range in
`compose.factory.yml` covers it, re-running `--factory`, and re-validating headers.

The Factory UI is embedded by System, so
[`infra/web/conf.d/factory.conf.template`](../web/conf.d/factory.conf.template)
uses `frame-ancestors ${SYSTEM_PUBLIC_ORIGIN}` and **must not** send
`X-Frame-Options: DENY`. The UI nginx also hard-denies `/api/v1/internal/` and `/internal/`.

## 2. Dedicated data volume (outside Git and images)

Named volume **`swhi_factory_data`** (explicit name, no project prefix) is mounted
at `/data/app-factory`:

```text
/data/app-factory/
  workspaces/<jobId>/            # rw: BFF + Runner (per-job CWD)
  dsh-home/<jobId>/              # rw: Runner only (native DSH session/checkpoint)
  artifacts/
    jobs/<jobId>/                # raw evidence + build output for a job attempt
    previews/<previewId>/        # immutable preview artifacts
    releases/<appId>/<version>/  # immutable official artifacts
  gateway/registry.json          # atomic rw by BFF/Publisher; gateway mounts ro
  home/                          # Runner process HOME / npm+cache (no secrets)
```

- `factory-api` and `factory-runner` mount it read-write; `factory-gateway`
  mounts it **read-only** (it may serve, never write).
- Images pre-create the tree owned by `10001:10001`, which seeds a fresh named
  volume with the right ownership. If a volume was created by another tool as
  root, fix it once:
  `docker run --rm -v swhi_factory_data:/d alpine chown -R 10001:10001 /d`.
- Nothing here is a build context, Git content or image layer. `rsync --delete`
  in the deploy script never touches the volume.
- The gateway must tolerate a **missing** `registry.json` (empty registry) and
  must never repair/write it; the BFF/Publisher owns atomic (`tmp` + rename)
  writes.

Read-only inputs mounted into `factory-api` and `factory-runner`:

| Mount | Container path | Single source of truth |
| --- | --- | --- |
| `infra/app-factory/template` | `/opt/app-factory/template` | `services/app-factory/engineering/templates/app-template/` |
| `infra/app-factory/skills` | `/opt/app-factory/skills` | `services/app-factory/engineering/skills/` |
| `infra/app-factory/hidden-tests` | `/opt/app-factory/hidden-tests` | `tests/app-factory/hidden-tests/` |
| `infra/app-factory/distribution` | `/opt/app-factory/distribution` | `services/app-factory/engineering/distribution/` (built distribution/pack output) |

Git only tracks `.gitkeep` placeholders here. `scripts/deploy-local.sh
--factory` syncs the source paths above into these mount slots on the deployment
host before `compose up` (warns loudly if a source is absent) and deliberately
excludes the slots from the main `rsync --delete`, so host-side caches survive a
redeploy. This is a runtime copy for bind mounts, not a second source of truth.

The Runner prepares each job workspace by copying `template/node_modules` into
it. That dependency cache is **not** committed (`node_modules` is gitignored and
rsync-excluded) and a macOS cache is not portable, so the deploy script builds it
once on the target with `docker run node:24-bookworm-slim npm ci --install-links`
inside `infra/app-factory/template` (requires package-registry egress).
`--install-links` materialises `file:vendor/@swhi/*` as real package directories
instead of symlinks, because the Runner does not copy `vendor/` into the job
workspace. Re-run manually
if `package-lock.json` changes:

```bash
rm -rf infra/app-factory/template/node_modules
docker run --rm -v "$PWD/infra/app-factory/template:/template" -w /template \
  node:24-bookworm-slim npm ci --install-links --no-audit --no-fund
```

The Runner image bakes no engineering assets (they are read-only mounts) but it
does install the Playwright **chromium + webkit** browsers and their Debian
dependencies, because its QA/visual stages launch both; browser egress policy
and visual acceptance remain the Runner's responsibility.

## 3. Secrets and credentials

All secrets live only in the remote `chmod 600` `.env.local-server` (gitignored)
and in the invoking client's environment; none are baked into images or
returned by APIs.

| Variable | Owner | Generated / source |
| --- | --- | --- |
| `POSTGRES_FACTORY_APP_PASSWORD` | postgres runtime role `swhi_factory_app` | generated 40-hex |
| `FACTORY_SERVICE_SECRET` | BFF ↔ Platform API (`factory.workspace`) | generated 64-hex; SHA-256 goes into `INTERNAL_SERVICE_CREDENTIALS` |
| `FACTORY_PUBLISHER_SECRET` | BFF Publisher ↔ Platform API (`factory.publisher`) | generated 64-hex; SHA-256 goes into credentials |
| `FACTORY_RUNNER_TOKEN` | BFF → Runner (`x-factory-runner-token`) | generated 64-hex |
| `FACTORY_INTERNAL_TOKEN` | Runner/Gateway → BFF internal callbacks | generated 64-hex |
| `FACTORY_GATEWAY_TICKET_SECRET` | BFF ↔ gateway HMAC access tickets | generated 64-hex |
| `SESSION_CSRF_SECRET` | Factory session CSRF (shared platform secret) | existing platform secret |
| `DEEPSEEK_API_KEY` | Runner only | **client-side** `DEEPSEEK_API_KEY` env or `.env.app-factory.local`; streamed over SSH stdin, never argv/echo, never in the BFF |
| `FACTORY_MODEL_SETTINGS_SECRET` | BFF only | Stable secret for encrypting model keys saved by a platform administrator |

Rotation: generate new values, update both sides in one window, restart the
affected services, then revoke the old ones. `deploy-local.sh` only fills
**missing/empty** values; it never silently overwrites an existing secret.
To rotate a generated secret, remove its line from `.env.local-server` and
re-run `--factory` (or set the new value explicitly). The platform credential
hash is recomputed from the current plaintext on every deploy.

After deployment, a platform administrator can open **应用工厂 → 工厂设置** to
test and save the development and vision models for a supported provider. Back
up the BFF encryption secret together with the Factory database. The optional
legacy DeepSeek key still travels through a temporary `0600` file and SSH stdin
when supplied to the deployment script.

## 4. Exact environment contract

See [`runtime.env.example`](runtime.env.example) for a secret-free example. The
authoritative injected values are in `docker compose config`; summaries:

**factory-api (BFF, Node 22)** — `APP_FACTORY_HOST/PORT`, `DATABASE_URL`,
`PLATFORM_API_INTERNAL_URL`, `SWHI_APP_ID=factory.workspace`,
`SWHI_SERVICE_ID=factory.workspace`, `SWHI_SERVICE_SECRET`,
`SWHI_AUDIENCE_ORIGIN`, `TRUSTED_ORIGINS`, `FACTORY_ENABLED`,
`FACTORY_PUBLIC_ORIGIN/HOST`, `FACTORY_SYSTEM_ORIGIN`, `FACTORY_ORIGIN_SCHEME`,
`FACTORY_OFFICIAL_PORT_BASE/COUNT`, `FACTORY_PREVIEW_PORT_BASE/COUNT`,
`FACTORY_ARTIFACT_ROOT`, `FACTORY_WORKSPACE_ROOT`, `FACTORY_DSH_HOME_ROOT`,
`FACTORY_TEMPLATE_ROOT`, `FACTORY_DISTRIBUTION_ROOT`, `FACTORY_SKILLS_ROOT`,
`FACTORY_HIDDEN_TEST_ROOT`, `FACTORY_GATEWAY_REGISTRY_PATH`,
`FACTORY_GATEWAY_TICKET_SECRET`, `FACTORY_RUNNER_URL`, `FACTORY_RUNNER_TOKEN`,
`FACTORY_CALLBACK_BASE_URL`, `FACTORY_INTERNAL_TOKEN`,
`FACTORY_PUBLISHER_SERVICE_ID=factory.publisher`,
`FACTORY_PUBLISHER_SECRET`, `SESSION_COOKIE_NAME=swhi_factory_session`,
`SESSION_CSRF_SECRET`, `FACTORY_MAX_CONCURRENT_JOBS`,
`FACTORY_MAX_ACTIVE_SUBAGENTS`, `FACTORY_MAX_MODEL_CALLS`, `FACTORY_MAX_TOKENS`,
`FACTORY_DEADLINE_MINUTES`, `FACTORY_MODEL_PROVIDER`, `FACTORY_MODEL`,
`FACTORY_VISUAL_MODEL`. **No `DEEPSEEK_API_KEY`.**

**factory-runner (Node 24)** — `FACTORY_RUNNER_HOST/PORT`,
`FACTORY_RUNNER_TOKEN`, `DEEPSEEK_API_KEY`, `FACTORY_MODEL_PROVIDER/MODEL/
VISUAL_MODEL`, `FACTORY_ARTIFACT_ROOT`, `FACTORY_WORKSPACE_ROOT`,
`FACTORY_DSH_HOME_ROOT`, `FACTORY_TEMPLATE_ROOT`, `FACTORY_SKILLS_ROOT`,
`FACTORY_HIDDEN_TEST_ROOT`, `FACTORY_CALLBACK_BASE_URL`,
`FACTORY_RUNNER_MAX_PARALLEL`, `FACTORY_REQUEST_TIMEOUT_MS` (default `360000`),
`FACTORY_RUNNER_HEADLESS`, `HOME=/data/app-factory/home`. No gateway,
DB, platform-internal or publisher secret is injected.

The API defaults `FACTORY_MAX_MODEL_CALLS`, `FACTORY_MAX_TOKENS` and
`FACTORY_DEADLINE_MINUTES` to `0`, which disables those job-wide limits. A
positive value enables the corresponding limit. Usage is recorded in both
modes. The runner stores checkpoints under `FACTORY_ARTIFACT_ROOT/checkpoints`.
Keep the artifact, workspace and DSH home volumes when replacing the runner.

**factory-gateway (Node 22)** — `GATEWAY_OFFICIAL_PORT_BASE/COUNT`,
`GATEWAY_PREVIEW_PORT_BASE/COUNT`, `GATEWAY_REGISTRY_PATH`,
`GATEWAY_SYSTEM_ORIGIN`, `GATEWAY_FACTORY_API_URL`,
`GATEWAY_INTERNAL_TOKEN`, `GATEWAY_TICKET_SECRET`, `GATEWAY_ARTIFACT_ROOT`,
`GATEWAY_CONTROL_PORT=3399` (internal), `GATEWAY_PUBLIC_HOST`,
`GATEWAY_ORIGIN_SCHEME`. `/health/live` is served on every artifact port and on
the control port; `/health/ready` is on the control port.

**swhi-web (Factory server `:8085`)** — nginx envsubst filter `^(CSP_FRAME_SRC_ORIGINS_[1-8]|SYSTEM_PUBLIC_ORIGIN|FACTORY_API_UPSTREAM)$`;
`FACTORY_API_UPSTREAM=factory-api:3004`, `SYSTEM_PUBLIC_ORIGIN`. Serves static releases from `runtime/web/app-factory/current`.

**platform-api additions** — `APP_FACTORY_INTERNAL_URL`,
`APP_FACTORY_INTERNAL_TOKEN`, `FACTORY_GATEWAY_TICKET_SECRET`,
`FACTORY_PUBLIC_HOST`, `FACTORY_ORIGIN_SCHEME`, `FACTORY_OFFICIAL_PORT_BASE/
COUNT`, `FACTORY_PREVIEW_PORT_BASE/COUNT`. `ALLOWED_APP_ORIGINS` /
`CSP_FRAME_SRC_ORIGINS_1`..`CSP_FRAME_SRC_ORIGINS_8` are regenerated by the deploy script.

## 5. Network and isolation trade-off

- `factory-api`, `factory-gateway`, `swhi-web` join the existing `internal`
  bridge only. Only `swhi-web` (`3080/3082/3083/3085`) and `factory-gateway`
  (`3110–3309`) publish ports.
- `factory-runner` joins **both** `internal` (to call `factory-api`) and
  `factory-runner-net`, a normal bridge. It needs outbound TLS to
  `api.deepseek.com` and the package registry; Docker's `internal: true`
  networks block that. **Trade-off:** the Runner is not network-isolated from
  arbitrary egress by Docker alone. Mitigations in place: no published ports,
  `read_only`, `cap_drop: ALL`, `no-new-privileges`, `pids_limit: 512`,
  `mem_limit: 4g`, `shm_size: 1gb`, `tmpfs /tmp`, no Docker socket/host
  home/platform secrets, and a dedicated volume. The image ships Playwright
  chromium + webkit for the QA stage; that increases attack surface, so treat
  browser egress and generated-code containment as first-class review items.
  Production hardening (egress firewall / model proxy / repo allowlist) is an
  operator step and is recorded as a Sprint validation
  item; do not claim network denial without it.
- The Runner process env contains `DEEPSEEK_API_KEY`; per
  `security.md` §2 the Runner must pass an explicit allowlist to DSH/tool child
  processes and must not expose the key to generated code or shell tools. If
  that cannot be guaranteed, use a controlled provider proxy before enabling
  factory jobs.
- DSH's pinned subprocess layer filters environment names containing `KEY`,
  `PASSWORD`, `SECRET`, or `TOKEN` before starting shell children. The DSH
  Landlock profile also denies `/proc` reads, preventing same-UID sessions
  from recovering peer process environments or file descriptors. Generated
  build/test commands use a separate explicit environment allowlist.
- Do not attach the BFF or gateway to `factory-runner-net`.
- Chromium runs as uid 10001 with `cap_drop: ALL`. On hosts that disable
  unprivileged user namespaces, Chromium's sandbox cannot start; the Runner's
  launch args may need `--no-sandbox` (code-level) or the host must enable user
  namespaces. Do not "fix" this by unconfining Docker seccomp for a container
  that executes generated code. WebKit does not need that sandbox path. The
  compose stack provides `shm_size: 1gb` for both engines.

## 6. Build, deploy and health

```bash
bash -n scripts/deploy-local.sh
pnpm deploy:local -- --factory      # sync + secrets + DBs/migrations + build + up + health
pnpm deploy:local -- --status       # compose ps
pnpm deploy:local -- --logs factory-runner
```

`--factory` also updates `platform-api` and refreshes `swhi-web` config (Origin allowlist,
service credentials, CSP and Publisher routes changed), publishes the `app-factory`
static bundle to `runtime/web/app-factory/`, and runs the platform migration before
Factory migrations. Health checks after deploy:
Factory UI `:3085/health/ready`, `factory-api /health/ready`,
`factory-runner /health/ready` (internal `docker compose exec`),
`factory-gateway /health/live` (control `:3399`, or a bound official port when
one exists), plus System `/health/ready`.
[`healthcheck.sh`](healthcheck.sh) probes the host-published endpoints.

Migrations:

```bash
# executed by deploy-local.sh (migrator role, inside the postgres network)
docker compose --env-file .env.local-server -f infra/compose.yml -f infra/compose.factory.yml \
  run -T --rm --no-deps -e "DATABASE_URL=postgresql://<migrator>:<pass>@postgres:5432/swhi_factory" \
  factory-api node services/app-factory/dist/scripts/migrate.js
```

## 7. Rollback, retention and recovery

- **Image / static rollback:** for UI-only rollback, run `pnpm deploy:local:rollback -- app-factory`;
  for backend rollback, check out the previous commit on the deploy host and
  re-run `pnpm deploy:local:factory` (or `docker compose up -d
  --force-recreate factory-api factory-runner factory-gateway` with
  the previous images). Migrations follow expand-contract; take a Factory DB
  backup before destructive migrations.
- **DB backup / restore drill:**
  ```bash
  docker compose --env-file .env.local-server -f infra/compose.yml \
    exec -T postgres pg_dump -U swhi_migrator -d swhi_factory --format=custom > factory.dump
  # restore only into an isolated database after approval; never overwrite prod blindly
  ```
- **Retention:** job workspaces, `dsh-home` and preview artifacts are cleaned by
  the service reconciler only after the retention window and when no active job
  or operation references them. Installed/releasable artifacts (`releases/`) are
  retained while a version is installed or remains a rollback target. Release
  evidence for uninstalled apps is retained for the operator-configured audit
  window; deletion is an explicit operator action.
- **Never** run `docker compose down -v` against this stack: it deletes the
  Factory volume (and PG data). `--down` preserves volumes by design.
- If the volume is lost, task workspaces/DSH sessions cannot be reconstructed;
  the DB contains control-plane state and lease/epoch fencing, so mark affected
  jobs `blocked`/`failed` rather than reusing stale checkpoints.
- Registry corruption: stop `factory-gateway` first, repair `registry.json` from
  the Publisher's DB state, then restart. The gateway must never serve artifacts
  not present in the verified registry.

## 8. Assumptions the service implementations must satisfy

1. **Root workspace / lockfile:** `@swhi/app-factory-contracts` and
   `@swhi/app-factory-service` must be importers in the root `pnpm-lock.yaml`
   (the BFF/UI images run `pnpm install --frozen-lockfile`). `runner/` is a
   nested, non-workspace package with its **own committed lockfile**
   (`package-lock.json` or `pnpm-lock.yaml`); its image fails closed without one.
   `gateway/` is also nested; it prefers its own lockfile but currently has zero
   runtime dependencies, so its image falls back to a warning + `npm install`
   until a lock is committed (commit one before adding runtime deps).
2. **BFF build:** `pnpm --filter @swhi/app-factory-service build` →
   `services/app-factory/dist/server.js` and
   `services/app-factory/dist/scripts/migrate.js`; `migrations/` copied to the
   runtime image. Health: `GET /health/live`, `GET /health/ready`. Port 3004.
3. **Runner:** Node 24, own lockfile, `dist/index.js` (or `src/index.ts` + a
   committed `tsx`), `GET /health/ready` on 3010, authenticated internal routes,
   fault-tolerant DSH home/workspace paths. It must fail closed when
   a job has neither a saved model connection nor a legacy `DEEPSEEK_API_KEY`.
   No gateway/DB credentials. The image installs
   Playwright chromium + webkit and their OS deps; the package must pin
   `playwright` in its lockfile.
4. **Gateway:** Node 22, `dist/index.js` (or `src/index.ts` + `tsx`); pre-binds
   listeners across `[official base, preview base+count)` (`20/20` by default)
   at startup (`bindAllPreallocatedPorts()`); `GET /health/live` on every bound
   listener plus the internal control port `3399`; tolerate a missing registry
   (`/health/ready` on `:3399` returns `503 degraded` until `registry.json` exists);
   serve only digest-verified
   artifacts from the read-only volume; exact CORS/CSP + host-only ticket
   cookies; no writes to `/data/app-factory`.
5. **UI:** package `@swhi/app-factory` (deployed as static release via `pnpm deploy:local:factory-web` into `runtime/web/app-factory/`),
   `vite build` → `apps/app-factory/dist`, API base `/api/v1`, same-origin
   `POST /api/v1/app-factory/auth/exchange`; no absolute BFF URL baked in.
6. **Health/CSP headers:** `swhi-web` (`:8085`) must let `SYSTEM_PUBLIC_ORIGIN` frame it
   (no `X-Frame-Options`), and generated app artifacts must allow only their
   assigned System Origin in `frame-ancestors`.
7. **Platform API:** consume the Factory internal env additions and maintain the
   exact-Origin allowlist, publisher namespace (`factory.generated.*`), preview
   descriptor endpoint and gateway access-ticket endpoint described in
   `v1-implementation-contract.md` §5.
8. **No test fixtures / hidden tests / demo accounts / model keys** in any
   production image. Hidden tests are read-only mounts, never copied into
   `dist` or `apps/app-factory/dist`.
