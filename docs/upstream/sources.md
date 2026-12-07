# 上游参考来源与核查记录（S0）

> **核查日期**：2026-12-07  
> **核查方式**：在独立只读临时目录克隆上游仓库，核验真实 commit SHA、默认分支、许可证文件、依赖锁文件、构建结果及静态资产授权。

## 1. 上游仓库清单

| 仓库 | URL | 默认分支 | 固定 Commit SHA | 许可证核验结果 | 角色定位 |
|---|---|---|---|---|---|
| ThanasOS | `https://github.com/Thanas-R/Thanas-OS` | `main` | `5a430db1abf4c4545c88c717b9eaebb1d789a0ae` | **MIT License**（根 `LICENSE` 明确存在，`Copyright (c) 2026 Thanas R`） | 唯一主要视觉与交互参考/选择性代码复用基础 |
| AspectOS | `https://github.com/wdzierson/aspect-os` | `main` | `99c0e09a1891693818bfbe96fcdcea11b88d70ff` | **无根 `LICENSE` 文件**（各子包 `package.json` 标注 `"license": "MIT"`，但缺少完整许可证文本） | 仅作 Headless Core 架构参考；**不直接复制源码** |
| OS.js | `https://github.com/os-js/OS.js` | `master` | `0aa874455e1ca5a31e7be193b3be14080300c2c1` | **BSD 2-Clause License**（根 `LICENSE` 明确存在，`Copyright (c) Anders Evenrud`） | 仅作 Service Provider 与生命周期架构参考 |
| osjs-common | `https://github.com/os-js/osjs-common` | `master` | `45d60ea1fdd8dba765a1e74bc861e1ff741c8d33` | **BSD 2-Clause License**（根 `LICENSE` 明确存在，`Copyright (c) Anders Evenrud`） | 审阅 `CoreBase` 与 `ServiceProvider` 依赖图机制；自主实现 TS 版本 |

## 2. ThanasOS 实证构建与技术栈

- **包管理与锁文件**：同时存在 `package-lock.json`、`bun.lock`、`bun.lockb`；在 Node `v22.22.2` 下执行 `npm ci --no-audit --no-fund && npm run build` 成功（536 packages，构建耗时 `4.76s`）。
- **前端栈基线**：
  - `react` `^18.3.1`、`react-dom` `^18.3.1`、`react-router-dom` `^6.30.1`
  - `typescript` `^5.8.3`、`vite` `^5.4.19`、`@vitejs/plugin-react-swc` `^3.11.0`
  - `tailwindcss` `^3.4.17`、`tailwindcss-animate`、`class-variance-authority`、`clsx`、`tailwind-merge`
  - Radix UI primitives (`@radix-ui/react-*`) + shadcn/ui 组件模式
  - `lucide-react` `^0.462.0`、`zod` `^3.25.76`
  - 动效库并存问题：上游同时安装了 `framer-motion` (`^12.38.0`) 与 `motion` (`^12.35.1`)，本系统统一收敛为单一 `framer-motion`（不并存两套动效运行时）。
- **构建产物基线（S0）**：
  - `dist/assets/index-CFCN20px.css`：`161.22 kB`（gzip `25.44 kB`）
  - `dist/assets/index-DLjjEJQ9.js`：`3,016.38 kB`（gzip `886.95 kB`）—— 体积偏大主要来自 `mapbox-gl`、`recharts`、`reactflow`、`@supabase/supabase-js`、`react-icons` 及 18 个个人作品集内置 App。
- **冗余/不适用依赖（S1 剔除）**：`@supabase/supabase-js`、`@vercel/analytics`、`mapbox-gl`、`reactflow`、`recharts`、`react-icons`、`react-markdown`、`rehype-raw`、`remark-gfm`、`vaul`、`embla-carousel-react`、`input-otp`、`react-day-picker`、`motion`（重复动效库）。

## 3. 源码与静态资产授权审计（重点）

