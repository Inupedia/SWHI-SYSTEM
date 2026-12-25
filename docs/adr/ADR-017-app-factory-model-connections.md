# ADR-017：应用工厂模型连接

- **状态**：已被 [ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md) 取代
- **日期**：2026-12-12
- **关联**：[ADR-016](ADR-016-app-factory-runtime-and-release.md)、[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)

- 应用工厂的管理员可维护一套全局模型连接。Factory BFF 使用平台会话重新核验角色，写入需通过精确 Origin 与会话 CSRF 校验。
- 服务商标识映射到固定的官方 HTTPS 端点。BFF 保存前对开发模型和视觉模型分别执行一次最小请求，测试图像由工程生成。
- Factory PostgreSQL 使用 AES-256-GCM 存储 API Key。独立部署密钥 `FACTORY_MODEL_SETTINGS_SECRET` 保留在 BFF；旧部署未提供时用 `FACTORY_INTERNAL_TOKEN` 派生。备份数据库时同时保留部署密钥。丢失或更换密钥时由管理员重新保存提供方配置。
- 任务派发时，BFF 在受认证的 Runner 内部 RPC 请求中传递该次任务的模型连接。Runner 子进程通过环境变量引用接收密钥，DSH 配置补丁只包含引用名称和模型路由。使用已锁定版本的 DSH pi-ai OpenAI Chat Completions 适配器，保留现有 Landlock 边界。
- 已有的 `DEEPSEEK_API_KEY` 仍可作为 Runner 启动配置的后备。未配置任何密钥时，Runner 可以运行健康检查并拒绝生成任务。
