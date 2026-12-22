# SWHI System 现役状态与近期演进（docs/progress.md）

> **最后更新**：2026-12-22  
> **维护规则**：本文件仅维护**现役子系统状态矩阵**与**最近关键里程碑滚动摘要**（上限 ≤ 150 行，由 `pnpm check:docs` 自动守护）。早期阶段历史请直接查阅 `git log` 与 [`docs/adr/`](adr/)（ADR-001 ~ ADR-033）。

## 1. 现役子系统状态矩阵

| 子系统 / 域 | 代码入口 | 状态 | 权威规格与决策 |
|---|---|---|---|
| **桌面宿主与无头内核** | `apps/system`、`packages/system-core`、`packages/system-runtime` | **现役稳定** | [架构总览](architecture/overview.md)、[ADR-003](adr/ADR-003-core-store-and-lifecycle.md)、[ADR-004](adr/ADR-004-application-host-and-trust-boundary.md)、[ADR-021](adr/ADR-021-system-motion-and-desktop-ux-2.md) |
| **设计系统与主题引擎** | `packages/system-ui`、`packages/system-theme`、`packages/system-theme-adapters` | **现役稳定** | [DESIGN.md](../DESIGN.md)、[组件 API](design/component-api.md)、[ADR-033](adr/ADR-033-theme-system-v3-dynamic-immersion-skins.md) |
| **桌面小组件体系 V2** | `packages/system-core/src/widgets`、`packages/system-sdk/src/widgets.ts`、`packages/system-ui/src/widgets` | **现役稳定** | [SDK 接入指南](sdk/integration-guide.md)、[ADR-012](adr/ADR-012-widget-registry-and-todo-provider-boundary.md)、[ADR-024](adr/ADR-024-desktop-widget-system-v2.md) |
| **平台认证、权限与核心 API** | `services/platform-api`、`packages/system-contracts`、`packages/service-kit` | **现役稳定** | [威胁模型](security/threat-model.md)、[ADR-005](adr/ADR-005-auth-session-and-lock.md)、[ADR-011](adr/ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-022](adr/ADR-022-enterprise-login.md) |
| **生产项目管理与上游 BFF** | `apps/production-management`、`services/production-api`、`packages/production-domain`、`packages/api-client` | **现役演进**（宿主企业模式 + 统一 Files/OSS 双桥接 + P06–P21 离线对照） | [PM 产品规格](../apps/production-management/PRODUCT.md)、[PM 架构](app-design/production-management-architecture.md)、[Legacy OpenAPI 同步](guides/legacy-openapi-sdk-sync.md)、[ADR-023](adr/ADR-023-enterprise-upstream-bff-bridge.md)、[ADR-027](adr/ADR-027-unified-files-platform-and-oss-bridge.md) |
| **统一文件中心与工程协同** | `apps/files`、`services/file-api`、`services/file-preview`、`packages/file-service-core` | **现役稳定**（平台化基础设施 + ReBAC/统一授权/服务端水印） | [资源架构](architecture/resource-architecture.md)、[存储架构](architecture/storage-architecture.md)、[备份与回滚](ops/files-backup-and-rollback.md)、[ADR-013](adr/ADR-013-resource-and-vfs-architecture.md)、[ADR-025](adr/ADR-025-files-engineering-collaboration-lifecycle.md)、[ADR-027](adr/ADR-027-unified-files-platform-and-oss-bridge.md)、[ADR-032](adr/ADR-032-files-rebac-and-unified-grants.md) |
| **即时通讯与协作消息（Message）** | `apps/message`、`services/message-api` | **现役稳定**（成熟 IM 会话/消息能力 + Outbox/`LISTEN` 多实例 SSE 补发与已读回执/输入态 + 全局检索/资产聚合/跨设备草稿 + 入群历史双截断 + 跨应用触达闭环 + 智能体四层预留槽位） | [ADR-028](adr/ADR-028-collaboration-foundation-and-consistency.md)、[ADR-029](adr/ADR-029-message-collaboration-and-external-tools.md)、[ADR-030](adr/ADR-030-message-maturity-and-agent-slots.md)、[ADR-032](adr/ADR-032-files-rebac-and-unified-grants.md) |
| **App Factory V1** | `apps/app-factory`、`services/app-factory`（含 Node 24 `runner/` 与 `gateway/`） | **现役稳定（V1）** | [Factory 架构](app-factory/architecture.md)、[工程工作流](app-factory/engineering.md)、[安全边界](app-factory/security.md)、[验收规格](app-factory/acceptance.md)、[ADR-016](adr/ADR-016-app-factory-runtime-and-release.md)~[ADR-020](adr/ADR-020-factory-consistency-and-prototype-preview.md) |
| **网关与联调诊断控制面** | `apps/dev-diagnostics`、`services/platform-api/src/diagnostics`、`services/production-api/src/ext` | **现役按需开启**（`DIAGNOSTICS_ENABLED`） | [ADR-026](adr/ADR-026-dev-diagnostics-app.md)、[部署与恢复手册](ops/deployment-and-recovery.md) |
| **部署网关与工程治理门禁** | `infra/`、`scripts/deploy/`、`scripts/check-*.mjs`、`.githooks/` | **现役稳定** | [AGENTS.md](../AGENTS.md)、[部署与恢复手册](ops/deployment-and-recovery.md) |

