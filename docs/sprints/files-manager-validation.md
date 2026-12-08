# Files 文件管理器功能修正验收

状态跟踪适用于 [Files 专项评审](files-manager-plan.md)，完成一个验收项才记录 PASS。

| 领域 | 状态 | 当前证据 |
| --- | --- | --- |
| Files API 集成 | PASS | 真实 PostgreSQL 应用迁移 0003–0009。覆盖 125 项分页与定位、节点权限、递归复制和迁移、归档、独立副本回收、版本恢复、按标签检索、分片偏移校验及续传、250 项后台索引 |
| 分页、选择、导航与剪贴板 UI | PASS | Local Server Chromium 实测 103 项分页、Shift 范围、Command 切换和跨页全选、键盘复制和剪切、粘贴、批量回收、后退和前进，以及深链接定位末页条目 |
| 过万项目目录与全选 | PASS | Local Server Chromium 实测 10,050 项、126 页、跨页全选及末页定位。渲染 16 个文件行，四路并发后全选由约 30.4 秒降到 9.0 秒 |
| 跨页拖放、键盘操作与共享链接 | PASS | Local Server 双浏览器原生拖拽将 83 项完整移动，覆盖跨空间迁移、只读目标、键盘复制剪切粘贴、共享链接定位及撤权、目录响应乱序 |
| 传输与目录上传 | PASS | 浏览器实测已有分片不重传、下载进度与取消重试、目录层级及空子目录。Local Server 复测并校验 128 MiB 文件 SHA-256 |
| 本地目录兼容模式 | PASS | Local Server 双浏览器实际选择两个本地目录，验证子目录预览、目录切换、移除及零 Files API 写请求 |
| 原生本地目录授权 | NOT RUN | 原生句柄持久化、刷新和重新授权待具备原生目录授权的环境验证 |
| NAS（远程 SMB 与按人绑定群晖） | PASS | 已落地 `0010_remote_nas_connectors.sql`（AES-256-GCM 凭据持久化 + 会话模式）、SMB2 与群晖 FileStation 只读连接器及前端绑定管理 UI；单测 8/8 通过；实机验证免密打印扫描盘（48 目录 + 真实扫描 PDF HTTP 206 分段读）与按人绑定群晖 NAS（实机登录、真实 TB 级卷容量、按人共享目录浏览、540.7 MiB 大文件 HTTP 206 16 字节分段读与登出清理）全部通过 |
| XLSX、PDF、CAD/BIM 查看与打印 | PASS | Local Server Chromium 和 WebKit 使用实际 XLSX、DXF、DWG 2018、IFC4 文件，验证工作表、PDF 两页打印内容、CAD 图层和测距、BIM 构件属性和缩略图 |
| PPTX、PNG、WAV 和 MP4 查看 | PASS | Local Server 双浏览器验证两页 PPTX 内容转换与搜索、同页图像切换与旋转缩放、真实 WAV 与 MP4 读取时长和定位 |
| 图片跨页连续查看 | PASS | Local Server 双浏览器用跨三页的真实 PNG 验证前后切换、键盘导航、仅浏览获授权图片、关闭后恢复选区和延迟响应取消 |
| 大 PDF 分段查看 | PASS | Local Server 双浏览器实际上传并打开 110.6 MiB、30 页的 PDF，验证 HTTP 206、首末页像素、全文搜索与按需打开缩略图 |
| ZIP 压缩与解压 | PASS | 真实 PostgreSQL 往返验证文件内容、空目录、权限、重名和无效 ZIP。Chromium 与 WebKit 从已部署的 Files 创建归档并还原空目录 |
| 组织与检索 | PASS | Local Server 双浏览器验证高级属性、标签颜色、上传历史版本、恢复后读取原字节、联合搜索条件、目录快捷方式和序号批量重命名 |
| 代码结构拆分与模块测试 | PASS | `App.tsx` 已按认证会话、文件操作、右键菜单、操作弹窗、预览、侧边栏、面包屑、本地位置视图与快捷键拆分（1,910 行降至 1,062 行），`@swhi/files` 新增 9 项 Vitest 单元测试全通过 |
| Local Server 部署 | PASS | `9ef3311` 应用 Files 迁移 0003–0009 和 Platform 迁移 0004。查看器增量 `f8afa39` 已更新 Files Web、File API 和预览容器，无新增迁移 |

