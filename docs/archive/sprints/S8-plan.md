# S8 第二轮评审整改计划

- 完成 Platform API 的 App 与 Origin 独立服务凭据、密钥轮换配置、票据核销和业务会话族在线核验。
- 完成 Widget 命名空间、Provider 归属、受控业务端点、旧数据标识与单请求刷新。Widget 和 Todo 共用超时、取消和限流。
- 在独立 PostgreSQL 测试库和 Chromium / WebKit 验证平台契约与桌面行为，核对评审引用的 CI 最终状态。
- Phase 2 接入真实 Production Management 后完成从 Host 到 Production Management BFF 的票据交付、业务 Cookie 签发及撤销联动验收，并验证真实 Production Management Provider。