ThanasOS 的 MIT 许可证仅明确覆盖其原创 TypeScript/CSS 代码，**不自动覆盖第三方品牌资产、照片或未标明来源的图标/光标**。审计结果如下：

| 资产类别 | 上游路径示例 | 核查结论 | 处置策略 |
|---|---|---|---|
| Apple / 第三方品牌 App 图标 | `src/assets/finder-icon.png`、`safari-icon.png`、`apple-music-icon.png`、`appstore-icon.png`、`settings-icon.png`、`launchpad-icon.png`、`airdrop-icon-new.png`、`vscode-icon.png`、`google-icon-new.png`、`github-icon.png`、`linkedin-icon.png`、`maps-icon.png`、`trash-icon.png` | 涉及 Apple / Google / Microsoft / GitHub 等商标与视觉版权，无独立商业授权 | **全部放弃**；使用 Lucide + 自研原创 SVG 图标体系 |
| 壁纸图片（含 macOS 官方命名） | `src/assets/wallpaper-bigsur.jpg`、`wallpaper-catalina.jpg`、`wallpaper-tahoe.jpg` 及其他 15 张 JPG（单张 1–3 MB，合计 >30 MB） | 来源与商用许可未在仓库内证明，且包含 macOS 专属壁纸命名 | **全部放弃**；使用自研原创高精度 SVG/渐变/程序化艺术壁纸（自托管、零外链、体积小、清晰授权） |
| 个人照片 / 作品集媒体 / 专辑封面 | `profile-photo-new.jpg`、`linkedin-banner.png`、`album-*.png`、`turtle-logo.png`、`prank-pichu.png` | 作者个人肖像、第三方音乐封面与个人徽标 | **全部放弃**；使用 SWHI System 自有品牌标识 |
| 光标 SVG | `public/cursors/*.svg`（注释称受 `ful1e5/apple_cursor` 启发） | 仓库未包含 `apple_cursor` 的 GPL/MIT 许可文本与归属说明 | **放弃复制**；使用标准浏览器 CSS 光标，避免潜在 GPL 传染与无障碍风险 |
| 外链字体 | `src/index.css` 第 1 行 `@import url('https://fonts.googleapis.com/css2?family=Inter...')` | 违反企业内网自托管与严格 CSP 要求 | **移除外链**；使用系统无衬线字体栈（含中文字体回退：`-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`） |
| Control Center SVG | `src/assets/control-centre.svg` | 简单双滑块图标，易用 Lucide `SlidersHorizontal` 或原创 16×16 SVG 替代 | **使用 Lucide / 原创 SVG** |

## 4. 关键交互缺陷与企业化改造点（S0 实证发现）

1. **坐标缩放失真**：ThanasOS `Desktop.tsx` 对桌面容器施加 `transform: scale(0.9)`，而 `Window.tsx` 混用 `innerWidth / 0.9` 与未缩放的 `innerHeight`，导致拖拽与最大化边界在部分视窗下偏差。本系统采用标准 1:1 CSS 像素坐标，由 `system-core` 统一计算 work area 与窗口边界夹取。
2. **虚假设备仿真与个人链接**：`MenuBar.tsx` 和 `ControlCenter.tsx` 包含假 Wi-Fi 列表（`ThanasOS-Net`、`PESU-Wifi`）、假蓝牙设备（`Thanas' AirPods Pro`）、假电池、假 AirDrop、GitHub Sponsor（使用 Apple Pay 图标）及 Trash 点击跳转 IMDb。企业系统必须彻底删除这些无意义仿真。
3. **无真实认证与锁屏**：`LockScreen.tsx` 仅点击 `Enter` 即可进入桌面并尝试 `requestFullscreen()`，无服务端会话校验与密码验证。本系统替换为基于 Platform API 的真实 Argon2id 认证与服务端锁屏会话语义。
4. **状态耦合**：`MacOSContext.tsx` 混杂应用目录、窗口状态、用户偏好、`localStorage` 读写、DOM class 切换与音频控制。S2 起彻底拆分为无头 `system-core` + `system-runtime` + `apps/system/src/services`。
