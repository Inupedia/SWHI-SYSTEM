# S7 Plan — 全量验收（T01–T25）、性能/备份演练与交付文档

> **阶段**：Sprint 7（Phase 1 最终验收）  
> **参考计划**：`plan.md` §11、§12 (T01–T25)、§13、§14  
> **日期**：2026-12-07

## 1. 目标与范围

1. **端到端全栈回归（Playwright Chromium + WebKit）**：
   - 同时启动真实 PostgreSQL 16、Platform API（`127.0.0.1:3001`）、System Shell（`127.0.0.1:5173`）与独立 origin SDK 验证应用（`127.0.0.1:5174`）。
   - 端到端覆盖 T04–T22 全部真实用户路径、双用户隔离、跨标签页同步、独立 origin SDK 交互、故障注入、无外部模型网络请求与多分辨率（1366×768、1920×1080、1280×720）截图。
2. **生产构建产物扫描与安全审计（T24）**：
   - 扫描生产构建产物确认无 test app fixture、无硬编码秘密、无默认账号密码、无虚假业务数据。
   - 检查生产依赖审计与许可证清单。
3. **性能基线与 PostgreSQL 备份恢复演练（T25）**：
   - 实测 50 并发用户会话/目录/偏好读取 p95 延迟与错误率，记录机器配置与数据库状态。
   - 在真实 PostgreSQL 容器内执行 `pg_dump` → 隔离库恢复 → 数据完整性核验演练并留存日志。
4. **生产部署配置与全套文档交付**：
   - `infra/compose.prod.example.yml`、`infra/proxy/nginx.prod.example.conf`、`Dockerfile`
   - `README.md`、`docs/architecture/overview.md`、`docs/design/design-system.md`、`docs/security/threat-model.md`、`docs/operations/deployment-and-recovery.md`、`docs/adr/ADR-010-deployment-performance-and-security-acceptance.md`
   - 汇总 `docs/sprints/S7-validation.md`（T01–T25 逐项状态、证据路径与诚实限制说明）。
