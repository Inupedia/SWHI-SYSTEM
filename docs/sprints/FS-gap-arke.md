# Arke ↔ SWHI File System Gap Matrix (clean-room)

> Reference only: `filessysdemo/Arke` (AGPL). Do **not** copy source, SVG, WebP, or orange brand paint.  
> Visual/system rules: [DESIGN.md](../../DESIGN.md), [file-system-architecture.md §7](../architecture/file-system-architecture.md).  
> Baseline: FS-S4.5 browse jump. Function close: **FS-S4.6**. Visual density: **FS-S4.7**. Modular + live contrast: **FS-S4.8**. **FS-S5** 去 files 感 + Tabs/双窗格/rename·clipboard + Miller + LayoutEditor V1. **结构高保真 A**（密度/比例，无像素抄袭）.

## Skills boundaries

| Skill | Use |
|---|---|
| web-clone | **Not** for Arke (native GPUI). Behavior from docs + marketing screenshots only. |
| ui-styling / design-system / ui-ux-pro-max | Assembly via `@swhi/system-ui` tokens. |
| uiinspect / computer-use | Live Arke window + `:5177` structure QA — no pixel copy / no Arke assets. |

## FS-S4.8 实机对照（结构，非像素）

本机已运行 Arke 窗口（computer-use 截屏，2026-12-14）。对照笔记：

| 区域 | Arke 实机观感 | SWHI 落地（S4.8） | 状态 |
|---|---|---|---|
| 顶栏 / 窗格工具 | 极矮；路径字段化；次要进 Actions | `FsAppHeader` **h-11**；`EditablePathBar` 字段感加强；pane toolbar 更紧 | **PASS** |
| 纸面列表 | 白纸岛、淡表头、密行、整行淡 wash | stage `gap-1 p-1`；`FsEntryTable` 更密行 + inset wash | **PASS** |
| 侧栏瓷贴 / Tabs | 收藏瓷贴 + 竖 Tabs（双窗格时侧栏收窄） | 瓷贴 `size-8`；Tabs `flex-1`；split 时 `w-52` | **PASS** |
| 选中 / 右键 | 窗格 **常驻** context bar + 菜单顶 4 键 | `FsSelectionBar` 常驻（空选显示路径/项数）；`ContextMenuActionRow` | **PASS** |
| 双窗格 sync/compare | 实机强项；对称双纸面 | `SplitPane` `defaultRatio={0.5}` + 右窗格同构 context strip | **PASS**（功能已 S5） |
| SWHI 同场景复拍 | — | 结构高保真 A 已改密度；像素对照可选 | **PARTIAL** |

## FS-S4.8 模块化

`FsChrome` 降为编排器。抽出：`config/fsNav`、`useMediaQuery`、`useFsConfirms`、`FsAppHeader`、`FsOpsQueuePopover`、`FsMainPane`、`FsSelectionBar`、`FsInspectorPanel`、`FsSidebarHost`、`HomeDashboard`。

## Visual / style

| Gap | Severity | Clean-room landing |
|---|---|---|
| Incomplete AppShell / theme bind | P1 | `bindStandaloneTheme` / `bindWorkspaceTheme` + identity honesty |
| FileGlyph coverage &lt; Arke ~40 types | P1 | **FS-UI-align**：V2 色井 ≥28 variant + 宽 MIME/ext；无 Arke SVG |
| Favorites list toggle / real quota bars | P1 | List mode + Progress only with API |
| Photos year scrubber / true aspect | P1–P2 | Enhance `MasonryPhotoWall` later |
| Glass vs solid split | — | Keep; no Mica / orange |
| Panel-stack density vs explorer | **P1** | **FS-S4.7**：安静顶栏、侧栏瓷贴+ProgressiveBlur、纸面列表岛、短首页/选中条 |

## FS-S4.7 visual density

