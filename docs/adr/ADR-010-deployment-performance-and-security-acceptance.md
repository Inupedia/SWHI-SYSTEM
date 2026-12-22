# ADR-010：部署架构、性能基线、备份恢复与安全验收策略

> **Superseded / Evolved 注记**：本 ADR 记录初始单体部署与性能/备份验收基线（原位保留以维持 ADR 连续编号）。现役部署已演进为统一 `swhi-web` 多端口静态网关 + 6 份模块化 `infra/compose*.yml` + 4 个锁定持久卷 + 不可变标签与原子静态回滚（详见 [`docs/ops/deployment-and-recovery.md`](../ops/deployment-and-recovery.md) 与 [`docs/ops/files-backup-and-rollback.md`](../ops/files-backup-and-rollback.md)）。

- **状态**：部分被 [`docs/ops/deployment-and-recovery.md`](../ops/deployment-and-recovery.md) 取代
- **日期**：2026-12-07
- **关联**：[`docs/ops/deployment-and-recovery.md`](../ops/deployment-and-recovery.md)

## 背景

Phase 1 交付必须证明系统在真实数据库、真实跨源浏览器与生产安全配置下可稳定部署、可恢复且无测试/演示残留。

## 决策

1. **单实例模块化单体优先**：同源 Nginx 静态托管 + Fastify API + PostgreSQL 16 持久卷，不引入无实际需求的微服务、消息队列或 Redis。
2. **开发测试环境实测基准（非正式生产 SLA）**：通过自动化脚本实测 50 并发用户的会话/目录/偏好读取 p95 延迟与错误率、连续 50 次窗口生命周期回收、生产包体体积与真实 `pg_dump`/`pg_restore` 隔离库恢复（后续备份恢复演进见 [`docs/ops/deployment-and-recovery.md`](../ops/deployment-and-recovery.md) 与 [`docs/ops/files-backup-and-rollback.md`](../ops/files-backup-and-rollback.md)）。
3. **双内核浏览器预筛**：Playwright 覆盖 Chromium 与 WebKit（1366×768、1920×1080、1280×720、深浅色、reduced-motion 与缩放），明确标注 WebKit 预筛不等同原生 WebView2/WKWebView 认证。
4. **生产构建零测试残留门禁**：自动化产物扫描脚本验证 `apps/system/dist` 与 `services/platform-api/dist` 不含测试应用 fixture、默认弱密码或模拟业务数据；生产配置缺失安全项时拒绝启动。

## 后果

- S7 交付拥有可复现的自动化证据链，正式上线前仍需结合企业真实网络、IdP 与容量标准执行企业级签认。
