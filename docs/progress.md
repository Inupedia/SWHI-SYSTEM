# SWHI System 实施进度（docs/progress.md）

> **基准计划**：`plan.md` v1.0 + Phase 1.1 架构审阅整改（基于提交 `829572c`）  
> **最后更新**：2026-12-15
> **阶段状态**：Phase 3（F01–F07）、Phase 3.1（文件底座加固）、Phase 3.2（平台级 Theme System 重构 T01–T07）与 **UX2 / UX2.1（System Motion & Desktop UX 2.1）** 已完成并完成真实 PostgreSQL + Chromium 实机验收。**文件系统新应用轨道（FS-S0…）已启动**（[ADR-022](adr/ADR-022-file-system-app-and-independent-vfs.md)、[FS-plan](sprints/FS-plan.md)、[FS-validation](sprints/FS-validation.md)）。

## FS · 独立「文件系统」应用（FS-S0 起）

落地共享 `file-service-core` + 薄 Facade、`resource.*` Intent Session、双点 `allowFileActions` 白名单、`@swhi/file-system-*` 包、`apps/file-system`（`:5177`/`:3086`）与 `services/filesystem-api`（`:3005`）。增量：demo 企业目录列表 / Journal SSE；Host→Picker Intent；nginx + deploy-local Origins/凭证/`--filesystem`；Playwright smoke（服务未起则 skip）；**FS-S4.7–S5 / HF / UI-align / geom-lookalike**；**FS-arke-assets**（授权引入 Arke files/icons SVG、近直角、无底栏、顶栏对齐）。详见 [FS-validation](sprints/FS-validation.md)、[FS-gap-arke](sprints/FS-gap-arke.md)。

## AUTH-01 · 企业账号登录与菜单权限同步

Platform API 已接入企业账号密码登录、可信身份建档、锁屏解锁，以及基于企业独立应用菜单树（`GET /system/menu/getRouters`）的 SWHI App 授权与 App 内细粒度权限（`app_grants.granted_permissions`，`0007_app_grant_permissions.sql`）同步；`@swhi/system-sdk` 已扩展 `session.getPermissions()` 与 `hasPermission()`，Launch Ticket 兑换同步透出 `grantedPermissions`，并完成前端登录/目录水合容错、启动台空态刷新、锁屏与子应用 `enterpriseLogin` 展示对齐。参见 [计划](sprints/AUTH-01-plan.md)、[验证记录](sprints/AUTH-01-validation.md) 和 [ADR-022](adr/ADR-022-enterprise-login.md)。

## UX2.2 · UI/UX 细节修复

基于 `a500be3` 的代码级 UI/UX 审查完成修复（[计划](sprints/UX2.2-plan.md)、[验证记录](sprints/UX2.2-validation.md)、ADR-021 §4.1）：最小化飞行期改用不透明无描边材质（修复“未到图标先出白边”）、Genie 裁剪上移、透明度后移、最大化态最小化不再跳 6px；统一为单一 `SegmentedControl`（替换系统内 7 处无面板 Tabs，修复控制中心选项无边框）；`Projects` 空状态在结果区居中且 0 条隐藏分页（第二版：`Empty fill` + `theme.css` 拉伸规则，主结果区为空时平铺整块区域，覆盖生产管理 14 处、文件应用 2 处、应用工厂 1 处与 `SelectionListEmpty`）；Dock 几何缓存失效与加载期持续弹跳；清零 `transition-all` 并新增门禁；合并应用启动两段加载画面；Mission Control 悬停改为轻微放大。门禁、lint、typecheck、27/27 测试、构建、产物扫描 PASS；Chromium E2E 新增 2 例 PASS，Mission Control 帧数断言在 15 例整套连跑中 **FLAKY**（单独/子集与基线一致），`Projects` 空状态 E2E 与 WebKit **NOT RUN**。

## UX2.1 · Desktop UX 2.1 精细化重构与实机验收