In: quiet `FsChrome` header (ghost nav + search; secondary →「更多」), denser `FavoriteTileGrid` / `FsSidebarNav` + ProgressiveBlur, paper island (`surface-frame` on transparent stage), full-row inset wash, quieter pane toolbar / inspector, shorter home & selection strip.  
Out: Miller, LayoutEditor, favorite dnd, Photos scrubber, Arke assets/orange, new backend APIs.

## Interaction / chrome

| Gap | Severity | Clean-room landing |
|---|---|---|
| Path edit + history menu | P1 | Full `EditablePathBar` |
| Context menu row | P1 | **V2 PASS / V3-Prep**：新标签·对窗·引用·下载·路径/暂存架菜单·Shift+F10；能力闸门+批量重命名；Companion 写删挂 FS-N2。见 [FS-context-menu-plan.md](FS-context-menu-plan.md) |
| §7.4 keyboard floor | P1 | Shortcuts (avoid Ctrl+K) |
| Server search unused | P1 | `ports.search` |
| Narrow sidebar Sheet | P1 | `&lt;1024` Sheet |
| Tabs unbound; Miller / LayoutEditor | P1–P2 | **S5**：`TabWorkspaceStore` 绑定；`ColumnMillerView`；`LayoutEditor` V1 |

## FS-S5（去 files 感 · 功能补齐）

| 项 | 状态 |
|---|---|
| Places 单列侧栏（非 files 三区克隆）+ Tabs 升权 | **PASS** |
| `TabWorkspaceStore` 新建/关闭/固定/恢复 | **PASS** |
| 真双窗格 + 同步浏览 + `compareFolders` 徽标 | **PASS** |
| Rename / Cut-Copy-Paste（demo API）+ ContextMenuActionRow | **PASS** |
| §7.4 快捷键加厚 + FileGlyph 扩展 | **PASS** |
| `ColumnMillerView` + `columns` 视图 | **PASS** |
| `LayoutEditor` V1（侧栏/工具条排序显隐，localStorage） | **PASS** |
| 完整 Ops / Photos scrubber / FSA 写删 / favorite dnd | **DEFER** |

## 结构高保真 A（密度 / 比例 · 2026-12-15）

Clean-room only：tokens + Lucide；无 Arke SVG/橙色；无 web-clone。

| 项 | 落地 |
|---|---|
| 顶栏更矮 | `FsAppHeader` `h-11`；gap/padding 收紧 |
| 纸面更紧 | `FsChrome` stage `gap-1 p-1` |
| 瓷贴更密 | `FavoriteTileGrid` 图标 `size-8` / gap-1 |
| Tabs 升权 | `FsSidebarNav` tabs `flex-1 min-h-[10rem]`；行高 `min-h-8` |
| Split 侧栏收窄 | `FsSidebarHost compact` → `w-52` |
| 路径字段 | `EditablePathBar` 更强边框/阴影；breadcrumb-first |
| 常驻 context | `FsSelectionBar` 空选亦显示路径 + 项数；右窗格同构 |
| 对称双窗格 | `SplitPane defaultRatio={0.5}` |
| 密行表 | `FsEntryTable` 更小 padding / caption 次列 |

## FS-UI-align（图标/样式 · 2026-12-15）

结构学 Arke、配色与宿主 WindowFrame 守本系统。Clean-room：无 Arke SVG/橙。

| 项 | 状态 | 落地 |
|---|---|---|
| FileGlyph V2 色井 + ≥28 variant | **PASS** | `file-glyph.tsx`：well + Lucide；raw/mesh/mail/font/markdown/json/text/installer 等 |
| Chrome Lucide 角色 | **PASS** | Home 图标；Places/工具栏既有 §7.1.1 映射；瓷贴井 `bg-primary/10` |
| Grid/List 去卡片 | **PASS** | `BrowserStage`：图标井网格 + inset wash；list 密行 |
| StatusStrip 克制文案 | **PASS** | 项数/选中/模式；无宣传长句 |
| 实机对照 Arke + `:5177` | **PARTIAL** | `:5177` DevTools：首页快捷入口 +「我的文件」详情表（PDF/DWG 行）正常；Arke 并排截屏未强制本轮 |

