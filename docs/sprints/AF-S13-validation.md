# AF-S13 验收记录

| 检查 | 状态 | 结果 |
| --- | --- | --- |
| `pnpm check:boundaries` | FAIL | Files 的 BIM/CAD 预览和 System 登录/锁屏含既有硬编码颜色。 |
| `pnpm lint` | PASS | 既有 Gantt `useMemo` 依赖警告，无错误。 |
| `pnpm typecheck --concurrency=2` | PASS | 27 个任务通过。 |
| `pnpm test --concurrency=2` | FAIL | Windows 文件 API 存储测试在 NAS 临时目录清理时返回 `ENOTEMPTY`。 |
| App Factory 专项 Vitest | PASS | 27 项通过。 |
| `pnpm build --concurrency=2`、Runner 容器构建 | PASS | 工作区生产构建通过，Runner 使用 Node 24 重新构建。 |
| `pnpm test:e2e` | PASS | Chromium 与 WebKit 合计 21 项通过、15 项跳过。其中 14 项视觉检查缺少 Windows 基线，1 项 WebKit 键盘用例按仓库配置跳过。 |
| Runner 预算和修复进度 | PASS | 8 项通过，含超 220 次、超 1000 万 Token 的持续计量与停滞处理。 |
| 隔离 PostgreSQL | PASS | 验证旧预算耗尽任务继续、所有者检查、并发重复请求、累计用量、临时故障重新排队及暂停不创建版本。 |
| 容器检查点 | PASS | 新 Runner 实例读取原工作区、会话与用量，并拒绝身份不匹配的检查点。原有 40 次调用的任务工作区已确认与任务 ID 和需求哈希匹配。 |
| 本地部署 | PASS | System、生产管理、文件、App Factory 页面以及 API、Runner、Gateway 健康检查响应正常。三个业务应用已登记和授权。 |
| 真实模型生成、安装和调用新计算器 | NOT RUN | 本轮未追加模型调用。已耗尽预算的原任务仍暂停。 |