在 UX 2.0（`639cb44`）基础上完成精细化重构（[ADR-021](adr/ADR-021-system-motion-and-desktop-ux-2.md)、[计划](sprints/UX2.1-plan.md)、[验证记录](sprints/UX2.1-validation.md)）：拆分窗口 5 层结构实现零常态 `clip-path` 与无裁切外阴影，抽取 `useWindowMotion` 统一普通窗口与设置窗口并支持最大化→最小化→恢复全路径连续打断；新增 `dock.minimizeEffect`（默认高质量等比 Scale + 可选 14 顶点多阶段弯曲 Genie）与最小化 `inert` 焦点隔离；重构 Dock 3.0 为集中式 `O(n)` 前缀和与几何缓存引擎；落地复用真实挂载 `WindowFrame` 的**真窗口 Mission Control**（已最小化/挂起降级底部托盘）与 Web 安全 `Alt+\`` 应用切换器；移除标题栏冗余嵌套模糊满足多窗口合成预算。全仓边界、设计门禁、ESLint（0 warnings）、18 包 TypeScript、27/27 Turbo 测试（含真实 PG 16 `platform-api`）、18 包构建、产物洁净度扫描，以及 Playwright Chromium 13/13 实机测试（`design-system` 9/9 + `motion-ux2` 4/4；Dock 扫过实测 `P95=16.7ms`）全部 PASS。

## AF-S15 · App Factory 可靠性收敛、多轮回归与设计原型预览

围绕架构与代码审查 P0/P1 整改项完成交付：修复任务完成/取消行锁竞争与原子提交、落地跨库发布补偿与启动/周期对账、升级 Gateway 深度资源健康检查、补齐多轮修改累计产品规格与独立审查/回归校验、开放 Design 阶段隔离原型预览、新增管理员持久化预算策略与创作工作台优化（[ADR-020](adr/ADR-020-factory-consistency-and-prototype-preview.md)、[计划](sprints/AF-S15-plan.md)、[验证记录](sprints/AF-S15-validation.md)）。全仓门禁（boundaries/lint/typecheck/test/build）、PostgreSQL 16 迁移与 Node 24 Runner 69/69 隔离测试全绿；并在本地运行环境以真实 DeepSeek 模型完成了「20关卡的马里奥游戏」（`factory.generated.fbnxf2wetk` v0.1.0）从生成、双浏览器与视觉验收、隔离预览、正式安装到 Launchpad 启动试玩（5 世界 20 关）的全链路闭环，期间定位并修复了本地中继 `prototype-preview` 转发与平台/宿主预览描述符 `stage` 严格校验两处实机缺陷。

## AF-S14 · DSH Runner

本地已更新分级调度、会话交接与用量记录。Runner 50 项测试通过，真实模型对照尚未运行。全仓检查的失败与阻塞项见[验证记录](sprints/AF-S14-validation.md)，对照方法见[计划](sprints/AF-S14-plan.md)。

## 阶段总览

