# 平台设计系统收敛验收（UI/UX Refinement Phase 1–4）

2026-12-09 · macOS arm64 · Node.js 22.22.2 · 本机隔离 PostgreSQL 16 · Chromium 与 WebKit
实施范围见 [实施计划](design-refinement-plan.md)。

## 结论

Phase 1（Foundations）、Phase 2（System Shell）、Phase 3（业务 App 一致性）与 Phase 4（质量门禁）均已落地。静态门禁、类型检查、单元/集成测试、构建与新增的两套 E2E 全部通过；既有 `system.e2e.spec.ts` 的 2 项用例失败，与本次改动无关，`main` 上最近 3 次 CI（如 [run 48031323947](https://github.com/Inupedia/SWHI-SYSTEM/actions/runs/48031323947)）在提交 `e258358` 即已失败于同一用例，详见「遗留问题」。

## 验收项

| 领域 | 状态 | 实测 |
|---|---|---|
| 唯一组件入口 | PASS | `@swhi/system-ui` 为唯一 UI 入口；ESLint 禁止第一方应用直接依赖 Radix / Animate UI / Base UI / Lucide / Sonner / Motion 与跨包深路径；`check:boundaries` 覆盖 15 个 workspace 包 |
| 主题与 Token | PASS | Widget 材质改读 `--swhi-shell-widget-*`；`status.*` / `domain.*` 受保护，`check:design` 阻止其别名到强调色；新增 `text-display` / `text-caption` 并写入 `cn()` 与 DESIGN.md |
| 三种材质 | PASS | `liquid-glass` / `frosted` / `solid` 均有独立截图基线，`data-material` 正确落到 `<html>` |
| 外观设置 | PASS | 预设卡片含完整桌面预览、自定义状态徽标与「恢复预设」；三场景实时预览（桌面 / 文件 / 业务）使用真实 system-ui 组件与领域组件 |
| Menubar | PASS | 时钟与通知为独立点击区（E2E 校验几何间距）；AI 入口显示「未开放」；Popover 统一 |
| Dock | PASS | 共享 ContextMenu、危险操作提示、Tooltip 对比度、`aria-controls`/`aria-expanded` 完整；多媒体窗口稳定性由质量门禁覆盖 |
| Launchpad | PASS | 固定 / 常用 / 最近使用 / 分类分区、搜索、空状态、分页 |
| Window | PASS | `WindowTitlebar`/`WindowControls`/`WindowResizeHandles` 收敛到 system-ui；Z 序 Token 化；焦点恢复修复 |
| Spotlight | PASS | Provider 注册协议 `registerSpotlightProvider`，插件式聚合，不读 App 内部 Store |
| Files | PASS | 页面操作 / 浏览工具 / 选中项操作三层分离；Inspector 显示访问权限；控件统一为 SelectControl / DatePicker / RadioGroup / Checkbox |
| Production | PASS | 12 个页面与树/看板列表统一键盘滚动；`ProjectStatus` / `TaskProgress` 等域组件接入 Projects、ProjectSpace、CommercialOutsourcing、Planning |
| 组件文档 | PASS | `docs/design/component-api.md` 覆盖页面骨架、领域组件与 Spotlight Provider；DESIGN.md v2.3 增加验证基线章节 |
| 视觉回归 | PASS | 14 项矩阵用例（Chrome + WebKit 各 7）连续两次比对通过 |
| 无障碍 / 键盘 | PASS | 可访问名称、18px 点击区、dialog 语义、Tab 焦点陷阱、关闭后焦点回 opener、键盘切换主题 |
| 响应式 | PASS | 1024 / 1280 / 1440 / 1920 无横向溢出；紧凑视口下设置窗口贴合工作区 |
| 多窗口性能 | PASS | 两业务窗口 + 设置 + 控制中心：开启时延 < 5s，长任务 ≤ 40 且阻塞 < 2.5s，大尺寸毛玻璃层 ≤ 12 |

## 命令结果

| 检查 | 状态 | 实测结果 |
|---|---|---|
| `pnpm check:boundaries` | PASS | 15 个包 |
| `pnpm check:design` | PASS | Token、领域组件、外壳契约、Files 工具栏、纯文本渲染 |
| `pnpm lint` | PASS | 0 错误；保留既有 `gantt-view.tsx` Hook 依赖警告 1 项 |
| `pnpm typecheck` | PASS | 23/23 |
| `pnpm test` | PASS | 23/23；platform-api 8 项（含真实 PostgreSQL）、file-api 8 项、production-management 74 项、system-ui 新增 domain / radio-group / status-tone / table-keyboard 测试 |
| `pnpm build` | PASS | 15/15 |
| `pnpm test:quality`（design-system.e2e） | PASS | Chromium 9/9；WebKit 8/9，1 项因 Safari 默认只 Tab 表单控件而跳过 |
| `pnpm test:visual` | PASS | Chromium 7/7；WebKit 7/7，连续两轮比对无差异 |
| `pnpm test:e2e`（既有 system 用例） | FAIL（既有） | 2 项失败，见下 |

## 验证中发现并修复的真实缺陷

1. **Spotlight 延迟聚焦竞态**：打开时的 `setTimeout(..., 30)` 未在关闭时取消，焦点恢复后仍会把焦点抢回输入框，导致关闭后焦点落到 `body`。现返回清理函数取消定时器。
2. **关闭后焦点恢复不可靠**：改为 `resolveSurfaceOpener()`：优先使用 surface 之外的真实焦点，否则回退到声明 `aria-controls` 的入口按钮（避免“焦点已被 surface 抢走”时捕获到内部元素）。
3. **Settings 关闭后焦点丢失**：新增 opener 捕获与恢复，并给 Dock 设置图标补 `aria-controls="settings-window"` / `aria-expanded`。
4. **视觉用例跨测试串窗**：外壳会从服务端偏好恢复上次打开的窗口，导致后续用例截图出现上一用例的窗口。新增 `closeRestoredWindows()`，在用例开始时清除。
5. **截图不确定性**：固定系统时钟、关闭动效、移开指针并释放焦点，避免 Tooltip / 焦点环进入基线。

## 遗留问题（既有，非本次引入）

- `system.e2e.spec.ts` 的「retains timestamped widget data…」与「full desktop lifecycle…」在 Chromium/WebKit 均失败：
  - 结论：widget 卡片在偏好同步后重挂载，旧实例的刷新定时器不会随卸载取消，`fastForward` 后出现 2 次请求，与用例「刷新不重叠」的断言冲突；
  - 证据：`main` 提交 `e258358` 的 CI（run 48031323947）已以完全相同的用例与错误失败，本次改动未触及 widget 刷新逻辑；
  - 状态：**FAIL（既有）**，建议单独立项修复（刷新定时器与 `id` 生命周期绑定，或在重挂载时共享单例调度）。
- 本机 `swhi_system_test` 测试库因历史迁移文件名变更（`0003_session_family.sql` → `0003_session_families.sql`）导致 checksum 冲突；已重建该隔离测试库后全部通过。CI 每次新建数据库，不受影响。
- 视觉基线按平台存放于 `tests/e2e/__screenshots__/<platform>/`；Linux CI 目前没有基线，会**跳过**视觉矩阵而不是失败。首次在 CI 生成并提交 Linux 基线后即可启用比对。

## Local Server 发布记录

- 执行 `pnpm deploy:local`（全量）：同步源码 → 重建镜像 → 执行 platform / production / files 三套迁移 → 滚动更新容器。脚本内已排除 `tests/e2e/__screenshots__`，避免把视觉基线同步到服务器。
- 迁移与更新后 9 个容器全部 `Up` 且健康：`system-web`、`platform-api`、`production-api`、`production-management`、`file-api`、`files-web`、`files-preview`、`postgres`、`sdk-test-app`。
- 健康检查：`http://<local-server-ip>:3080/health/ready` → `{"status":"ok"}`；Files → `{"status":"ok","service":"@swhi/file-api"}`。
- 产物核验：System 入口引用的 `assets/index-DXgRDNeM.js` 包含 `恢复预设`、`appearance-live-preview`、`window-titlebar`，确认本次外观设置与窗口组件已上线。
- 访问地址：System `http://<local-server-ip>:3080`、Production Management `http://<local-server-ip>:3082`、Files `http://<local-server-ip>:3083`。
