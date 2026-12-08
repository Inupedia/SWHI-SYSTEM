# Phase 3.1 · 文件资源底座加固验收

2026-12-08 · macOS arm64 · Node.js 22 · 本机隔离 PostgreSQL 16 · Chromium 与 WebKit

| 检查 | 状态 | 实测结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 检查 13 个 workspace 包 |
| `pnpm lint` | PASS | 0 错误，既有 Gantt Hook 依赖警告 1 项 |
| `pnpm typecheck` | PASS | 19 项任务通过 |
| `pnpm test` | PASS | 19 项任务通过。Files 跑了 3 项存储测试与 2 项真实 PostgreSQL 集成测试。Files 的集成测试对平台认证状态和磁盘删除故障使用可控注入 |
| `pnpm build` 和产物检查 | PASS | 构建通过。File API 发布产物排除了测试及样本数据初始化代码。Vite 仍报告大分包警告 |
| `bash -n scripts/deploy-local.sh` | PASS | Files 部署脚本的 Shell 语法检查通过 |
| Files 迁移与重跑 | PASS | 从 0001 数据升级。修复历史展示路径，绑定可验证的旧共享，保留其余共享供审查，初始化 5 个空的托管空间。第二次执行无待应用迁移 |
| `pnpm test:e2e` | PASS | 桌面 Chromium 和 WebKit 共 4 项通过。同步智能助手测试断言到对话框的无障碍名称 |
| Files 独立 Origin 浏览器验收 | PASS | 两个引擎均使用真实 Platform API、File API 和 PostgreSQL。通过 Launch Ticket 登录、建目录、上传、PDF Canvas、共享与撤销、锁屏中断 9 MiB 下载、撤销 App 授权。通过 webkitdirectory 加载本机目录并预览 PDF，未发出上传请求。showDirectoryPicker 原生授权交互留待 H05 验收 |
| NAS 索引 | PASS | 使用真实本地目录与 PostgreSQL 验证扫描截断、明确换件、I/O 失败保护以及旧资源 ID 状态 |
| Local Server 容器部署与浏览器验收 | PASS | 备份并校验数据库和文件卷，应用迁移 0002，发布 File API 与 Files Web，双浏览器访问真实部署 |
| 企业 NAS 与实际挂载恢复 | NOT RUN | Local Server 的现有只读位置来自 Docker 数据卷。企业 NAS 挂载和故障恢复安排在 H03 |
| H02 / H04 跨应用资源 | NOT RUN | 不可变版本、Storage Registry、通用 ResourceRef、Provider、Picker 与 Intent Router 进入后续阶段 |

集成回归覆盖相同路径的不同用户目录、通配符字符、禁止环形移动、回收站后代隐藏、恢复时保留单独删除的子项、对象清理失败后重试、上传冲突清理、逐请求锁屏与失效检查、应用层 CSRF、HTML 附件响应和用户级最近访问。

上线时按 ADR-014 同步发布数据库迁移、File API 和 Files Web。已有企业空间用户按显式成员关系获得访问；旧共享可在文件的共享面板中审查。 [ADR-014](../adr/ADR-014-files-access-and-lifecycle.md)


## Local Server 发布记录

- 发布编号：`20261208T052532Z-files-h01`。发布前暂停 Files 写入，备份数据库和存储卷。两个备份的 SHA-256 校验、数据库转储目录和存储归档目录均可读取。
- File API 和 Files Web 已更新。数据库记录的 0002 迁移校验和与源码相符。File API 已就绪，运行镜像排除了 Files 测试代码和样本初始化脚本。
- Chromium 直连，WebKit 经本机转发访问同一套远端服务及 Origin。两个引擎都通过桌面打开 Files、建目录、上传、PDF 预览、Range 206、共享撤销、回收站恢复、锁屏拒绝及同名目录隔离。浏览器控制台和页面错误为 0。
- 已停用临时测试账号，撤销其会话和授权。剩余测试文件节点及待处理上传均为 0。原有的 20 个节点和 1 项有效历史共享均保留。
- 原有 Files 账号暂无企业空间或 NAS 的显式成员资格。个人空间继续可用，企业空间可见性按成员授权计算。