| Sprint | 名称 | 状态 | 计划文档 | 验收文档 | 核心结果 |
|---|---|---|---|---|---|
| S0 | 上游验证与架构基线 | **DONE** | [S0-plan.md](sprints/S0-plan.md) | [S0-validation.md](sprints/S0-validation.md) | T01 PASS；固定 4 个上游 commit，完成许可/资产审计与 6 张基线截图，落盘 ADR-001 与 `THIRD_PARTY_NOTICES.md` |
| S1 | Monorepo 与工程基线 | **DONE** | [S1-plan.md](sprints/S1-plan.md) | [S1-validation.md](sprints/S1-validation.md) | T02/T03 PASS；8 个 workspace 包、边界检查脚本、ESLint 约束与 CI 全部绿灯 |
| S2 | Headless Core 与 React Bindings | **DONE** | [S2-plan.md](sprints/S2-plan.md) | [S2-validation.md](sprints/S2-validation.md) | Core 纯 Node 单测全绿（Stmts 95.56% / Branch 81.58%），完成状态机、服务容器与 React bindings |
| S3 | 真实 Platform API 与 Web Runtime | **DONE** | [S3-plan.md](sprints/S3-plan.md) | [S3-validation.md](sprints/S3-validation.md) | 真实 PG 16 迁移与安全集成测试全绿（T04–T08/T16/T18/T22/T23） |
| S4 | System Shell 产品化 | **DONE** | [S4-plan.md](sprints/S4-plan.md) | [S4-validation.md](sprints/S4-validation.md) | 完成全部桌面 Shell、真实登录/锁屏、偏好同步、Dock/Launchpad/Spotlight/Settings，`pnpm check` 全绿 |
| S5 | SDK + Application Host | **DONE** | [S5-plan.md](sprints/S5-plan.md) | [S5-validation.md](sprints/S5-validation.md) | `@swhi/system-sdk`、`HostRpcBridge` 对抗测试（T14/T15）、`EmbeddedAppHost` 与独立 origin 测试应用全部绿灯 |
| S6 | Widgets / Notifications / AI 占位 | **DONE** | [S6-plan.md](sprints/S6-plan.md) | [S6-validation.md](sprints/S6-validation.md) | WidgetHost 5 种渲染器与增删排序、真实持久化通知中心与系统级 AI 占位全部绿灯 |
| S7 | 系统验收与初始发布交付 | **DONE** | [S7-plan.md](sprints/S7-plan.md) | [S7-validation.md](sprints/S7-validation.md) | 完成初始 Chromium + WebKit E2E、50 并发压测与隔离库恢复演练 |
| **S8** | **Phase 1.1 系统硬化与业务接入就绪** | **DONE** | 架构审阅整改项（P0-01~P2） | [S8-hardening-validation.md](sprints/S8-hardening-validation.md) | 修复 CI 假绿与测试库隔离（P0-01）、新增 Launch Assertion Ticket 与 ADR-011（P0-02）、显式 `trustMode`（P0-03）、`sessionEpoch`/`windowGeneration` 重载重握手与锁屏冻结（P0-04）、Core 按域拆分（P1-01）、动态受控 Widget Registry 与统一 Todo 契约 ADR-012（P1-02/P1-03）、动态 CSP 与私有配置解耦（P1-04）、Dock Tooltip 修复与真机 Chromium+WebKit E2E 全量 PASS |
| **P2-R1** | **Phase 2：Production Management 全量无损迁移与 SDK 接入** | **DONE** | [production-management-architecture.md](app-design/production-management-architecture.md) | [production-management-prd-migration-matrix.md](migration/production-management-prd-migration-matrix.md) | 按用户确认的方案 A 将原版 `swhi-production-management` 全部 P01–P21 功能与原版 macOS 26 白色界面无损迁入独立 Origin 应用 `apps/production-management`；新增非侵入式 `@swhi/system-sdk` 桥接（动态标题、深链、暗色同步、统一 `⌘K` Spotlight 命令注册与透传），去除宿主模式下冗余 App 内角色/权限切换，修复跨源 iframe（OOPIF）下 React 19 `<ViewTransition>` 崩溃 |
| **P2.1** | **Phase 2.1：纵向业务后端、统一认证与 3 态资源生命周期** | **DONE** | [production-management-architecture.md](app-design/production-management-architecture.md) | [phase2-1-baseline.md](perf/phase2-1-baseline.md) | 落地独立 `services/production-api` + 隔离库 `swhi_production` 并正式接入 `@swhi/production-domain` 权威校验；打通 ADR-011 Launch Ticket → `HttpOnly` 业务会话闭环、P0-01 服务端分页项目 API、ADR-012 脱离窗口实时 Widget/Todo Provider；落地 `active / idle / unloaded` 3 态资源生命周期 |
| **P2.1-R2** | **P2.1 深度审阅整改与 InupediaOS 统一视觉** | **DONE** | [production-management-architecture.md](app-design/production-management-architecture.md) | [phase2-1-baseline.md](perf/phase2-1-baseline.md) | 修复用户级数据权限隔离（`0002_s01_data_scopes.sql`、`403` 越权拒绝、按用户隔离 Widget/Todo Provider）、Production Management `Projects.tsx` 完整消费真实服务端 DTO 与导出且认证态禁止静默回退 Mock、快速切号 Cookie 身份强一致与 `?forceVerify=1` 实时核验、禁用不安全 5 分钟自动卸载、新增直连真实 PostgreSQL 的 `production-api.pg.test.ts` 与 5 轮 P50/P95 + OS RSS + 15 轮开关基线实测；统一全系统 `favicon.svg` 图标、**InupediaOS** 署名与 Production Management `DESIGN.md` 浅/深色视觉体系 |
| **P3-F01~F07** | **Phase 3：统一资源与文件底座（VFS + File Service + Files App）** | **DONE** | [files-plan.md](sprints/files-plan.md) | [ADR-013](adr/ADR-013-resource-and-vfs-architecture.md) | 完成 3 层文件底座建设：① `@swhi/system-contracts` 新增 `ResourceRef / StorageLocation / FileNode / FileHandler` 资源契约（零二进制过 SDK `MessagePort`）；② 独立微服务 `services/file-api`（隔离库 `swhi_files`）+ 可插拔 `StorageAdapter`（`ManagedPosixStorageAdapter` 托管分片读写 + `MountedDirectoryAdapter` 企业 NAS 只读外部挂载与 `dev:ino` 指纹同步）、RFC 9110 HTTP Range `206` 流式传输、严格逐用户 ACL 隔离与 ADR-012 Files Widget Provider；③ 独立 Origin Finder 应用 `apps/files`（`:3083`）支持 5 类企业空间、企业 NAS 挂载、本地电脑（File System Access API + `webkitdirectory` 降级，零上传预览）、真实 `pdfjs-dist` 分页 Canvas Quick Look / CSV 表格 / Markdown / 图片 / 音视频预览、上传、右键菜单、回收站与暗色同步；真实 PG 集成测试（`file-api.pg.test.ts`）与实机 Playwright 端到端验收全量 PASS |
| **P3.1-H01** | **Phase 3.1：文件访问与存储一致性** | **PASS** | [实施计划](sprints/files-hardening-plan.md) | [验收记录](sprints/files-hardening-validation.md) | 共享授权、目录与回收站隔离、失败上传清理、永久删除重试、逐请求会话核验；修正 NAS 截断扫描的缺失判定；Local Server 已发布并通过 Chromium / WebKit 验收 |
| **P3.2-T01~T07** | **Phase 3.2：平台级 Theme System 重构与外观设置升级** | **DONE** | [ADR-015](adr/ADR-015-platform-theme-system.md) | [DESIGN.md](../DESIGN.md) | 落地无头主题引擎 `@swhi/system-theme`（DTCG Token、WCAG AA 对比度推导、`status.*`/`domain.*` 水利语义保护、revision 缓存）与跨框架适配器 `@swhi/system-theme-adapters`（原生 HTML / shadcn / Vue Element Plus / Ant Design / GIS）；彻底解耦主题、壁纸、强调色、材质、字号与高对比度；迁移宿主与全部独立 Origin 应用并重构带实时业务组件预览的「外观与壁纸」设置界面；同步建立根目录 `PRODUCT.md` 并完成 Impeccable 审计打磨与 Local Server 全量部署验收 |
| **P3.3-DS** | **平台设计系统收敛与视觉回归（UI/UX Refinement Phase 1–4）** | **IN PROGRESS** | [实施计划](sprints/design-refinement-plan.md) | [验收记录](sprints/design-refinement-validation.md) | 唯一组件入口与自动化约束、Theme Engine Token 覆盖与三材质、外观设置预设与三场景实时预览、Menubar/Dock/Launchpad/Window/Spotlight 收敛、Files 三层工具栏与 Production 统一表格、领域组件沉淀；新增 a11y/键盘/响应式/多窗口性能门禁与视觉回归基线 |
| **Files 功能修正** | **Files 专项评审** | **IN PROGRESS** | [实施计划](sprints/files-manager-plan.md) | [验收记录](sprints/files-manager-validation.md) | Local Server 已验证文件续传、分页操作、共享、工程查看器、图片跨页和 110.6 MiB PDF 按需读取。原生本地挂载、实体 NAS 待验收 |
| **AF-S1~S7** | **App Factory V1 基础设施** | **PARTIAL / DEPLOYED** | [总计划](app-factory/plan.md) | [最终验收记录](sprints/AF-final-validation.md) | 保留已有真实 DSH 计算器生成、双浏览器 40/40、预览/安装/启动/卸载证据；该结果不能证明通用生成、Reviewer 否决权或跨 Job 安全 |
| **AF-S8** | **App Factory 通用化、质量门禁与隔离整改** | **PARTIAL / BLOCKED** | [计划](sprints/AF-S8-plan.md) | [验收记录](sprints/AF-S8-validation.md) | 通用生产路径、动态验收、可信 gate、预算统计、NEG-06 跨 Job/只读隔离与子进程取消/超时已落地并通过；全部仓库门禁与系统 E2E 全绿，真机 QA 已验证独立 Reviewer 否决权。三类 App 完整生成/安装与 Preset A/B 待后续闭环 |
| **AF-S9** | **Harness Engineering 优化与 L1 真实交付** | **PASS（L1）/ PARTIAL** | [计划](sprints/AF-S9-plan.md) | [验收记录](sprints/AF-S9-validation.md) | P0：Ship→Build 自动返工、Visual/全调用实时预算、验收契约强制断言；P1：Engineering Pack、系统 UI 矩阵、确定性控件/主题门禁。真实 Job `f10d33b6` 生成任务清单 App `factory.generated.nkjw8l5dlm`，双浏览器 21/21、视觉审查 pass、工厂安装并在 Local Server Launchpad 启动，实机验证新增/优先级/完成/筛选/重载持久化；L2/L3 与上游 A/B 未执行 |
| **AF-S10** | **App Factory 工作台与 Harness 效率** | **PARTIAL** | [计划](sprints/AF-S10-plan.md) | [验收记录](sprints/AF-S10-validation.md) | 单侧栏工作台、统一 Composer、集中试用和安装、Visual Reviewer 隔离、UI 门禁调整、Job 19 原始会话拆解 |
| **AF-S11** | **App Factory 创建与交付** | **PARTIAL / DEPLOYED** | [计划](sprints/AF-S11-plan.md) | [验收记录](sprints/AF-S11-validation.md) | 简短需求、System 窗口试用、发布状态恢复、修改记录、版本验收证据与 Runner 组件 AST 校验已部署。Factory 登录后真实生成与 P1/P2 剩余项待验收。 |
| **AF-S12** | **App Factory 模型 API 配置** | **PARTIAL / LOCAL** | [计划](sprints/AF-S12-plan.md) | [验收记录](sprints/AF-S12-validation.md) | 管理员从工厂设置测试并保存 DeepSeek、阿里云百炼、Kimi 和智谱的开发及视觉模型配置。就地配置保留任务草稿和焦点，返回应用列表保留筛选。已部署到本地，真实密钥生成待验收。 |
| **UX2.1** | **Desktop UX 2.1 精细化重构与实机验收** | **DONE（Chromium PASS / WebKit NOT RUN）** | [UX2.1-plan.md](sprints/UX2.1-plan.md) | [UX2.1-validation.md](sprints/UX2.1-validation.md) | [ADR-021](adr/ADR-021-system-motion-and-desktop-ux-2.md)；5 层窗口隔离 + 零常态 `clip-path` + `useWindowMotion`、Scale 默认 + 14 顶点多阶段 Genie、Dock 3.0 `O(n)` 前缀和 + 几何缓存、真窗口 Mission Control、`Alt+\`` 切换器；全仓门禁/0 warnings/27 项含 PG 16 单测/18 包构建 + Playwright Chromium 13/13 PASS（Dock `P95=16.7ms`） |
| **UX2** | **系统级动效重构与 macOS 桌面体验 2.0（P0–P3）** | **DONE** | [UX2-plan.md](sprints/UX2-plan.md) | [UX2-validation.md](sprints/UX2-validation.md) | [ADR-021](adr/ADR-021-system-motion-and-desktop-ux-2.md)；统一 Motion Token/Anchor Registry、真实坐标最小化与 FLIP 最大化、GPU Transform Dock + dnd-kit 排序、Animate UI `Dialog`/`Checkbox`/`Menubar` + 滑动 `Tabs`/`SegmentedControl`、Spotlight Quick Look、Launchpad 排序、弹性通知中心、Liquid Glass 分层、Mission Control 与应用切换器 |
| **AF-S13** | **App Factory 执行与恢复** | **PARTIAL / LOCAL** | [计划](sprints/AF-S13-plan.md) | [验收记录](sprints/AF-S13-validation.md) | 默认关闭任务总量限制，持续计量。支持证据驱动返工、检查点恢复和在原作品中继续任务。已用 PostgreSQL 和 Runner 镜像验证恢复，真实模型端到端交付待验收。 |