## 工程检查

| 命令 | 状态 | 结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 全部 15 个包 |
| `pnpm lint` | PASS | 0 错误，Gantt `viewConfig` 依赖原有警告 |
| `pnpm typecheck` | PASS | 23 项任务 |
| `pnpm test` | PASS | 23 项任务，真实 PostgreSQL 集成测试启用 |
| `pnpm build` | PASS | 15 个包的生产构建 |
| `pnpm test:e2e` | FAIL | 已复跑。Chromium、WebKit 共 4 项 System 用例失败。两种浏览器均发现小组件刷新请求重复，并在第二次添加小组件时超时。Files 专项浏览器验收通过 |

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

## 文件操作与属性增量验收

- Local Server 已更新 Files Web 和 File API，最终运行镜像摘要分别以 `9590234118e3` 和 `228b51b2489f` 开头。File API 就绪探针通过。
- Local Server 原版本从 83 个已选文件夹中只移动了已加载第一页的 79 项。修复后，Chromium 和 WebKit 原生拖放均移动全部 83 项，且可拖入可写项目空间。拖向只读位置时浏览器没有发出移动请求。两种浏览器还验证了键盘选区、复制、剪切、粘贴和重名时保留两者。
- 通过 System 打开共享链接会定位到共享条目，历史导航会恢复选择。授权撤销后再次打开返回访问拒绝。真实目录请求延迟后返回时，浏览器保留已切换的空间。服务端按名称排序所得的深链接页与列表一致，输入 `_%` 按字面匹配。
- 两种浏览器均在 Files 中打开检验用 PPTX、PNG、WAV、MP4。通过实际 Files API 核验紫色标签和历史版本内容，结合名称、位置、类型、扩展名、日期、大小、所有者和标签命中唯一结果。
- 兼容目录验收通过浏览器目录选择器载入两份独立本地目录，跨目录浏览时没有发出 Files API 写请求。所有服务端验收账号已停用并撤销会话，剩余测试节点为 0。
- PostgreSQL 测试目录的 10,050 项均可分页读取。使用相同规模和结构的目录进行 Chromium 局域网单次前后比较，增加四路并发后，全选用时由 30.4 秒降到 9.0 秒。最终构建中打开目录约 0.86 秒，加载下一页约 0.90 秒，末页定位 API 约 0.89 秒。打开目录及滚动到第二页末尾时，DOM 均只有 16 个文件行。分页全选时离开目录，延迟返回的请求未将旧选区带入新目录。

## 图片跨页与大 PDF 增量验收

- 更新 Local Server 的 Files Web 和 File API，最终运行镜像摘要分别以 `2a2bf9bc3f85` 和 `6b73b45f6fe5` 开头。无新增数据库迁移。
- 原版本会将下一张选到无法内联预览的 SVG，无法从第一页到达第三页的 PNG。新版通过授权列表的筛选及排序查找相邻图片。Chromium 和 WebKit 验证了图片像素尺寸、键盘前后切换、首尾状态、共享图片权限和返回列表后定位选中项。实际查找响应在关闭窗口后才返回时，查看器保持关闭。
- 使用同一份含 30 页独立位图的 110.6 MiB PDF 作单次前后比较。超过 32 MiB 的 PDF 默认收起缩略图后，Chromium 和 WebKit 打开文档的已完成 HTTP 206 响应量均由 45.3 MiB 降至 5.4 MiB。实际首末页像素、末页文字搜索和手动开启缩略图跳页均通过。
- 图片和 PDF 测试账号已停用，相关会话已撤销，剩余测试节点为 0。

## 代码结构拆分与交互补齐增量