## 2. 近期关键里程碑（Rolling Highlights）

- **2026-12-22 · Theme System v3 全维动态沉浸皮肤体系（ADR-033）**：取代旧版 v2 静态配色/壁纸与节日叠加层，落地五套日夜双态动态世界纯图立体皮肤（竹韵熊猫 `panda`、暖阳柴犬 `shiba`、沧澜江豚 `jiangtun`、赛博机甲猫 `cyber-cat`、国风锦鲤 `koi`，全套 200 份自产透明 WebP + 20 枚 32×32 PNG 硬件光标，零手绘粗糙矢量图）；在严守「系统外壳沉浸、业务内区零侵入、Dock/非聚焦窗零多余挂件」与 WCAG AA 对比度红线的前提下，补齐昼/夜双态交互场景 WebP 壁纸（3 热点 + 鼠标视差）、聚焦窗顶角轻量化耳饰、标准圆形交通灯、纯净微染毛玻璃 Dock、Spotlight 探头视线跟随、登录/锁屏密码遮眼交互、单只 8 姿态双栖互动桌宠（壁纸热点/真实小组件卡片栖息弹跳 + 聚焦窗肩停靠 + 拖拽提拎）、跨源可信内置 32×32 PNG 硬件光标、聊天 18 枚 Unicode 主题 WebP 表情贴纸与 4 项沉浸/一键专注开关，并保持旧版偏好无损迁移。
- **2026-12-22 · 水利水电协同文件权限架构、统一授权表与服务端水印（ADR-032）**：落地物理对象内容寻址收后去重、ReBAC 多维权限主体（部门、上级部门负责人向下只读穿透、项目专业角色跨专业只读与本专业写隔离、会话 `visible_from_seq` 入群历史消息与附件双截断）、统一授权表 `fs_grants`（取代并移除旧 `fs_shares` 与 `fs_resource_links.authorized_*`，支持版本锁定、授权人失权不击穿收件人与所有者兜底撤销）、实时强制约束（MAC 密级/禁外发/归档冻结）及四档访问权限 + PDF/PNG/DXF/文本服务端字节级水印与 `/access-explain` 可解释诊断。
- **2026-12-22 · Theme System v2 完整视觉语言体系（ADR-031）**：将主题系统从单纯换色重构为五套差异鲜明的完整视觉语言（经纬 / 宣纸 / 石墨 / 青山 / 指挥舱），扩展 `--swhi-*` 至圆角、自托管 OFL 字体（思源宋体标题子集、JetBrains Mono）、阴影、三档控件密度（28/32/36 · 32/36/40 · 36/40/44px）与动效物理；新增 7 类白名单签名组件 CSS 配方、5 套浅/深双版专属 WebP 壁纸与 3 套矢量备选壁纸、农历/公历自动节日氛围叠加层，并拆分 `builtin.ts`（1100→33 行）与 `ThemeEffects.tsx`（638→415 行）压低棘轮基线。
- **2026-12-22 · Message 即时通讯成熟化、跨应用触达、多实例实时链路与效率体系（ADR-030）**：支持会话置顶、免打扰分级、归档、群公告管理、24 小时内消息编辑、单条/多条跨会话转发、群主 `@所有人` 与纯 React 安全 Markdown/代码块渲染；贯通平台内部服务凭证通知投递、`system.message` 未读/提及桌面小组件、未读 `@我` Todo Provider 与宿主 Dock 实时未读角标；升级实时链路为 PostgreSQL Transactional Outbox + `LISTEN/NOTIFY` 多实例扇出、`Last-Event-ID` 断线精确补发、`msg_conversation_members` 反范式未读计数器、O(1) 前端列表增量合并、批量缓存 SSE 会话复核器、瞬态正在输入提示与单聊/群聊实时已读回执浮层；补齐按权限与 `visible_from_seq` 截断边界隔离的跨会话全局检索、文件/链接/任务聚合视图、用户私有跨设备草稿同步及快捷键速查面板；在数据、契约、SSE 事件与界面四层冻结智能体扩展插槽（零模型接入、灰显「即将开放」），持续拆分近阈值模块压低 >500 行大文件棘轮基线。
- **2026-12-22 · 全栈架构治本加固与工程治理闭环**：沉淀 `@swhi/service-kit` 统一 5 个后端服务的 HMAC-SHA256 CSRF、会话/Origin 校验、PG 连接池与咨询锁迁移器（消除 `message-api` 硬编码 CSRF 与无锁迁移风险）；收敛 `platform-api` 协作 Provider 配置注入与降级透传；拆分 `HostRpcBridge`、`apps/files/src/api.ts` 及 4 个 >1000 行后端路由/发布模块（>1000 行巨石由 29 降至 21）；下沉标准表单目录至 `@swhi/production-domain` 并在全部官方前端接入构建期 Rollup 隔离门禁（零 Mock/演示数据进入生产产物）；统一 PM 工具链至全仓 TypeScript 5.8 / Vitest 3 / ESLint；升级 `check:ratchet` 逐文件锁定 >500 行阈值及 `check:docs` 目录完整性校验。
- **2026-12-18 · 统一文件平台化、企业 `wg-api` 默认托管存储热切换与动态 NAS 管理（ADR-027）**：下沉 `@swhi/system-ui` `FileAttachmentField` 与 `@swhi/system-sdk` HTTP 数据面桥接，补齐 `fs_project_spaces` 9 类水利工程项目目录自动初始化与 `holdId` 提资锁；新增 `WgOssStorageAdapter`（企业环境默认直连 `wg-api` `/resource/oss/*` 并免二次上传共享 `ossId`）与 `DynamicManagedStorageAdapter` 前缀兼容热切换（`wg_oss / s3 / posix`），并在系统设置「存储管理」支持在线切换存储引擎及可视化增删改查群晖 DSM / SMB 外部 NAS（员工在文件中心按各自账号登录）。
- **2026-12-18 · 全仓长效治理与死代码/活文档防线升级**：确立 Living Docs Only 制度（清理 22 MB 历史 `docs/archive/`、冻结阶段计划与 44 MB 非 CI 本机截图），落地全仓 AST 死代码/未用依赖门禁 `pnpm check:unused`、坏指标防膨胀棘轮 `pnpm check:ratchet`、文档路径存活与体积预算门禁 `pnpm check:docs`、全仓统一 Lint（串联 PM `oxlint`）及 `.githooks/pre-commit` 秒级本地拦截。
- **2026-12-18 · 外观细节打磨与动态主题氛围**：移除顶部皮肤条纹与默认渐进模糊，合并重复设置项，补齐滚动区清晰边界与动态主题边框/氛围效果。
- **2026-12-18 · 网关与联调诊断应用（ADR-026）**：新增默认关闭的 `apps/dev-diagnostics`（`:5178` / `:3086`）与 `/api/v1/diagnostics/*` 双闸门控制面，支持 6 级链路自检、300 条脱敏追踪环缓冲与只读白名单探针试调。
- **2026-12-18 · Files 工程协作生命周期深化（ADR-025）**：完成 `files.ts` / `App.tsx` 模块化拆分，落地三阶段提资保留锁（`fs_submission_holds`）、目录级 ACL（`deny > allow`）、CAD/WPS Checkout/Checkin 独占锁、事务型 Outbox SSE 补发与跨专业版本依赖影响标记。
- **2026-12-18 · Widget System V2（ADR-024）**：落地 `sm/md/lg` 三尺寸规范、无头二维最小扰动碰撞网格引擎、脱离 React 生命周期的 `WidgetDataCacheStore`、多实例配置以及 `@swhi/system-sdk/widgets` 声明式 SDK。
- **2026-12-17 ~ 18 · 多端口静态网关、PM 宿主硬化与 Legacy OpenAPI 自动同步**：收敛统一 `swhi-web` 静态原子发布/秒级回滚与 `pnpm dev:web` 零 Docker 开发；落地 `pnpm openapi:sync:legacy`、单跳 `trustProxy`、企业模式演示数据隔离与宿主态零 `mockDatabase` 泄漏守护。

## 3. 权威现役文档索引

- **工程、产品与设计**：[`README.md`](../README.md) · [`AGENTS.md`](../AGENTS.md) · [`PRODUCT.md`](../PRODUCT.md) · [`DESIGN.md`](../DESIGN.md) · [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)
- **架构与设计细则**：[`docs/architecture/overview.md`](architecture/overview.md) · [`docs/architecture/resource-architecture.md`](architecture/resource-architecture.md) · [`docs/architecture/storage-architecture.md`](architecture/storage-architecture.md) · [`docs/design/component-api.md`](design/component-api.md)
- **SDK、契约与安全**：[`docs/sdk/integration-guide.md`](sdk/integration-guide.md) · [`docs/guides/legacy-openapi-sdk-sync.md`](guides/legacy-openapi-sdk-sync.md) · [`docs/security/threat-model.md`](security/threat-model.md)
- **部署与备份恢复**：[`docs/ops/deployment-and-recovery.md`](ops/deployment-and-recovery.md) · [`docs/ops/files-backup-and-rollback.md`](ops/files-backup-and-rollback.md)
- **架构决策记录**：[`docs/adr/`](adr/)（ADR-001 ~ ADR-033）
