# ADR-001：上游选择、许可边界、资产替换与同步策略

- **状态**：已采纳（S0 实证确认）
- **日期**：2026-12-07
- **相关规范**：[`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)、[`AGENTS.md`](../../AGENTS.md)

## 背景

SWHI System 需要建设企业级 macOS 风格 Web 桌面工作空间，同时保证长期可维护的 Headless Core、清晰服务生命周期和合规的知识产权边界。备选上游包括 ThanasOS、AspectOS 与 OS.js。

## 实证结果（S0）

1. **ThanasOS**（commit `5a430db1abf4c4545c88c717b9eaebb1d789a0ae`，分支 `main`）：根路径存在完整 MIT License（`Copyright (c) 2026 Thanas R`），实测 `npm ci && npm run build` 顺利通过。其视觉与交互层次（Liquid Glass、Dock 余弦放大、Launchpad 动效、Spotlight 玻璃弹层、Window 交通灯外框）达到预期基线，但仓库内的第三方品牌图标、macOS 命名壁纸、个人肖像、光标 SVG 及 Google Fonts CDN 外链不具备企业商用/内网合规条件。
2. **AspectOS**（commit `99c0e09a1891693818bfbe96fcdcea11b88d70ff`，分支 `main`）：子包 `package.json` 标注 MIT，但仓库根目录无 `LICENSE` 全文；同时其 `WindowManager` 与 `createOSStore` 存在两份状态同步。
3. **OS.js / osjs-common**（commits `0aa874455e1ca5a31e7be193b3be14080300c2c1` / `45d60ea1fdd8dba765a1e74bc861e1ff741c8d33`）：完整 BSD 2-Clause 许可，其 Service Provider 生命周期（init/start/destroy 与依赖图）设计简洁，但其实现为非严格 TS 且依赖全局 service locator（`core.make`）。

## 决策

1. **唯一主要视觉与交互代码参考底座为 ThanasOS（MIT）**：仅选择性移植/重构其纯前端视觉样式与桌面交互算法（Dock 放大、Window 外框、Liquid Glass 材质、Launchpad/Spotlight/MenuBar 动效），并完整保留 MIT 版权声明于 `THIRD_PARTY_NOTICES.md`。
2. **AspectOS 与 OS.js 仅作为架构参考，不复制其源码，不安装其 npm 包**：我们在 `packages/system-core` 中自主编写单一权威 Zustand vanilla Store 与严格类型化 `ServiceContainer`。
3. **静态资产零未授权继承**：彻底不迁入 ThanasOS 的任何 PNG/JPG 图标、壁纸、个人照片、光标 SVG 或外部字体 CDN。全部替换为本项目原创 SVG/CSS/自托管资产与系统字体栈。
4. **同步策略（选择性人工移植，禁止自动合并）**：不建立 git submodule/subtree 自动同步上游。未来如上游出现值得借鉴的视觉改进，必须以独立变更任务评审许可、手动适配并经过 Playwright 视觉回归验证后合入。

## 后果

- **正面**：知识产权完全清晰、生产产物无冗余第三方大体积库（剔除 mapbox/recharts/supabase 等后包体大幅缩小）、架构从第一天起保持单权威状态与企业级边界。
- **代价**：需要在 S1/S4 自主设计原创壁纸与系统应用图标，并持续用 Playwright 截图确保视觉质感不低于 S0 基线。
