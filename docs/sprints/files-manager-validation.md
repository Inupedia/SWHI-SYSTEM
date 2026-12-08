# Files 文件管理器功能修正验收

状态跟踪适用于 [Files 专项评审](files-manager-plan.md)，完成一个验收项才记录 PASS。

| 领域 | 状态 | 当前证据 |
| --- | --- | --- |
| Files API 集成 | PASS | 真实 PostgreSQL 应用迁移 0003–0009。覆盖 125 项分页与定位、节点权限、递归复制和迁移、归档、独立副本回收、版本恢复、按标签检索、分片偏移校验及续传、250 项后台索引 |
| 分页、选择、导航与剪贴板 UI | PASS | Local Server Chromium 实测 103 项分页、Shift 范围、Command 切换和跨页全选、键盘复制和剪切、粘贴、批量回收、后退和前进，以及深链接定位末页条目 |
| 复杂操作 UI 其余场景 | NOT RUN | WebKit 键盘操作、跨位置拖放、共享深链接和快速切换请求代次待专项验收 |
| 传输与目录上传 | PASS | 浏览器实测已有分片不重传、下载进度与取消重试、目录层级及空子目录。Local Server 复测并校验 128 MiB 文件 SHA-256 |
| 本地存储位置 | NOT RUN | 已实现多目录与快照降级。原生挂载授权、持久化和重新授权待实际环境验证 |
| NAS | NOT RUN | PostgreSQL 后台索引测试使用测试目录。物理挂载、连接恢复和多 NAS 联调待验收 |
| XLSX、PDF、CAD/BIM 查看与打印 | PASS | Local Server Chromium 和 WebKit 使用实际 XLSX、DXF、DWG 2018、IFC4 文件，验证工作表、PDF 两页打印内容、CAD 图层和测距、BIM 构件属性和缩略图 |
| 查看器其余格式 | NOT RUN | PPT、音视频和大文件浏览等场景待专项验收 |
| ZIP 压缩与解压 | PASS | 真实 PostgreSQL 往返验证文件内容、空目录、权限、重名和无效 ZIP。Chromium 与 WebKit 从已部署的 Files 创建归档并还原空目录 |
| 组织与检索 | NOT RUN | 实现版本、标签、快捷方式、批量重命名和索引搜索。其余浏览器流程待验收 |
| Local Server 部署 | PASS | `9ef3311` 应用 Files 迁移 0003–0009 和 Platform 迁移 0004。查看器增量 `f8afa39` 已更新 Files Web、File API 和预览容器，无新增迁移 |

## 工程检查

| 命令 | 状态 | 结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 全部 15 个包 |
| `pnpm lint` | PASS | 0 错误，Gantt `viewConfig` 依赖原有警告 |
| `pnpm typecheck` | PASS | 23 项任务 |
| `pnpm test` | PASS | 23 项任务，真实 PostgreSQL 集成测试启用 |
| `pnpm build` | PASS | 15 个包的生产构建 |
| `pnpm test:e2e` | FAIL | 上轮的 4 项 System 用例通过。本轮在合并桌面改动后的基线运行，Chromium、WebKit 共 4 项 System 用例失败。两种浏览器均发现小组件刷新请求重复，并在第二次添加小组件时超时。Files 专项浏览器验收通过 |

## Local Server 浏览器验收

- Chromium 和 WebKit 从 System 通过独立 Origin 启动 Files，验证创建目录、上传 PDF、Quick Look 和完整 Viewer、共享与撤销、代理 HTTP 206、只读挂载位置、回收与恢复、锁屏鉴权及同名目录隔离。WebKit 首轮控制台断言未通过，单独重跑通过且控制台无错误。
- Chromium 额外验证实际下载事件和 ZIP 响应、105 个条目分两页返回，以及经实际反向代理读取分片偏移并继续上传。使用 DOCX 请求容器内的 LibreOffice 后，校验返回的 PDF 及其提取文本。
- 验收运行在 Local Server 的现有私有环境。测试账号已停用并撤销会话，专用测试文件数为 0。现有挂载位置使用 Docker volume，实体 NAS 连通性及断线恢复仍待验证。

## 传输与 ZIP 增量验收

- 本机以真实 Platform API、Files API 和 PostgreSQL 联调 Chromium 与 WebKit。9 MiB 上传在第二个分片遇到中断后重试，从 4 MiB 处继续上传。限速连接可观察下载进度、取消传输并重新下载，校验文件 SHA-256。浏览器目录选择器保留了文件层级。Chromium 在 Files 独立页面拖入真实目录时，空子目录与非空子目录均落库。
- Local Server 部署 Files Web 和 File API，实际运行镜像摘要分别以 `199237116500` 和 `ece1c2230b03` 开头。Chromium 和 WebKit 从 System 宿主打开 Files，完成分片上传、浏览器保存和 SHA-256 校验，并通过界面创建 ZIP 和还原空目录。
- Chromium 在 Local Server 单次上传并下载 128 MiB 测试文件。上传含一次人为中断及界面重试，耗时约 6 秒，确认服务端已有的首个分片未再次上传。浏览器保存文件并完成 SHA-256 比对约 3 秒。此处为单次局域网观测。
- 目录选择器提供文件列表，保留空目录使用拖入目录流程。上传续传由当前网页传输队列管理，下载进度统计服务端传出的字节，文件保存由浏览器执行。
- 增量验收使用专用账号与临时目录。测试账号已停用并撤销会话，验收生成的文件节点已全部清理。

## 查看器增量验收

- 本机使用真实 PostgreSQL、Platform API、Files API 和 LibreOffice。Chromium 和 WebKit 均验证了 XLSX 工作表切换、稀疏行及格式化值，PDF 文本搜索和两页打印内容生成，DXF 图层与测距，以及 buildingSMART IFC4 样例的构件渲染与属性选择。
- Chromium 和 WebKit 复测文件行双击定位及 CAD/BIM 网格缩略图。缩略图在首次打开对应预览后生成。本地 Office 和 DWG 可由用户显式上传后使用转换预览。
- 更新 Local Server 上的 Files Web、File API 和隔离预览容器，运行镜像摘要分别以 `40ebe52c6987`、`a7c2efc9295e1`、`885c326b8cb0` 开头。File API 就绪、Unix socket 可用，Files Origin 返回包含 `wasm-unsafe-eval` 的 CSP。
- Chromium 和 WebKit 从已部署的 System 宿主打开 Files，实测工作表、PDF 打印内容、DXF 快速预览、DWG 2018 服务端转换及 IFC4 构件选择。两种浏览器均验证网格显示真实工程缩略图。验收账号已停用，相关会话已撤销，剩余测试节点为 0。