## FS-geom-lookalike（几何高保真 + 观感 · 2026-12-15）

合规：Token + Lucide；无 Arke SVG/橙；WindowFrame 不动。

### 量测（结构 bbox）

| 区 | 改前 | 改后 `:5177` | 备注 |
|---|---|---|---|
| App header | 44 | **40** (`h-10`) | Arke 主屏未开 → 并排 **PARTIAL** |
| Pane toolbar | 51 | **32** (`h-8`) | |
| Path 字段 | 42 | **28** (`h-7`) | |
| Status | 36 | **28** (`h-7`) | 项数改由 context strip |
| Pane 圆角 | 20 | **12** (`fs-pane-surface`) | |

| 项 | 状态 |
|---|---|
| `fs-pane-surface` + 去 ring/shadow 选中 | **PASS** |
| FileGlyph V3 硬井 + ext 胶囊 | **PASS** |
| Chrome 高度预算 / Status 去重 | **PASS** |
| `FsRightPane` 同构 + 右选中 | **PASS** |
| Arke 主屏并排量测 | **PARTIAL**（本轮仅 `:5177`） |

## FS-arke-assets（收圆角 + 素材顶栏 · 2026-12-15）

产品授权例外：vendored Arke `files/` + chrome `icons/` → `packages/system-ui/src/assets/arke-fs/`（AGPL NOTICE）；无品牌/源码；无底 StatusStrip。

| 项 | 状态 |
|---|---|
| 素材进仓 + NOTICE | **PASS** |
| 近直角 `rounded-[4px]`/`[2px]` | **PASS** |
| 去掉底边 StatusStrip | **PASS**（能力进顶栏「更多」） |
| 顶栏 ArkeIcon + 上级 + inset hairline | **PASS** |
| FileGlyph → Arke files SVG | **PASS** |

## Data / ops

| Gap | Severity | Clean-room landing |
|---|---|---|
| Enterprise trash / delete intents | **P0** | Demo `filesystem-api` trash + ConfirmDialog |
| Explicit upload disabled | **P0** | Confirm → enqueue + mini progress |
| Rename / clipboard | P1 | Later |
| FSA local authorize + read browse | **P0** | **PASS（MVP）**：Empty CTA → Chromium `showDirectoryPicker` / iframe·Safari `webkitdirectory`；只读列表进 `BrowserStage`；写删仍 `NOT_SUPPORTED` |
| FSA local write/delete | P1/P2 | Honest Empty; FS-N2 Companion |
| Journal SSE / NAS / full Ops center | P1–P2 | Defer |

## Local authorize — B/S · C/S · Arke research

