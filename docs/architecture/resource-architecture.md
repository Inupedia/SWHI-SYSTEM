# Resource-Centric Architecture（资源中心架构设计）

> **定位**：InupediaOS / SWHI System 的统一资源抽象层，决定 Files、Production Management、Message、App Factory 及后续接入的 Knowledge、Print 等业务应用如何以「同一个资源对象」自由协作。

## 1. 核心理念：从 App-Centric 转向 Resource-Centric

传统企业门户以应用为孤岛：聊天附件、知识库文档、项目资料各自上传拷贝一份，权限割裂、版本失真。
InupediaOS 确立**单一权威来源（Single Source of Truth）**原则：

- **同一份文件只有一个权威 `resourceId`（`ResourceRef`）**，保存在其所属存储适配器中（`SWHI-Managed` POSIX/S3 或企业外部挂载 NAS/SMB/WebDAV）。
- 业务应用（Production Management 等）只持有 `ResourceRef` 与必要的业务关联记录（`fs_resource_links` / `pinned_submission` 提资版本锁定），不重复复制原始大文件。
- **严禁通过 System SDK `MessagePort` 传输大文件二进制载荷**：SDK 通道仅传递 `ResourceRef`、轻量元数据、打开/选择/预览意图与状态通知；真实文件流经由受权 HTTP 端点（支持 RFC 9110 `Range` 206 流式读取）直接进入 Viewer。

## 2. 统一资源契约与安全核心

- **`@swhi/system-contracts`**：
  - **`ResourceRef`**：`{ resourceId, kind: 'file' | 'folder' | 'business_object', appId, locationId, name, mimeType?, sizeBytes?, etag?, version? }`
  - **`StorageLocation`**：区分逻辑**企业空间**（`personal` 我的文件 / `department` 部门空间 / `project` 项目空间 / `knowledge` 知识库 / `chat` 聊天文件）与物理**存储位置 Locations**（`managed` 系统托管 POSIX 或 S3 / `external_ro` 企业 NAS 只读挂载 / 远端 SMB & WebDAV 挂载 / `local_browser` 浏览器授权本地目录）。
  - **`FileHandler`（文件处理器注册表）**：统一声明扩展名、MIME 与 `preview | open | edit | print` 能力。
- **`@swhi/file-service-core`**：独立抽离的纯 TS 路径越狱防护（`path-jail.ts`）与归档安全校验（`archive-safety.ts`，防 Zip Slip / 归档炸弹）。

## 3. 统一预览沙箱与跨应用文件协作协议

- **内置前端与工程预览**：PDF（`pdfjs-dist` Range 按页懒加载，无外部 CDN）、图片、Markdown / 纯文本 / 代码、JSON / CSV、音视频（Range 播放）、CAD 图层查看。
- **无网 Office 预览沙箱（`services/file-preview`）**：独立容器以 `network_mode: none`、只读根文件系统、严格内存/PID 限额与 `cap_drop: [ALL]` 运行 LibreOffice / 工作表解析，仅经共享 Unix Socket 卷（`swhi-system_swhi_preview_socket`）与 `services/file-api` 通信，杜绝预览转换期的 SSRF 与外联泄漏。
- **跨应用文件协作 SDK 与业务桥接（`client.files.*` + `@swhi/system-ui` `FileAttachmentField`，ADR-027）**：
  - 控制面：业务应用经 `@swhi/system-sdk` 调用 `client.files.pick`（支持 `projectId` + `category` 直达项目分类目录；`purpose: 'submission'` 返回精确 `holds` 提资锁定凭据）、`client.files.open`、`client.files.preview`（统一 Quick Look）、`client.files.reveal`（对应最小权限 `files:pick` / `files:open` / `files:preview` / `files:reveal`），Host 仅路由至受信的 `files.workspace`（`ALLOWED_FILE_ACTION_APP_IDS` 双端白名单限定）。
  - 数据面与公共组件：二进制流与元数据批量解析经同源业务 BFF `/api/v1/files-bridge/*`（`createFilesBridgeClient`，`connect-src 'self'` + `HttpOnly` Cookie + CSRF）与 `file-api` `/api/v1/internal/*` 通信；业务前端统一复用 `@swhi/system-ui` 的 `FileAttachmentField` 组件，并通过 `fs_project_spaces` 与 `pm_enterprise_file_bindings` 实现项目独立文件空间及旧企业 RuoYi `ossId` 双向幂等兼容。

## 4. 跨应用流转与权限边界

| 能力 | 交互方式 | 权限权威 |
| --- | --- | --- |
| `Files` 管理与 Quick Look | 独立 Origin 应用 `apps/files`（`swhi-web :3083`）+ `services/file-api`（`:3003`）+ `services/file-preview` | `file-api` 逐请求核验平台会话（ADR-011）与统一鉴权引擎 `authorize()`（ReBAC 主体 + `fs_grants` + MAC 约束与服务端水印，见 [ADR-032](../adr/ADR-032-files-rebac-and-unified-grants.md)） |
| 跨应用选文/提资/预览 | `@swhi/system-sdk` `client.files.*` 经 Host 路由至 `files.workspace` | Host 校验能力授权交集，`file-api` 校验当前用户对目标 `ResourceRef` 的读/锁定权限 |
| `Spotlight` 发现与 `Widget` 概览 | 通过 ADR-012 Remote Provider 返回用户维度文件统计与快捷入口 | 服务端 Bearer Token + `userId/userLogin/userRoles` 严格隔离 |
| `Print` 输出 | 浏览器 `window.print()`；后续独立打印服务消费 `ResourceRef` | 打印服务独立于 `file-api` |
