# S8 第二轮评审整改验收

基线提交为 `8213939`。历史验收见 [S8 硬化验收报告](S8-hardening-validation.md)。

| 复查项 | 状态 | 验证范围 |
| --- | --- | --- |
| 评审引用的 CI | PASS | [GitHub Actions #47763287383](https://github.com/Inupedia/SWHI-SYSTEM/actions/runs/47763287383) 最终成功，包含真实数据库测试、两种浏览器与高危生产依赖审计。 |
| App 服务凭据与核销 | PASS | PostgreSQL 验证跨 App、跨 Origin 和浏览器请求被拒绝，轮换凭据重叠期间并发核销仅一次成功。 |
| 平台会话族 | PASS | 已有会话迁移后保留凭据摘要、锁屏和过期时间。新绑定按当前会话返回状态，锁屏拒绝票据兑换，解锁轮换后旧票据失效，注销后业务绑定变为 `inactive`。 |
| Widget | PASS | 验证 Widget 命名空间、Provider 所属 App、固定 HTTP 端点、禁止重定向。Chromium 与 WebKit 通过真实 API 首次加载，再注入浏览器网络故障，确认旧数据时间、非重叠刷新及重试恢复。 |
| Todo | PASS | 验证真实 HTTP Provider，以及超时、取消、来源校验和故障降级。 |
| Production Management 业务闭环 | NOT RUN | Phase 2 接入真实 Production Management 时，验证 Host 票据交付、Production Management BFF Cookie 与逐请求会话核验，以及实际 Production Management Widget 和 Todo 数据。 |
| 生产部署 | NOT RUN | 已验证两份 Compose 配置和部署脚本语法。部署及真实服务密钥由目标环境配置。 |

| 检查命令 | 状态 |
| --- | --- |
| `pnpm check:boundaries` | PASS |
| `pnpm lint` | PASS |
| `pnpm typecheck` | PASS |
| `pnpm test` | PASS，41 项单元、契约和集成测试 |
| `pnpm build` | PASS |
| `pnpm test:e2e` | PASS，Chromium 与 WebKit 共 4 项 |
| `node scripts/verify-prod-artifacts.mjs` | PASS |
| `pnpm audit --prod --audit-level=high --registry=https://registry.npmjs.org` | PASS |

实测使用独立 PostgreSQL 16 测试库。Chromium 曾在循环验收中于 Spotlight 结果就绪前按下 Enter，修正测试同步点后，Chromium 与 WebKit 共 4 项重跑通过。构建期间 Rollup 提示忽略 Zod 的两处注解，生产构建和产物扫描成功。