## Phase 1.1 交付摘要

- **核心工程**：5 个共享核心包（`@swhi/system-contracts`、`@swhi/system-core`、`@swhi/system-sdk`、`@swhi/system-runtime`、`@swhi/system-ui`）、桌面应用 `apps/system`、真实 PostgreSQL 平台服务 `services/platform-api`（含 `0002_launch_tickets.sql` 迁移、动态 Widget Provider 与 TodoAggregatorService）与独立 Origin SDK 验证应用 `examples/sdk-test-app`。
- **关键文档**：[`README.md`](../README.md)、[`AGENTS.md`](../AGENTS.md)、[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)、[`docs/architecture/overview.md`](architecture/overview.md)、[`docs/design/design-system.md`](design/design-system.md)、[`docs/sdk/integration-guide.md`](sdk/integration-guide.md)、[`docs/security/threat-model.md`](security/threat-model.md)、[`docs/operations/deployment-and-recovery.md`](operations/deployment-and-recovery.md) 及 ADR-001 至 **ADR-012**。

## S8 第二轮评审整改

- [整改计划](sprints/S8-plan.md) · [验收结果](sprints/S8-validation.md)
- 跨 App 核销按独立服务凭据和 Origin 限制，业务会话绑定使用平台会话族。Widget 按 App 命名空间和数据源归属隔离，受控 HTTP Provider 与 Todo 共享请求治理，刷新失败时显示旧数据时间。

## 下一阶段交接（Phase 2）

- **Production Management** 业务接入时按 ADR-011 完成 Host 向已握手 iframe 交付票据、Production Management BFF 签发业务 Cookie 及逐请求核验平台会话状态，或接入企业 OIDC。按 ADR-012 配置 Production Management 的 Widget 与 Todo Provider，验证真实业务数据与独立权限体系。
