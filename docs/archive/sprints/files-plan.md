# Resource & File Foundation 实施计划（docs/sprints/files-plan.md）

> **阶段命名**：Phase 3 — Resource & File Foundation（基于 `InupediaOS` / `SWHI-SYSTEM` v0.2 基线）

## 范围划分

### 本期交付（F01 – F07 最小完整闭环）

| 编号 | 模块 | 核心交付物 |
| --- | --- | --- |
| **F01** | 资源基础契约 | `@swhi/system-contracts` 新增 `ResourceRef`、`StorageLocation`、`FileNode`、`FileHandler` 等契约 |
| **F02** | 存储抽象 | `services/file-api` 实现 `StorageAdapter` 接口、`ManagedPosixStorageAdapter`（系统托管读写）与 `MountedDirectoryAdapter`（企业 NAS 只读挂载） |
| **F03** | 文件管理服务 | 独立隔离库 `swhi_files`（`0001_files_init.sql`）、ADR-011 统一认证与 `?forceVerify=1`、服务端分页目录浏览、新建文件夹、重命名/移动、收藏/最近/搜索、回收站软删恢复、流式上传与 HTTP `Range` (`206`) 流式读取、用户级空间 ACL、审计日志、ADR-012 桌面 Widget Provider |
| **F04** | Files App | 独立 Origin 应用 `apps/files` (`:3083`)，macOS Finder 风格（侧栏常用位置/企业空间/Locations、图标/列表/分栏视图、面包屑、右键菜单、拖拽上传、键盘快捷键、对齐 InupediaOS/Production Management 浅深色体系与 `⌘K` Spotlight 集成） |
| **F05** | 文件预览（Quick Look） | `Space` 快速预览与独立打开：PDF（`pdfjs-dist` HTTP Range 分段按页渲染）、图片、Markdown/纯文本、JSON/CSV 表格视图、音视频播放、`FileHandlerRegistry`、本地 `window.print()` |
| **F06** | 本地文件接入 | 侧栏「本地电脑」：支持 File System Access API (`window.showDirectoryPicker`)，在非 HTTPS/Safari 环境下自动降级为目录选择浏览器（`<input webkitdirectory>`），原件不上传即可直接 Quick Look 预览 |
| **F07** | 资源引用与共享基础 | 复制/导出标准 `ResourceRef`、与我共享视图（跨用户只读分享记录）、跨应用深链定位（`files.workspace` 路由） |

### 后续阶段（不在本期强行塞入）

- **F08 Message**：即时通信、聊天文件自动关联 `ResourceRef`
- **F09 Print Service**：独立企业打印服务（CUPS/IPP 队列、大幅面绘图仪、打印审计）
- **F10 Knowledge**：知识库目录关联、增量解析与权限感知检索
- **P1/P2 高级预览**：Office 服务端转 PDF Worker、ONLYOFFICE 协同编辑、CAD/BIM/GIS 专业查看器、Desktop Agent

## 验收红线

1. `pnpm check:boundaries`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`node scripts/verify-prod-artifacts.mjs` 全绿。
2. `services/file-api/src/file-api.pg.test.ts` 直连 `ssh local` 独立测试库 `swhi_files_test` 实跑通过（验证跨用户空间隔离、`403` 越权、NAS 只读写拒绝、路径穿越防护、HTTP `Range 206`、上传/移动/回收站恢复、平台锁屏/吊销）。
3. 部署到 `ssh local` 后，Playwright 实测 Files App 完整加载、真实 PDF Quick Look 渲染、CSV 表格预览、NAS 只读挂载浏览、文件夹创建/上传/删除恢复，且浏览器 `0` console/page errors。
