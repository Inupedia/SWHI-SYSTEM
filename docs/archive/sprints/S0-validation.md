# S0 Validation — 上游验证与基线验收证据

> **阶段**：Sprint 0  
> **日期**：2026-12-07  
> **状态**：**PASS**

## 1. 验收矩阵状态

| ID | 验收项 | 状态 | 证据与说明 |
|---|---|---|---|
| T01 | 上游 commit、许可证与资产来源已确认；视觉基线可重现 | **PASS** | 见下表与 `docs/upstream/*`、`docs/adr/ADR-001-upstream-selection-and-sync.md`、`THIRD_PARTY_NOTICES.md` |

## 2. 实际执行命令与结果

1. **上游克隆与版本固定**（外部 scratch 目录，未污染仓库）：
   - `Thanas-R/Thanas-OS`: `5a430db1abf4c4545c88c717b9eaebb1d789a0ae` (`main`) — MIT License (`Copyright (c) 2026 Thanas R`)
   - `wdzierson/aspect-os`: `99c0e09a1891693818bfbe96fcdcea11b88d70ff` (`main`) — 无根 LICENSE 文件（子包声明 MIT）→ 仅架构参考，不复制代码
   - `os-js/OS.js`: `0aa874455e1ca5a31e7be193b3be14080300c2c1` (`master`) — BSD 2-Clause
   - `os-js/osjs-common`: `45d60ea1fdd8dba765a1e74bc861e1ff741c8d33` (`master`) — BSD 2-Clause
2. **ThanasOS 实证构建**：
   - 环境：macOS ARM64，Node `v22.22.2`，pnpm `10.33.2`
   - 命令：`npm ci --no-audit --no-fund && npm run build`
   - 结果：退出码 `0`，构建耗时 `4.76s`，CSS `161.22 kB`（gzip `25.44 kB`），JS `3,016.38 kB`（gzip `886.95 kB`）。
3. **视觉基线采集**：
   - 命令：Playwright Chromium 连接本地 `vite preview --port 4179`
   - 产出：`docs/upstream/screenshots/` 下 6 张 PNG 截图（1366×768 与 1920×1080 桌面、启动页、Spotlight、Control Center），已人工读取核验无白屏。

## 3. 发现的风险与偏差

- AspectOS 缺少仓库根目录 `LICENSE` 文件：已通过 ADR-001 决策禁止复制其源码，改为纯架构参考并在 `packages/system-core` 自主实现。
- ThanasOS 含大量商标图标、未明来源 JPG 壁纸、Google Fonts 外链与 `ful1e5/apple_cursor` 光标：已通过 ADR-001 决策全部排除，S1/S4 采用自研原创自托管资产与系统字体栈。
- 本地 Docker CLI 默认指向 OrbStack socket（当前未启动）：将在 S3 启动 OrbStack PostgreSQL（或核查本地容器启动状态），不阻塞 S0–S2。

## 4. 未完成事项

- 无（S0 Exit Gate 全部满足，可进入 S1）。
