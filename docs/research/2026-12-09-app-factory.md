# SWHI App Factory V1 调研

- 日期：2026-12-09，基线 `f91a0d7`
- 档位：standard。沿指定架构核对当前仓库、发布包、官方源码和浏览器边界
- 需求来源：[SWHI-SYSTEM · App Factory 完整建设方案](https://chatgpt.com/s/t_6b18f9865a408191b7f251d646876da4)
- 实施入口：[开发总计划](../app-factory/plan.md)

## 结论

保留原方案的三进程职责、官方 DSH SDK、六个工程 Skills、Design → Build → Ship，继续使用第一方 SDK 与现有应用目录。生产可用的关键前提是 Node 24 Runner 独立运行、可信侧持有验收和发布判定，以及真实预览和安装都有可撤销的精确 Origin 准入。方案中的 DSH 接口名为适配示意，实际映射见 [上游与 SDK](../app-factory/upstream.md)。

## 仓库核验与落地判断

| 调研点 | 已查实的事实 | 落地 |
| --- | --- | --- |
| Node 与发版 | 根 `package.json` 要求 `>=22.0.0 <23.0.0`。DSH 候选 `0.2.2-rc.5` 要求 `>=24.9.0`。npm SDK `latest` 与 DSH `latest` 分叉 | 独立 Runner 和锁。AF-S1 以 tarball 和真实模型验证精确同版组合。[根配置](../../package.json) · [DSH 元数据](https://registry.npmjs.org/@deepseek-ai%2fdsh/0.2.2-rc.5) · [SDK registry](https://registry.npmjs.org/@deepseek-ai%2fdsh-sdk-client) |
| SDK 生命周期 | 候选包提供 Session resume、树通知和等待。高层 run 完成范围与后代全完成不同。请求超时不会取消，公开候选协议无 session cancel RPC | 作业独立进程/容器，持久回执和 checkpoint，实际停止后确认取消。一手包版本和映射见 [上游](../app-factory/upstream.md) |
| DSH Workflow | 官方源码具有 Workflow 执行和模型调用工具。文档描述工具投影过程，并未证明对 SWHI 发布作业提供了跨阶段持久化与不可绕过门禁 | 由宿主持有固定流程并实测，若不覆盖恢复与返工，SWHI 提供最小阶段控制。[官方 Workflow](https://github.com/deepseek-ai/deepseek-harness/blob/da0d9842537f4ce472691d53ad9467eaa5a0b0a8/docs/subsystems/workflow.md) |
| 上游能力 | 五个快照、固定 SHA、MIT 根许可和示例路径已核实。gstack 的 browse 快照引用 Aside。BMAD 的当前目录及角色 Skill 命名与较早版本不同 | 选择性融合、只针对 DSH 做薄适配。完整兼容性、第三方资产和复制范围按 [上游清单](../app-factory/upstream.md) 实测 |
| UI 与构建 | `system-ui/src/index.ts` 已导出所需表单和布局组件。已有主题 adapter。workspace 边界、ESLint 和设计规则覆盖路径各不相同，默认 Playwright 不启动 Files/Production Management/Factory | 保留现有门禁，补仓外产物验证和真实浏览器门禁。[UI 导出](../../packages/system-ui/src/index.ts) · [边界](../../scripts/check-boundaries.mjs) · [设计门禁](../../scripts/check-design-gates.mjs) · [Playwright](../../playwright.config.ts) |
| 目录发布 | 现有 Catalog 管理写入和 grants 是分离的管理员浏览器端路径。App 票据服务凭据限定 appId 与 Origin，没有目录写权。Catalog 本身无版本历史或发布幂等 | 复用领域规则，加专属服务发布入口、事务激活、CAS 与对账。不借用管理员 Cookie。[Catalog](../../services/platform-api/src/catalog/routes.ts) · [凭据](../../services/platform-api/src/auth/service-credentials.ts) |
| Host 与 Origin | Host 要求授权目录项、精确 Origin 和沙箱，restricted external 当前不能被用于 SDK 嵌入。平台 API 与真实代理 CSP 分层。宿主现有一次刷新会读取 grants 并处理旧窗口 | 私有预览有可信入口，正式激活触发目录刷新。双边 CSP 与稳定每 App Origin 的适用性需实机检查。[Host](../../apps/system/src/application-host/EmbeddedAppHost.tsx) · [WorkspaceController](../../apps/system/src/services/workspace-controller.ts) · [Platform CSP](../../services/platform-api/src/middleware/security.ts) · [本地代理](../../infra/proxy/nginx.local-server.conf.template) |
| 浏览器兼容 | `frame-src` 控制父页可嵌入目的地，`frame-ancestors` 控制产物可被哪个父页嵌入。Chromium iframe 剪贴板受 Permissions Policy 约束，WebKit 写入需要短暂用户激活。Files 现有 Cookie 策略依赖站点边界 | 精确双边 CSP、相同 schemeful site 内的独立 Origin 和 host-only Cookie。早期在 Chromium/WebKit 验证 clipboard 与登录/锁屏。[MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-src) · [MDN Clipboard](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API#security_considerations) · [MDN Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#samesitesamesite-value) |
| 执行隔离 | 官方 SDK 提供显式环境配置，但工具与 DSH 共享进程环境或挂载时还须证实密钥不可读。容器安全依赖配置、宿主与网络策略 | 任务级容器、限额、只读挂载、收敛网络及密钥注入，证实可取消与可回收。[Docker Engine 安全](https://docs.docker.com/engine/security/) |

## 未实证项与风险

- **高置信**。仓库边界、版本和 tarball 摘要、声明的 SDK API、上游 SHA/根许可、浏览器规范已核实。取证不安装或执行 DSH，未获取或使用模型密钥。
- **待验证**。实际 DSH 配置、Profile 挂载、取消与恢复、视觉 Provider、整体预算计量、原生 Workflow 控制边界、导入的 Skill 子集、跨源 Clipboard 和正式回滚时的数据兼容。需由对应 Sprint 的真实结果关闭。
- **维护成本**。独立容器/应用 Origin、可复现构建和浏览器验收拉长交付链路。模型耗时、token 成本、峰值内存与磁盘目前无本项目实测。AF-S1 收集启动与资源基线，AF-S7 同预算实测 A/B。缺证据时维持预发行候选。
- **开工约束**。当前 `AGENTS.md` §1 阶段禁用 LLM/Agent。需由实施负责人明确新阶段后调整其有效边界。真实环境 Origin、实验数据和 Provider 的允许范围按目标环境确认。