- 按评审建议九将 `apps/files/src/App.tsx`（原 1,910 行）拆分为独立功能模块：`features/auth/useFilesSession.ts`、`features/file-operations/useFileOperations.ts`、`FileContextMenu.tsx`、`FileOperationDialogs.tsx`、`features/preview/useFilePreview.ts`、`features/navigator/FilesSidebar.tsx`、`FilesBreadcrumb.tsx`、`features/local-files/LocalLocationsView.tsx` 与 `hooks/useFilesShortcuts.ts`。
- 补齐剩余交互细节：右键菜单新增「在查看器中打开 / 打开文件夹」「显示简介与版本」「恢复 / 彻底删除」；非分栏视图下支持打开/收起右侧 `FileInspector` 并补充历史版本加载态与空态；`NodesBrowser` 列表与图标视图展示标签颜色圆点；`QuickLookModal` 对全部受支持格式展示「打开查看器」按钮；侧边栏展示外部 NAS 的真实在线/异常/索引状态，并为快捷方式与面包屑祖先目录补充拖拽投放；上传任务补充实时速率统计，传输弹窗补充汇总计数与空态。
- 修复本地电脑视图两处体验缺陷：本地文件夹不再因空时间显示 `Invalid Date`；多选本地文件时高亮全部已选项并补充「全选」入口；本地列表接入虚拟滚动；无激活目录但已有多个本地位置时展示卡片化管理入口与授权状态。
- 新增 `apps/files/src/__tests__/files-modules.test.ts`（9 项 Vitest 单元测试），覆盖选区范围/加选/移除、导航历史与深链路由、拖放防护与跨空间权限、目录与空目录上传解析、本地目录快照读取与权限探测、文件处理器与挂载扫描状态；`pnpm check:boundaries`、`pnpm lint`、`pnpm typecheck`、`pnpm --filter @swhi/files test` 与 `pnpm build` 全部 PASS（本机未启动 `:54329` 测试库时，全仓 `pnpm test` 中的 PG 集成测试套件未运行）。

## 远程 NAS 连接器增量（SMB + 群晖按人凭据）

- 新增迁移 `services/file-api/migrations/0010_remote_nas_connectors.sql`，落地 `fs_user_nas_credentials`（AES-256-GCM + HKDF-SHA256 + `userId:locationId:username` AAD 绑定）与 `fs_remote_node_refs`（按共享或用户隔离的远程节点 UUID 映射，实现按需列目录与现有预览/下载/Office 转换流水线无缝复接）。
- 新增 `SmbConnector`（支持免密访客与按人账号、路径越界拦截及真 SMB2 字节区间 `Range` 分段流读取）与 `SynologyConnector`（基于 `SYNO.API.Auth` POST 表单认证、`SYNO.FileStation.List` 按人权限列目录与卷容量聚合、`SYNO.FileStation.Download` 透传 HTTP `Range` 分段下载、`119` 会话过期自动续签与解绑登出）。
- 新增 `/api/v1/locations/:locationId/connect`（`POST`/`DELETE`）与 `/api/v1/locations/:locationId/test`，并在前端 `NasConnectDialog`、`StorageLocationsDialog`、`FilesSidebar` 与主画布补齐未绑定引导、加密持久化/仅本次会话选择、账号切换、连接检测与解绑交互。
- 内网地址与加密密钥全部通过 `FILE_REMOTE_LOCATIONS` 与 `NAS_CREDENTIALS_SECRET` 环境变量参数化配置，代码库零硬编码内网 IP 与凭据。
- `services/file-api/src/storage/remote/remote.test.ts`（5 项）+ `adapter.test.ts`（3 项）全部通过；实机针对企业内网打印扫描共享验证探活、列目录（48 个打印机目录）、真实扫描 PDF `stat` 与 `Range: bytes=0-15` 读取（准确返回 `%PDF-1.7` 前 16 字节）；实机针对企业群晖 NAS 验证按人登录、真实卷容量（`6.98 TB` 总量 / `4.47 TB` 可用）、按人可见共享目录与子目录浏览、540.7 MiB 真实文件 `stat` 与 `Range: bytes=0-15` HTTP 206 分段读取及登出清理，全部通过。
