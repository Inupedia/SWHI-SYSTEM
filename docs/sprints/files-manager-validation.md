# Files 文件管理器功能修正验收

状态跟踪适用于 [Files 专项评审](files-manager-plan.md)，完成一个验收项才记录 PASS。

| 领域 | 状态 | 当前证据 |
| --- | --- | --- |
| Files API 集成 | PASS | 真实 PostgreSQL 应用迁移 0003–0009。覆盖 125 项分页与定位、节点权限、递归复制和迁移、归档、独立副本回收、版本恢复、按标签检索、分片偏移校验及续传、250 项后台索引 |
| 目录、权限、深链接与文件操作 UI | NOT RUN | 已接入目录虚拟化、取消过期请求、导航历史、多选、剪贴板、跨位置移动与批量操作。待浏览器验收 |
| 传输与本地位置 | NOT RUN | 已接入上传队列和快照降级。网页断点续传、下载任务、空目录上传仍待完成 |
| NAS | NOT RUN | PostgreSQL 后台索引测试使用测试目录。物理挂载、连接恢复和多 NAS 联调待验收 |
| 查看与打印 | NOT RUN | 已接入 PDF 全文打印和 Office 转换。CAD/BIM、Excel 工作表导航和各实际格式待完成或验收 |
| 组织与检索 | NOT RUN | 实现版本、标签、快捷方式、批量重命名和索引搜索。ZIP 整理解压和浏览器验收待完成 |
| Local Server | NOT RUN | 待部署当前提交并从实际 System 宿主启动 Files 测试 |

## 工程检查

| 命令 | 状态 | 结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 全部 15 个包 |
| `pnpm lint` | PASS | 0 错误，Gantt `viewConfig` 依赖原有警告 |
| `pnpm typecheck` | PASS | 23 项任务 |
| `pnpm test` | PASS | 23 项任务，真实 PostgreSQL 集成测试启用 |
| `pnpm build` | PASS | 15 个包的生产构建 |
| `pnpm test:e2e` | NOT RUN | 结果待记录 |
