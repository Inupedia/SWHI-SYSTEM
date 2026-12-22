# ADR-023 · 企业上游 Token 受控桥接与 Production Management BFF 代理适配

- **状态**：已采纳
- **日期**：2026-12-15
- **关联**：[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-022](ADR-022-enterprise-login.md)

## 背景与目标

生产项目管理应用（`production.management`）需要接入外部企业后端（RuoYi-Vue-Plus 网关，涵盖 `sw-pm` 项目管理、`system` 只读基础数据子集与 `resource` OSS 文件能力）。为维持 SWHI-SYSTEM「零前端暴露上游凭据、严格最小权限、同源 Cookie/CSRF 隔离」的安全基线，本 ADR 定义跨服务上游 Token 桥接协议与 `production-api` 白名单 BFF 代理适配边界。

## 决策

### 1. 服务端受控上游 Token 桥接（`services/platform-api`）

- **安全铁律**：上游企业 Bearer Token 永不下发给浏览器、永不写入前端存储，仅允许经内网 `/api/v1/internal/*` 通道由受信任业务后端领取。
- **内部接口**：新增 `POST /api/v1/internal/business-sessions/upstream-token`（复用 `x-swhi-service-id` + `x-swhi-service-secret` 常量时间服务鉴权与 `businessSessionId` + `appId` + `audienceOrigin` 绑定校验）。
- **显式服务能力白名单**：`INTERNAL_SERVICE_CREDENTIALS` 条目新增 `allowEnterpriseUpstreamToken` 布尔能力开关，**默认 `false`**；未显式开启授权的业务服务一律返回 `403 UPSTREAM_TOKEN_NOT_ALLOWED`。部署 `production.management` 接入企业上游时，须在其凭据条目中显式配置 `"allowEnterpriseUpstreamToken": true`。
- **认证源与认证域校验**：仅 `AUTH_PROVIDER=enterprise` 且关联用户 `auth_realm === config.enterprise.realm` 时放行；本地 Argon2id 模式返回 `409 ENTERPRISE_AUTH_NOT_ENABLED`，跨 `realm` 不匹配返回 `403 ENTERPRISE_REALM_MISMATCH`。
- **会话与授权活性实时核验**：关联 `session_families`、`sessions`、`users`、`apps`、`app_grants` 必须全部有效，且**锁屏状态（`locked_at IS NOT NULL`）必须拒绝（`423 SESSION_LOCKED`）**；会话/用户/授权失效返回 `401 SESSION_INACTIVE`。
- **最小载荷、坏密文自愈与日志零泄露**：仅返回 `{ accessToken, expiresAt, enterpriseRealm }` 且强制 `Cache-Control: no-store`；若 `sessions.upstream_token_enc` 为空或 AES-256-GCM 解密失败，立即将该列置空自愈并返回 `401 UPSTREAM_SESSION_EXPIRED`；Fastify 日志 `redact` 规则覆盖 `accessToken`、`upstream_token_enc`、`authorization` 与 `x-swhi-service-secret`。

### 2. 白名单受控 BFF 代理（`services/production-api`）

- **域映射与会话保护**：在独立封装的 Fastify 插件内挂载 `/api/v1/ext/*`，映射为：
  - `/api/v1/ext/pm/*` → `/sw-pm/*`（放行 `GET`/`POST`/`PUT`/`DELETE`）
  - `/api/v1/ext/system/*` → `/system/*`（**仅放行 `GET`**，且仅限 `/system/dict/**`、`/system/user/**`、`/system/dept/**` 只读子集，严禁写操作及 `role`/`menu`/`config` 等管理路径）
  - `/api/v1/ext/resource/*` → `/resource/*`（仅放行 `/resource/oss/**` 业务上传/分片/查询/下载端点，严禁 `/resource/sms/**`、邮件、微信及 `/resource/oss/config/**`、`/resource/ossConfig/**`）
