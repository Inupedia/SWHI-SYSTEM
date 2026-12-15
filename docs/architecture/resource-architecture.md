# Resource-Centric Architecture（资源中心架构设计）

> **定位**：InupediaOS / SWHI System 的统一资源抽象层，决定 Files、Message、Knowledge、AI、Print 与业务应用（Production Management 等）如何以「同一个资源对象」自由协作。

## 1. 核心理念：从 App-Centric 转向 Resource-Centric

传统企业门户以应用为孤岛：聊天附件、知识库文档、项目资料各自上传拷贝一份，权限割裂、版本失真。
InupediaOS 确立**单一权威来源（Single Source of Truth）**原则：

- **同一份文件只有一个权威 `resourceId`（`ResourceRef`）**，保存在其所属存储适配器中（企业 NAS 或 `SWHI-Managed`）。
- 业务应用（生产项目管理、Message、Knowledge、AI、Print）只持有 `ResourceRef` 与必要的派生数据（如知识库切片/向量、预览缩略图），不重复复制原始大文件。
- **严禁通过 System SDK `MessagePort` 传输大文件二进制载荷**：SDK 通道仅传递 `ResourceRef`、轻量元数据、打开/选择意图与状态通知；真实文件流经由受权 HTTP 端点（支持 `Range` 206 流式读取）直接进入 Viewer。

## 2. 统一资源契约（`@swhi/system-contracts`）

- **`ResourceRef`**：`{ resourceId, kind: 'file' | 'folder' | 'business_object', appId, locationId, name, mimeType?, sizeBytes?, etag?, version? }`
- **`StorageLocation`**：区分逻辑**企业空间**（`personal` 我的文件 / `department` 部门空间 / `project` 项目空间 / `knowledge` 知识库 / `chat` 聊天文件）与物理**存储位置 Locations**（`managed` 系统托管存储 / `external_ro` 企业 NAS 只读挂载 / `local_browser` 浏览器授权本地目录）。
- **`FileHandler`（文件处理器注册表）**：

```ts
export interface FileHandler {
  id: string;
  appId: string;
  label: string;
  extensions: string[];
  mimeTypes: string[];
  capabilities: Array<'preview' | 'open' | 'edit' | 'print'>;
  priority: number;
}
```

第一阶段内置 P0 处理器：PDF（`pdfjs-dist` Range 分段渲染）、图片（原生缩放）、Markdown / 纯文本 / 代码、JSON / CSV（表格视图）、音视频（Range 播放）；P1/P2 预留 Office 转换服务、ONLYOFFICE、BIM/IFC、CAD/DWG、GIS/GeoJSON 独立应用注册。

## 3. 跨应用流转与权限边界

| 能力 | 交互方式 | 权限权威 |
| --- | --- | --- |
| `Files` 管理与 Quick Look | 独立 Origin 应用 `apps/files` (`:3083`) + `services/file-api` (`:3003`) | `file-api` 校验平台会话（ADR-011）与空间/节点 ACL |
| `Production Management` / `Message` / `Knowledge` 引用 | 持有 `ResourceRef`，读取时由后端核验当前用户对该资源的读权限 | 不信任前端透传 `userId` 或 URL |
| `Spotlight` 发现与 `Widget` 概览 | 通过 ADR-012 Remote Provider 返回用户维度文件统计与快捷入口 | 服务端 Bearer Token + `userId/userLogin/userRoles` 严格隔离 |
| `Print` 输出 | 第一阶段通过浏览器 `window.print()`；后续独立 `Print Service`（CUPS/IPP）消费 `ResourceRef` | 打印服务独立于 `file-api` |
