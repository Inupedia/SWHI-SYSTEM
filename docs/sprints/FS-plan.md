# 文件系统（File System）分阶段实施与验收计划（docs/sprints/FS-plan.md）

> **关联架构方案**：[`docs/architecture/file-system-architecture.md`](../architecture/file-system-architecture.md)  
> **关联架构决策**：[`docs/adr/ADR-022-file-system-app-and-independent-vfs.md`](../adr/ADR-022-file-system-app-and-independent-vfs.md)  
> **工程质量铁律**：每个 Sprint 完成前必须如实运行并记录 `pnpm check:boundaries`、`pnpm check:design`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 及对应真实数据库/浏览器 E2E 验收结果，严禁跳测或以 Mock 冒充真实服务通过（状态仅标记 `PASS / FAIL / BLOCKED / NOT RUN`）。

---

## 一、实施路线总览

- **第一阶段（Web B/S：FS-S0 ~ FS-S6）**：TypeScript / React 19 / Fastify 5 / PostgreSQL 16；零 Rust/Tauri；共享 `file-service-core` + 薄 Facade；本地以 FSA 引用优先 + 显式上传；跨应用 Intent Session。
- **第二阶段（C/S：FS-N1 ~ FS-N3）**：仓外桌面壳或签名 Companion；目录级 grant、本地写/删/回收站、OS watch（对齐案序能力但沙箱化）。

```mermaid
flowchart LR
    S0["FS-S0: 契约、core 边界、平台扩展"] --> S1["FS-S1: system-ui 最小原语集"]
    S0 --> S2["FS-S2: file-system-core + 本地 Shelf 引用"]
    S0 --> S3["FS-S3: file-service-core + Facade 增量"]
    S1 --> S4["FS-S4: apps/file-system 主界面 + 分层删除 UX"]
    S2 --> S4
    S3 --> S4
    S4 --> S5["FS-S5: 预览、队列、跨应用 Picker 闭环"]
    S5 --> S6["FS-S6: 压测、视觉回归与上线"]
    S6 -. "ADR-008 桌面立项后" .-> N1["FS-N1: Companion/壳 + scoped FS"]
    N1 --> N2["FS-N2: grant 写删回收站 + OS watch"]
    N2 --> N3["FS-N3: 双域融合与实机验收"]
```

**相对初版的分期调整**：
- **压缩 FS-S1**：首批只交付主路径必需的 system-ui 原语（分栏/路径/搜索/Shelf/引用卡/QuickLook/命令面板等）；瀑布流、Miller、布局编辑器等可随 S4/S5 增量准入，避免 S1 成为阻塞巨石。
- **FS-S3 改为增量能力**：在抽取 `file-service-core` 之上叠加 Journal 语义、Frecency、Archive 安全、NetProbe、内容检索上限；不重造第二套 ResourceRef 权威域。
- **FS-S2 / S4 / N2** 对齐本地生命周期与 PM 预留（见各节验收红线）。

---

## 二、第一阶段：B/S 网页端与跨应用闭环（FS-S0 ~ FS-S6）

### FS-S0 · 工作区骨架、共享 core 边界与平台最小适配

**核心交付物**：
1. 新建 `@swhi/file-system-contracts`：`FsEntry`、`SearchQueryAst`、`DirDelta`、Journal 事件（含 `Changed` / `CaughtUp` / `Lost` / `Disconnected`）、`OpTask`、`FsRuntimeCapabilities` / `FsRuntimePorts`、`ContentFingerprint`、Shelf `sourceKind`。
2. 规划/落地 `@swhi/file-service-core` 包边界（可先契约 + 从 `file-api` 抽取接口），明确 `filesystem-api` / `file-api` 均为 Facade。
3. 扩展 `@swhi/system-contracts`：
   - `resource:pick` / `save` / `preview` / `open` / `reveal`；Intent Session 字段；
   - `sandbox.allowFileActions` → 可审计白名单（契约层）。
   - `rpc.ts`：`resource.*` + **64 KiB** 载荷上限 Schema。
4. 同步 [`EmbeddedAppHost.tsx`](../../apps/system/src/application-host/EmbeddedAppHost.tsx) **运行时双点白名单**、`check-boundaries.mjs`（含 `file-service-core` / `file-system-*`）。

