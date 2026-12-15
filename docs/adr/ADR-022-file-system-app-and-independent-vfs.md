# ADR-022：独立「文件系统」应用（B/S + C/S 双态架构）、共享文件服务内核、本地↔企业生命周期与跨应用资源协作契约

- **状态**：Proposed（待评审冻结后进入 FS-S0 实施）
- **日期**：2026-12-14
- **关联规范**：`AGENTS.md`、`DESIGN.md`（v2.3）、`PRODUCT.md`
- **关联 ADR**：[`ADR-008`](ADR-008-web-runtime-and-native-boundary.md)、[`ADR-011`](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[`ADR-012`](ADR-012-widget-registry-and-todo-provider-boundary.md)、[`ADR-013`](ADR-013-resource-and-vfs-architecture.md)、[`ADR-014`](ADR-014-files-access-and-lifecycle.md)、[`ADR-015`](ADR-015-platform-theme-system.md)
- **详细方案**：[`docs/architecture/file-system-architecture.md`](../architecture/file-system-architecture.md)、[`docs/sprints/FS-plan.md`](../sprints/FS-plan.md)

---

## 背景

项目已交付第一代文件应用 `apps/files`（`files.workspace`）与 `services/file-api`（`swhi_files`）。随着水利工程勘测设计多任务协同深化，团队提出五项系统级目标：

1. **产品体验与底层性能跃迁**：以 `filessysdemo/Arke` 为产品与内核主参考（AGPL-3.0，仅作洁净室行为参考），引入无头目录引擎、多标签与命名工作区、双窗格比对、暂存架（Shelf）、语法化检索、队列化操作中心等，同时严格保持 InupediaOS macOS 26 Liquid Glass 视觉风格。
2. **B/S 网页端与 C/S 本地桌面端双态支持**：浏览器内网即开即用，并为高强度本地磁盘工作流预留 Native Companion / 桌面壳路线；两端 UI、快捷键与内核行为高度一致，能力诚实协商。
3. **本地文件 ↔ 企业系统关系闭环**：合理处理访问、引用、上传、分层删除、指纹迁址与授权撤销；默认引用优先、上传显式；企业权威为 `resourceId` + ACL，本地路径 / FSA handle 永不成为跨应用身份。
4. **跨应用文件协作与项目管理预留**：Production Management、未来案管/Message/Knowledge/GIS 等通过宿主中介 Intent 消费 `ResourceRef`；案序式项目管理作为独立消费方 App，不在文件系统内嵌完整案管。
5. **并行零风险建设**：在不破坏现有 `apps/files` / `services/file-api` 生产运行的前提下落地新应用；同时避免「第二套空库完全重写」导致 ResourceRef 权威域分裂。

本地引用型工作台的产品与元数据模式可参考案序桌面（`Windows-Reverse-Engineering-Agent/desktop`：`storage_locations` + `file_refs`、指纹找回、分层删除、显式入库），**不得**照搬其进程内任意路径 FS、整文件 IPC 或 SQLite 多用户权威模型。

---

## 决策

### 1. 共享文件服务内核 + 薄 Facade（统一 ResourceRef 权威域）

- 新增独立前端应用 `apps/file-system`（AppId：`filesystem.workspace`，生产 `:3086` / 开发 `:5177`）与面向新 App 的后端入口 `services/filesystem-api`（`:3005`）。
- **禁止**从零再建第二套互不相通的文件权威域。将现有 `services/file-api` 中可复用的存储适配、ACL、上传会话、版本、Range 流、审计等沉淀为共享无头内核 **`@swhi/file-service-core`（或等价 `services/file-service-core` 包）**；`services/file-api` 与 `services/filesystem-api` 均为**薄 Facade**（路由、Launch Ticket 核销、产品特定扩展），共享同一套节点身份、版本与 ACL 语义。
- 跨应用 `ResourceRef.resourceId` 在平台内**单一权威**：业务 App、旧 Files、新 File System、未来项目管理均解析到同一企业对象身份；Facade 可有独立部署单元与渐进 schema 迁移策略，但不得签发冲突的 `resourceId` 空间。
- 既有 `apps/files` 在过渡期保持可运维；新旧前端互不引用源码。数据面通过共享 core / 受控迁移路径收敛，而不是「两套库永久双写」。

### 2. Arke AGPL-3.0 洁净室参考边界

- Arke（Koimsurai/Arke）为 **AGPL-3.0**。本仓库仅允许：
  - 阅读公开文档与行为描述，提炼**产品交互、性能策略与能力清单**；
  - 用自有 TypeScript / Fastify / PostgreSQL 实现等价行为（洁净室）。
- **禁止**：
  - 复制或改编 Arke 的源码、schema、SQL、协议报文、提示词、资源文件或测试夹具进入本仓；
  - 将 Arke 二进制、crate 或 AGPL 衍生作品链入生产镜像或工作区依赖；
  - 在文档或代码中粘贴大段 Arke 实现细节作为可编译片段。
- 借鉴清单必须可追溯到「行为目标」而非「贴源码」；第三方声明不因「参考 Arke」而引入 AGPL 传染——因未分发修改后的 Arke，也未提供其网络服务。

### 3. 无头纯内核 + 双端运行时端口（B/S Web First + C/S Native Ready）

- 新增 `@swhi/file-system-contracts` 与无头 UI 内核 `@swhi/file-system-core`（纯 TypeScript + `zustand/vanilla`，零 React/DOM/HTTP/OS；纳入 `check-boundaries.mjs`）。
- 通过 `@swhi/file-system-runtime` 定义 `FsRuntimePorts`（核心六组：`provider` / `search` / `watcher` / `operations` / `preview` / `shell`；可选扩展 `localGrants` 承载 FSA/Companion 授权）与 `FsRuntimeCapabilities`：
  - **B/S（FS-S0–FS-S6）**：主仓零 Rust/Tauri；Web Adapter 对接 `filesystem-api` Facade（HTTP Range 206 + `journal_seq` SSE + 检索 + 断点续传）与浏览器 FSA / `webkitdirectory`。`localDisks`、`localMftIndex`、`nativeRecycleBin`、`openWithNativeApp`、`nativeDragOut` 恒为 `false` → `NOT_SUPPORTED`。
  - **C/S（FS-N1–FS-N3）**：独立桌面壳或**仓外签名 Local Companion Daemon** 注入 `NativeRuntimeAdapter`；目录级 grant（非整盘默认）、OS watch、可选本机索引、系统回收站与隔离子进程。主仓阶段仍禁入 Tauri/Rust。
- 采纳 Arke 安全哲学的自有表述：不以管理员权限自启、不注入其他程序、不静默上传本地文件、凭据仅存 OS 钥匙串。

### 4. 本地文件 ↔ 企业系统生命周期（引用优先）

| 阶段 | 决策 |
|---|---|
| **Authorize** | B/S：`showDirectoryPicker` + IndexedDB 持久化 handle，丢权再授权；`webkitdirectory` 仅会话快照。C/S：Companion **目录级 grant**（list/read/write/trash），默认非整盘；拒绝无沙箱任意路径 IPC。 |
| **Browse / Preview** | 双源统一 UI；企业走 API Delta；本地走 provider。企业预览 HTTP Range + 沙箱；本地 blob / native grant。**禁止**将本地原件自动送入 Office/CAD 转换服务（延续 ADR-013）。 |
| **Upload** | 仅显式用户动作。upload session → 分块 PUT + CSRF → commit `FileNode`/`ResourceRef` → 可选「保留/删除本地」二次确认。大文件默认先 Shelf 书签。Picker 内选本地：上传完成后再返回，且**只返回** `ResourceRef[]`。 |
| **Delete（三层）** | ① 解绑 Shelf/项目绑定；② 企业 trash→restore→purge（ADR-014）；③ 本地磁盘删除仅在 grant 允许时。**企业回收站不得默默删除本地盘原件**。 |
| **Sync / Conflict** | 不做隐式双向同步；双窗格比对用 size/mtime/fingerprint 提示；冲突需显式确认。指纹用于疑似同一内容/迁址，**不作跨应用身份**。 |
| **Revoke** | 企业撤销分享停新流；本地丢 handle/grant；锁屏/登出暂停企业 I/O；业务 App 永不缓存绝对路径或 FSA handle。 |

Shelf 条目携带 `sourceKind: 'enterprise' | 'local_browser' | 'local_native'`，以及可选 `fingerprint`（size + 内容摘要策略）供迁址重绑；上传后权威仍是 `resourceId`。

相对今日 `apps/files` F06：已具备只读 FSA 浏览、客户端 Quick Look、显式上传；新 App 在 Web 阶段补齐引用绑定、分层删除 UX 与统一 Shelf；**本地写/删与 native watch 仅在 FS-N2**（仓外 Companion / 桌面壳，目录级 grant），Web 阶段能力位诚实为 `NOT_SUPPORTED`。

### 5. 案序桌面参考边界（可借鉴 / 禁止）

**可借鉴**：引用≠副本、指纹找回、分层删除、大文件/UNC 先 link 再入库、watch 防抖、预览分级与体积帽、版本组作路径上的元数据覆盖、Pick-before-grant。

**禁止照搬**：进程内任意路径 `fs_*`、整文件经 IPC/MessagePort、本地 SQLite 当多用户权威、USB 整库替换当同步、主仓 Tauri、空 asset scope 动态放行任意路径。

### 6. 宿主中介跨应用资源协作（Host-Mediated Resource Intent）

- 扩展 `@swhi/system-contracts` / `@swhi/system-sdk`：
  - Capabilities：`resource:pick` / `save` / `preview` / `open` / `reveal`（Default Deny）。
  - RPC：`resource.pick` / `saveAs` / `preview` / `open` / `reveal` / `addToShelf`。
- **Intent Session**：每次 `resource.*` 调用创建短生命周期 `intentSessionId`，绑定发起方 `appId`、用户会话、能力交集与超时；完成/取消/锁屏即销毁；禁止「全局单例 Picker」串话。
- **Picker 非单例**：允许多个并发 Intent（分 `requestId`）；模态层按请求隔离；返回后不得复用上一次选择状态给其他调用方。
- **64 KiB 硬上限**：单次 RPC 载荷 ≤ 既有 64 KiB；仅 `ResourceRef` / 轻量元数据 / 短期 grant 描述；零二进制过 MessagePort。
- **快捷键协商**：系统级 `Ctrl/⌘+K`（Spotlight）优先；文件系统应用内全空间搜索默认 `Ctrl+Shift+F`，框内聚焦 `Ctrl+F`；`Ctrl+W` 等与宿主冲突时走事件协商，不得抢占未授权全局快捷键。
- **`allowFileActions` 双点白名单**：契约层（`packages/system-contracts`）与宿主运行时（`EmbeddedAppHost.tsx`）**同时**维护可审计集合（至少含 `files.workspace`、`filesystem.workspace`）；任一侧拒绝即不得放行 downloads/modals 沙箱特权。

可选只读回传字段（仍无路径）：`fingerprint`、`sourceKind`、`bindingId`，供项目管理等消费方做迁址提示。

### 7. 项目管理预留（独立消费方，非 FS 内嵌）

- **文件系统**负责：授权源、浏览、上传、分层删除、Shelf、Picker、指纹元数据。
- **未来项目管理 App**负责：canvas/任务/交付等案管语义；仅消费 `ResourceRef` + Shelf 绑定事件。
- 预留：Shelf「链接位置 / 文件引用」API、指纹重绑事件、交付包「发送后内容变更检测」能力位；本期不实现案序 canvas/GIS/MCP。

### 8. `@swhi/system-ui` 与视觉铁律

- Arke 交互原语与跨应用引用组件必须先按 `DESIGN.md` §7 进入 `@swhi/system-ui`；业务 App 禁止直接依赖第三方 UI 库或手写平台控件副本。
- 视觉锁定 InupediaOS macOS 26 Liquid Glass 与 `--swhi-*` Token。

### 9. 必须补齐的 Arke 行为缺口（自有实现）

| 缺口 | SWHI 要求 |
|---|---|
| **Frecency / 模糊检索** | 全局/空间检索结果按访问频率×近因加权；文件名支持模糊/拼音；ACL 过滤不可旁路。 |
| **Journal `Lost` / `CaughtUp` / `Disconnected`** | SSE/`watcher` 协议显式区分：追上（CaughtUp）、游标失效需重扫（Lost）、连接中断可续订（Disconnected）；禁止静默丢变更。 |
| **Archive 安全** | ZIP/7z/tar 解压强制 zip-slip 防护、条目数/总大小/单文件上限、拒绝符号链接逃逸。 |
| **NetProbe** | 外部挂载短超时探针；离线返回 `cached` 快照，不阻塞进程。 |
| **内容检索上限** | `content:` 查询强制超时、命中数上限、可索引 MIME 白名单与单对象提取字节上限，防止全库扫描拖垮服务。 |

---

## 后果与权衡

### 正面收益

- 无头 UI 内核与运行环境解耦，B/S/C/S 共享交互代码；企业身份不因新 App 而分裂。
- 本地与企业边界清晰，可安全演进到 Companion，并为案管预留契约。
- AGPL 洁净室边界书面化，降低合规与供应链风险。

### 需要管理的代价与风险

- 抽取 `file-service-core` 有一次性重构成本，但低于长期双权威域对账成本。
- `@swhi/system-ui` 增量组件与双点白名单需持续门禁。
- C/S 验收依赖实机与仓外 Companion，Web 阶段不得宣称原生能力已通过。
- F06 只读本地与本 ADR 的「未来本地写/删」必须在文档与 UI 中标明演进阶段，避免用户以为 Web 已具备整盘管理。