- **锁屏/登出即时失效**：所有 `/api/v1/ext/*` 请求全量复用 `requireBusinessSession(..., { forceVerify: true })`（同源 Cookie、非 GET 强验 `Origin` + `X-CSRF-Token` 及实时平台状态校验）。服务端内存中的短生命周期 Token 缓存强制 `TTL ≤ 15s`、限容防泄漏、永不落盘，并按 `platformBusinessSessionId` 与 `sessionTokenHash` 双索引，遇锁屏、登出、会话失效或上游 `401` 时即时淘汰。
- **反 SSRF / 反路径穿越 / 反重定向**：对原始 `request.raw.url` 拒绝 `.`/`..`、`%2e`/`%2f`/`%5c`（含双重编码 `%252e` 等）、`\`、空字节、ASCII 控制字符、`//`、`://`、`@` 与 CRLF；构造上游 URL 后二次校验 `targetUrl.origin === baseUrl.origin`；上游 `fetch` 强制 `redirect: 'manual'`，收到 3xx 直接返回 `502 UPSTREAM_REDIRECT_BLOCKED`。
- **配置与向后兼容**：默认使用 `ENTERPRISE_BASE_URL`，支持按微服务以 `ENTERPRISE_PM_BASE_URL` / `ENTERPRISE_SYSTEM_BASE_URL` / `ENTERPRISE_RESOURCE_BASE_URL` 覆盖，并支持转发 `ENTERPRISE_APP_ID`（`appid`）与 `ENTERPRISE_CLIENT_ID`（`clientid`）。未配置上游地址时 `/api/v1/ext/*` 返回 `503 UPSTREAM_NOT_CONFIGURED`，原有 8 条原生路由与离线 OpenAPI 导出保持 100% 兼容。
- **头清洗**：请求头采用严格白名单（仅注入 `Authorization: Bearer <token>`、`appid`/`clientid`、`content-type`、`accept`、`x-request-id` 及流式所需 `content-length`/`range`，剥离浏览器 `cookie`、`x-csrf-token`、`host` 与客户端自带 `authorization`）；响应头同样采用白名单，剥离上游 `set-cookie`、`www-authenticate` 与 hop-by-hop 头，并设置 `Cache-Control: no-store`。

### 3. RuoYi 协议三项适配与反向代理配置

1. **Snowflake 64 位 `int64` 词法级无损保真**：通过独立 RFC 8259 逐字符词法状态机扫描原始 JSON 文本（无脆弱正则），准确跳过含 `\"`/`\\` 转义的字符串字面量，仅将超出 `[Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]` 的整数字面量无损转为十进制字符串后再 `JSON.parse`，浮点数与安全整数保持 `number`。
2. **RuoYi `HTTP 200 + code !== 200` 业务错误映射**：顶层数字 `code !== 200` 绝不透传 HTTP 200，统一映射为标准 HTTP 状态码与 SWHI 错误信封 `{ error: { code, message, requestId, upstreamCode } }`（`401` → `401 UPSTREAM_UNAUTHORIZED` 并淘汰缓存、`403` → `403 UPSTREAM_FORBIDDEN`、其余非 200 业务码映射为 4xx/`502` 并保留清洗后的 `msg` 与 `upstreamCode`）。
3. **OSS 流式上传与下载**：通过封装插件注册 `multipart/form-data` 与 `application/octet-stream` 零缓冲流式解析器（带字节上限流控），下载直接以 `Readable.fromWeb` 流式透传且跳过 JSON 解析；同步更新生产管理反向代理配置（原独立 `infra/proxy/nginx.production-management.conf.template` 已随 `swhi-web` 统一静态网关收口迁移至 `infra/web/conf.d/production.conf.template`），屏蔽 `/api/v1/internal/` → `404`，并为 `/api/v1/ext/resource/` 开启 `client_max_body_size 100m`、`proxy_request_buffering off`、`proxy_buffering off` 与 `300s` 超时。

### 4. OpenAPI 契约隔离边界

- `/api/v1/internal/business-sessions/upstream-token` 标记 `schema: { hide: true }`，不暴露进入 `contracts/openapi/platform-api.json`。
- `/api/v1/ext/*` 作为通用受控透传网关路由同样标记 `schema: { hide: true }`，确保 `contracts/openapi/production-api.json` 稳定描述 Production Management 原生契约且 `pnpm check:openapi` / `pnpm check:api-types` 零漂移；外部企业接口的类型化 OpenAPI 契约将按既有 `packages/api-client` 机制独立落盘至 `contracts/openapi/legacy/*.json`。