**验收红线**：
- `pnpm check:boundaries` / `lint` / `typecheck` / `test` / `build` 全绿；
- 非白名单应用 `allowFileActions` 拒绝；契约层与 Host 层集合不一致时测试失败；
- `resource.*` 超 64 KiB、非法路径、越权 capability 全部拒绝。

---

### FS-S1 · `@swhi/system-ui` 最小专业原语集（压缩范围）

**核心交付物（S1 必达）**：
1. `SplitPane`、`StatusStrip`、`EditablePathBar`、`TokenSearchField`。
2. `StagingShelf`、`SidebarTabList`（可先精简工作区切换）。
3. `ContextMenuActionRow`（扩展）、`CommandPalette`、`QuickLookDialog`。
4. `ResourceRefCard` / `ResourceAttachmentList` / `ResourcePickerTrigger`。
5. 更新 `docs/design/component-api.md`；三材质 + 浅/深色门禁。

**可延后至 S4/S5 增量准入**：`FavoriteTileGrid` 完整拖拽、`MasonryPhotoWall`、`ColumnMillerView`、`OperationCenterPopover` 完整态、`LayoutEditor`。

**验收红线**：
- 必达组件具备浅/深色、3 材质、键盘/焦点陷阱、`aria-*`、Vitest；
- 零硬编码色值 / 原始色板 / 固定像素字号 / `transition-all` / `opacity` 假禁用；`pnpm check:design` 全绿。

---

### FS-S2 · 无头内核 + 本地引用 / Shelf（对齐本地生命周期）

**核心交付物**：
1. `DirModel`（`Gen` / `Delta` / 成本熔断）、`Selection`、`SortSpec`/`GroupKey`、`TypeAhead`、`SearchQueryParser`（含 `content:` 客户端 AST；服务端上限在 S3）。
2. `FolderCompare`、`Tabs & Workspaces`、`OperationQueue`、`PerFolderViewMemory`。
3. **`Shelf`**：`sourceKind: enterprise | local_browser | local_native`；可选 `fingerprint` / `bindingId`；`missing`/`forbidden` 状态；指纹重绑事件接口（供未来 PM）。
4. Browser Local 端口契约：授权 / 浏览 / 显式上传意图；Web 写删能力位诚实为不支持或降级。

**验收红线**：
- 纯 Node Vitest ≥ 90% 覆盖关键路径；十万条虚拟目录性能预算；
- Shelf 不得向业务契约泄漏绝对路径；`pnpm check:boundaries` 零 DOM/HTTP。

---

### FS-S3 · `file-service-core` + Facade 增量能力

**核心交付物**：
1. 抽取/落地共享 core：ACL、节点/版本、上传会话、Range、审计；`filesystem-api` 薄 Facade 挂载新路由；`file-api` 开始（或完成）改调 core。
2. Journal SSE：**Lost / CaughtUp / Disconnected** 语义与客户端重扫路径。
3. 检索：**Frecency**、模糊/拼音；`content:` 超时/命中上限/MIME 白名单/提取字节上限。
4. **NetProbe** + `cached`；ZIP/归档 **zip-slip** 与条目/大小上限。
5. 内部 `resolve` / `pin` / `stream-grant`；Web Runtime Adapter。

**验收红线**：
- 真实 PostgreSQL 集成测试：跨用户隔离、越权 `403`、锁屏 `423`、路径穿越拦截、NAS 离线快退、断点续传、版本锁定、Journal Lost 触发重扫、内容检索上限生效；
- **不存在**第二套可被业务解析到的冲突 `resourceId` 权威域。

---

### FS-S4 · `apps/file-system` 主界面 + 分层删除 UX + 本地引用工作流

**核心交付物**：
1. 独立 Origin 应用（`:5177` / `:3086`）+ 主题绑定 + `AppShell`。
2. Home / 侧栏 / 单双窗格 / 多视图（含 S1 延后组件的增量接入）/ Inspector / StatusStrip。
3. **本地电脑**：授权、浏览、Shelf 书签、显式上传；分层删除文案（解绑 ≠ 企业回收站 ≠ 本地删除）；Web 上本地写删若未实现须明确只读。
4. Picker / Save Target 模式路由（为 S5 Host 编排准备）。

**验收红线**：
- 设计门禁全绿；`760×480`–`1920×1080` 无水平溢出；
- UI 文案与确认框区分三层删除；企业 trash 操作路径测试断言**不**调用本地删除；
- 无用户确认不得出现自动上传。