| Mode | Reality | SWHI landing |
|---|---|---|
| **Arke (native GPUI / C/S)** | OS 级浏览本机盘符与收藏夹，无浏览器「授权目录」弹层；`add_location` 类目录根由桌面权限模型约束 | 结构上侧栏「本地电脑」对齐 Arke Places；**能力**走 FS-N1/N2 Companion grant，非整盘裸露 |
| **B/S Chromium（独立顶层 + HTTPS）** | [File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)：`showDirectoryPicker({ mode:'read' })`；需用户手势；可 IDB 持久化 handle（后续） | Empty「授权本地目录」→ native pick → 只读枚举 |
| **B/S iframe / Safari / 非安全上下文** | FSA 不可用或不可持久；[web.dev open-a-directory](https://web.dev/articles/files/open-a-directory) 要求 `self===top`；回退 `<input webkitdirectory>` 会话快照 | Empty 文案改「兼容模式」；刷新后需重选；不自动上传 |
| **C/S Companion（计划）** | 目录级 grant（list/read/write/trash），拒重叠/嵌套根 | `LocalGrantPort` + FS-N2；Web 能力位 `localDisks:false` 诚实 |

红线：本地原件默认不上传；企业 trash 不删本机；Web 本地写/删诚实降级。

## FS-S4.6 scope

In: trash list/restore/purge, confirm upload + mini ops UI, theme bind, path history/edit, Sheet sidebar, context menu, shortcuts, server search.  
Out: web-clone Arke, Miller, LayoutEditor, favorite dnd, FSA write, fake quotas.

## 侧栏差距 + 暂存架拖放 + 顶栏去搜索（2026-12-15）

| 项 | 状态 | 说明 |
|---|---|---|
| 顶栏/窗格内嵌搜索 | **PASS（移除）** | 窗格 `TokenSearch` 与「全库搜索」已去掉；路径栏扩宽；`Ctrl+F` → 命令面板（过渡）；系统 Spotlight（`Ctrl/⌘+K`）**DEFER** |
| 传输队列 | **PASS** | 顶栏右侧仅图标 `FsOpsQueuePopover` |
| 编辑布局 | **PASS** | 仅「⋯ 更多」；顶栏无「编辑」文案位 |
| Home / 瓷贴图标 | **PASS** | `kf-home`；瓷贴 `kf-documents` / `kf-pictures` / `kf-desktop` |
| 暂存架拖放 | **PASS** | `BrowserStage` → MIME `application/x-swhi-fs-entries` → `StagingShelf` → `ShelfStore.add`；回收站拒绝；本地 `local_browser` |
| **此电脑 / 盘符容量条** | **C/S（FS-N2）** | Web B/S 无卷 API；不做 Arke「此电脑」容量条 |
| **Web 多根「本地电脑」** | **PASS** | 虚拟根 + 多目录 grant（`swhi-fs-local`）；非整盘；见 [FS-local-multiroot.md](FS-local-multiroot.md) |
| 网络树 / OS 真路径 / 收藏拖排序 / 独立浮动搜索面板 | **DEFER** | 非本轮 |

## Preview / latency（2026-12-15）

见 [FS-preview-latency.md](FS-preview-latency.md)。

| 项 | 状态 | 说明 |
|---|---|---|
| Content URL + Range（demo） | **PASS** | `filesystem-api` `GET /nodes/:id/content` |
| 本地 blob 预览（不进转换） | **PASS** | `useFsPreview` + FSA/`webkitdirectory` |
| DirListCache SWR + 轻量 FSA | **PASS** | LRU~40；list 不强制 `getFile`；150ms 延迟骨架 |
| Inspector 双区富预览 | **PASS** | image / MD / text / AV / pdf.js |
| Space QuickLook 相邻 + 缩放 | **PASS** | N/M、←/→；图/PDF zoom |
| 列表虚拟化 | **PASS** | `FsEntryTable` + list/grid `useVirtualizer` |
| 真盘符容量 GB / Office·CAD 转换预览 | **DEFER** | FS-N2 / preview-service |

## 侧栏 SWHI 原生 IA（去五段照搬 · 2026-12-15）

见 [FS-sidebar-swhi.md](FS-sidebar-swhi.md)。结构灵感 ≠ IA 照搬。

| 项 | 状态 | 说明 |
|---|---|---|
| 快捷入口（≤3 瓷贴） | **PASS** | 我的文件 / 现场影像 / 有 mount 时本地；无 OS 六格仿造 |
| 统一「位置」 | **PASS** | 企业 + 本机授权根 + NAS + 回收站；无「此电脑/网络」空壳 |
| 独立暂存架 | **PASS** | Lucide Layers；ResourceRef 语义 |
| 底栏标签精简空态 | **PASS** | 无标签时「新建标签」+ 分栏 |
| `w-60` / Lucide chrome | **PASS** | DESIGN.md；split 时 `w-56` |
