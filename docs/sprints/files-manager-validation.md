# Files 文件管理器功能修正验收

状态跟踪适用于 [Files 专项评审](files-manager-plan.md)，完成一个验收项才记录 PASS。

| 领域 | 状态 | 当前证据 |
| --- | --- | --- |
| Files API 集成 | PASS | 真实 PostgreSQL 应用迁移 0003–0009。覆盖 125 项分页与定位、节点权限、递归复制和迁移、归档、独立副本回收、版本恢复、按标签检索、分片偏移校验及续传、250 项后台索引 |
| 深链接和复杂文件操作 UI | NOT RUN | 已接入目录虚拟化、取消过期请求、导航历史、多选、剪贴板、跨位置移动与批量操作。待专项浏览器验收 |
| 传输与本地位置 | NOT RUN | 已接入上传队列和快照降级。网页断点续传、下载任务、空目录上传仍待完成 |
| NAS | NOT RUN | PostgreSQL 后台索引测试使用测试目录。物理挂载、连接恢复和多 NAS 联调待验收 |
| 查看与打印 | NOT RUN | 已接入 PDF 全文打印和 Office 转换。CAD/BIM、Excel 工作表导航和各实际格式待完成或验收 |
| 组织与检索 | NOT RUN | 实现版本、标签、快捷方式、批量重命名和索引搜索。ZIP 整理解压和浏览器验收待完成 |
| Local Server 本轮部署 | PASS | 发布 `9ef3311`。Files 库应用迁移 0003–0009，Platform 库应用迁移 0004。System 和 Files 就绪探针均返回 200，Office worker 与提交中的源码哈希一致 |

## 工程检查

| 命令 | 状态 | 结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 全部 15 个包 |
| `pnpm lint` | PASS | 0 错误，Gantt `viewConfig` 依赖原有警告 |
| `pnpm typecheck` | PASS | 23 项任务 |
| `pnpm test` | PASS | 23 项任务，真实 PostgreSQL 集成测试启用 |
| `pnpm build` | PASS | 15 个包的生产构建 |
| `pnpm test:e2e` | PASS | Chromium、WebKit 共 4 项 System 用例 |

## Local Server 浏览器验收

- Chromium 和 WebKit 从 System 通过独立 Origin 启动 Files，验证创建目录、上传 PDF、Quick Look 和完整 Viewer、共享与撤销、代理 HTTP 206、只读挂载位置、回收与恢复、锁屏鉴权及同名目录隔离。WebKit 首轮控制台断言未通过，单独重跑通过且控制台无错误。
- Chromium 额外验证实际下载事件和 ZIP 响应、105 个条目分两页返回，以及经实际反向代理读取分片偏移并继续上传。使用 DOCX 请求容器内的 LibreOffice 后，校验返回的 PDF 及其提取文本。
- 验收运行在 Local Server 的现有私有环境。测试账号已停用并撤销会话，专用测试文件数为 0。现有挂载位置使用 Docker volume，实体 NAS 连通性及断线恢复仍待验证。