---

### FS-S5 · 预览、操作中心、跨应用 SDK 闭环（含 PM 预留）

**核心交付物**：
1. Quick Look / 专业查看器；本地原件不进转换管道。
2. 操作中心与冲突决策；回收站 Undo。
3. Host：**Intent Session**、非单例 Picker、`resource.*` 编排；本地选中→上传→**仅返 `ResourceRef[]`**。
4. SDK 安全对抗测试；Production Management / `sdk-test-app` 至少 1 个真实场景。
5. Shelf 绑定事件文档化，供未来项目管理 App 订阅（本期不实现案管 UI）。

**验收红线**：
- 跨应用链路真实浏览器 + 真实 PG 通过；MessagePort **零二进制、零路径**；
- 并发两个 `resource.pick` 互不串话；锁屏取消未完成 Intent；
- Picker 本地流程上传后业务侧只能绑定 `resourceId`。

---

### FS-S6 · 性能、安全回归、视觉基线与部署

**核心交付物**：
1. compose / Nginx / CSP 登记 `filesystem.workspace` 与 `:3086` / `:3005`。
2. 性能基线报告；Playwright 双浏览器与视觉回归。
3. 更新 `THIRD_PARTY_NOTICES.md`、`docs/progress.md`、`docs/sprints/FS-validation.md`。

**验收红线**：
- 全量门禁 + Playwright PASS；`0` console/page errors；
- 验收清单含本地红线：无确认不上传、企业 trash 不删本地、Web `NOT_SUPPORTED` 能力诚实、AGPL 依赖扫描无 Arke 源码引入。

---

## 三、第二阶段：C/S 原生演进（FS-N1 ~ FS-N3）

> 主仓不引入 Tauri/Rust；壳或 Companion 在仓外或经批准的 native workspace。

### FS-N1 · 桌面壳 / Companion 与 scoped 本地 FS

- 装载 `apps/file-system` 产物；`NativeRuntimeAdapter`；**目录级 grant**（非整盘）；钥匙串凭据；IPC Origin/命令白名单。

### FS-N2 · 本地写/删/回收站 + OS watch（对齐案序，沙箱化）

- grant 内写、重命名、OS 回收站 / 永久删除（与企业 trash UI 分离）；
- OS watch 去抖 + `DirDelta`；可选本机索引；隔离解码子进程；
- 指纹迁址扫描限定在已授权根内。

**验收红线**：无 grant 路径一律拒绝；企业 trash 仍不触碰本地盘；整文件不得经无界 IPC 回传前端。

### FS-N3 · 双域融合与实机验收

- 本机 grant ↔ 企业空间双窗格比对、显式拖拽同步、离线本地模式；
- 代码签名、安全更新、跨平台 Cookie/认证与硬件性能验收。

---

## 四、与 ADR-013 / ADR-014 / F06 的演进关系

| 来源 | 现状 | 本计划演进 |
|---|---|---|
| [ADR-013](../adr/ADR-013-resource-and-vfs-architecture.md) | `ResourceRef`、HTTP Range、`local_browser`、本地原件不自动上传 | 保持；新增 Intent Session、指纹只读元数据、本地不进转换管道写死 |
| [ADR-014](../adr/ADR-014-files-access-and-lifecycle.md) | 企业 ACL、trash/restore/purge、上传会话 | 企业删除语义不变；明确与本地删除分层；backend 经 `file-service-core` 统一 |
| `apps/files` F06 | 只读 FSA + 显式上传 | Web 新 App 先对齐并强化 Shelf/分层删除 UX；写/删/watch → FS-N2 |

---

## 五、跨 Sprint 验收红线（本地与 PM）

- 业务 App 经 Host 只能拿到 `ResourceRef`（可选只读 `fingerprint` / `sourceKind` / `bindingId`），拿不到绝对路径 / FSA handle。
- 无用户确认不得上传本地文件；无第二确认不得删除本地磁盘文件。
- 企业 trash/purge 不影响本地 grant 下原件。
- Web：`localDisks` / `nativeRecycleBin` / `openWithNativeApp` / `nativeDragOut` → `NOT_SUPPORTED`。
- 本地原件不自动进入 Office/CAD 转换预览管道。
- 项目管理为独立消费方；FS 只预留 Shelf/绑定事件，不内嵌案管。
