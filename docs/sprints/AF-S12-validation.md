# AF-S12 验收记录

| 检查 | 状态 | 结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | FAIL | 现有 Files BIM/CAD 和 System 登录、锁屏页面触发硬编码颜色检查。 |
| `pnpm lint` | PASS | 现有 Gantt Hook 依赖警告保留。 |
| `pnpm typecheck --concurrency=2` | PASS | 工作区 27 项任务通过。 |
| `pnpm test --concurrency=2` | FAIL | Files 存储测试在 Windows 清理测试目录时出现 `ENOTEMPTY`。应用工厂 UI、服务和契约包专项测试 27 项通过。 |
| `pnpm build --concurrency=2` | PASS | 18 个工作区任务通过，独立 Node 24 Runner 镜像构建成功。 |
| `pnpm test:e2e` | BLOCKED | 标准套件使用本地工作区占用的 3001 端口。以独立数据库和临时服务端口验证应用工厂模型设置。 |
| 浏览器专项 | PASS | 真实平台登录、启动台、统一票据与模型设置鉴权正常。通义千问预设正确，百炼返回 HTTP 401 后数据库无写入。 |
| 工作台交互 | PASS | 管理员可从窗口右上角和首次配置提示打开设置。验证了按需展开模型参数、失败后保留表单、关闭时清空密钥、恢复草稿与键盘焦点。390px 窗口内对话框无横向溢出。普通员工看不到入口，直调设置接口返回 403。从应用详情返回列表时保留筛选项。 |
| 密钥存储 | PASS | PostgreSQL 临时表验证密文持久化、设置读取不带密钥、Runner 配置还原和错密钥拒绝。 |
| Runner 及网关本地部署 | PASS | Node 24 Runner、Factory BFF、网关就绪。Landlock 启动、内部回调鉴权和 Linux 模板构建通过。DSH 文本、图像和流式响应经本机协议桩验证。 |
| Runner 浏览器 | PASS | Chromium Headless Shell 136 和 WebKit 18.4 在运行容器中完成渲染与截图。 |
| 真实供应商生成 | BLOCKED | 本机未配置有效商用 API Key，尚无真实开发模型或视觉模型的完整生成证据。 |
