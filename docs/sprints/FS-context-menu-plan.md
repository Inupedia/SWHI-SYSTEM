# FS Context Menu Plan — Arke 行为对齐 × SWHI 能力矩阵

> 状态：**V1 + V2 已落地；V3-Prep（能力闸门 + 批量重命名）已落地**；Companion 写删 / 压缩挂 FS-N2。  
> 约束：AGPL 洁净室——只借鉴 **行为清单与信息架构**，禁止移植 Arke 源码/菜单字符串表/Windows Shell 扩展协议。  
> 视觉：`ContextMenu` + `ContextMenuActionRow` + `.macos-popover-glass`（本系统 Token）。  
> 关联：[file-system-architecture §7](../architecture/file-system-architecture.md)、[FS-gap-arke](FS-gap-arke.md)、[ADR-022](../adr/ADR-022-file-system-app-and-independent-vfs.md)、Arke `docs/keyboard.md` + Explorer `build_menu` 行为公开描述。

---

## 1. 问题陈述

当前 `BrowserStage` 右键仅有：

- 顶栏 4 键：剪切 / 复制 / 重命名 / 删除（能力未按上下文裁剪）
- 预览 | 打开 · 加入暂存架 · 移入企业回收站 / 恢复

缺口：

1. **无空白处菜单**（Arke：New / Paste / Undo / View / Refresh / Properties）。
2. **无多选差异**（Arke：单选 vs 多选分组不同）。
3. **未按源裁剪**（企业可写 / NAS 只读 / 本地 FSA 只读 / 回收站）。
4. **缺工程高频项**：新标签打开、复制到另一窗格、属性/简介、下载、复制 ResourceRef、分层删除文案。
5. **未对齐键盘契约**：`Shift+F10` / Menu、ActionRow 方向键贯通（原语已有，接线不全）。

---

## 2. Arke 行为参考（洁净室摘要）

### 2.1 触发与选择

| 行为 | Arke | SWHI 落地 |
|---|---|---|
| 右键未选中项 | 先 **单选该项** 再开菜单 | 同 |
| 右键空白 | **清空选中**，开「目录背景菜单」 | 同 |
| `Shift+F10` / Menu | 键盘开菜单；Access key 一开始就显示 | V1：开菜单；Access key 可后置 |
| Shift+右键 | 「扩展 / More options」（Windows Shell） | **不做** Shell 扩展；扩展项并入诚实降级或隐藏 |

### 2.2 菜单形态

Arke 固定结构（自上而下，方向随弹出翻转）：

1. **主命令区**（Open、新标签、归档、Open with、Shelf、路径…）
2. **「更多选项」**（异步 Shell —— **SWHI 不移植**）
3. **`MenuEntry::Actions` 四键条**：Cut · Copy · Rename · Delete（菜单向下时在底；向上时在顶，`attachBottom`）

本系统已具备 `ContextMenuActionRow`（最多 4 键 + `attachBottom`）。**结构学 Arke，内容按能力矩阵启用/禁用/隐藏。**

**定位（对齐 Arke 实机）**：菜单锚定指针（`sideOffset=0`，`collisionPadding=12`）；向下展开时四键条在顶，向上展开时四键条置底（`useContextMenuFlip` 读 `data-side`）；列表区单独滚动，四键条不进 ScrollArea。

### 2.3 Arke 命令词汇 → SWHI 映射原则

| Arke 概念 | B/S 企业 | B/S 本地 | C/S Companion | 备注 |
|---|---|---|---|---|
| Open / Quick Look | ✅ | ✅（blob / 有限 MIME） | ✅ | 本地原件 **不**进 Office/CAD 转换 |
| Open in new tab | ✅ | ✅ | ✅ | 竖排标签 |
| Open in split / peer copy·move | ✅ | ✅ 只读侧受限 | ✅ | `Alt+C` / `Alt+M` |
| Cut / Copy / Paste / Rename | ✅（ACL） | ❌ 写 → `NOT_SUPPORTED` | ✅ grant 内 | Web 本地只读 |
| Delete → Recycle | ✅ 企业 trash | ❌ | ✅ OS 回收站 | 文案分层 |
| Delete forever | ✅ purge | ❌ | ✅ | 二次确认 |
| Add to shelf | ✅ `ResourceRef` | ✅ fingerprint 书签 | ✅ | 跨应用身份禁止路径 |
| Copy path | ❌ 绝对路径 | ❌ 绝对路径 | ⚠️ 仅 UI 内相对提示 | 跨 App：**复制 ResourceRef** |
| Reveal in Explorer / Terminal / Open with | ❌ | ❌ | ✅ | Web：`shell.*` → `NOT_SUPPORTED`，项隐藏不灰置一堆 |
| Compress / Extract | ⏳ S5+ | ⏳ | ✅ | 对齐 F06 可后置 |
| Properties | ✅ Inspector | ✅ 元数据卡 | ✅ | `Alt+Enter` |
| New folder / file | ✅ | ❌ Web | ✅ | 背景菜单 |
| Undo / Redo op | ⏳ | — | ✅ | 操作队列成熟后 |
| Windows Shell / Pin / Cloud | ❌ | ❌ | 可选 | 永不进 B/S |

---

## 3. SWHI 上下文矩阵（实现真源）

菜单由 **`MenuContext`** 决定，禁止硬编码「永远显示企业回收站」。

```ts
type MenuSurface =
  | 'entry'        // 选中 1..N 个条目
  | 'background'   // 列表空白
  | 'home-tile'    // 首页瓷贴
  | 'sidebar-place'// 侧栏位置（后置）
  | 'path-bar'     // 路径栏
  | 'shelf-item';   // 暂存架项

type MenuSource =
  | 'enterprise'   // personal | project | shared
  | 'trash'
  | 'local'
  | 'nas'
  | 'home';
```

### 3.1 ActionRow（始终最多 4 键）

| 源 | 四键 | 禁用规则 |
|---|---|---|
| enterprise 可写 | 剪切 · 复制 · 重命名 · 删除 | ACL 无 write → 剪切/重命名/删除 disabled |
| enterprise 只读 | （隐藏剪切/重命名/删除）· 复制 · — · — | 不足 4 键时不填假按钮 |
| trash | — · — · 恢复 · 彻底删除 | 彻底删除 `destructive` |
| local（Web 只读） | — · 复制* · — · — | *复制=加入剪贴板元数据/显式上传预备，**非**本机写；删除隐藏 |
| nas | — · 复制 · — · — | 与只读企业类似 |
| background | **不显示 ActionRow** | Arke 背景菜单也无四键条 |

> *本地「复制」语义：会话内 clipboard 引用 + 可粘贴到企业可写目录（触发显式上传确认），禁止暗示已写入本机。*

### 3.2 条目菜单分组（`surface=entry`）

**A. 打开**

| ID | 文案 | Ent | Local | Trash | NAS |
|---|---|---|---|---|---|
| `open` | 打开 / 打开文件夹 | ✅ | ✅ | — | ✅ |
| `preview` | 快速预览 | ✅ file | ✅ 有限 | — | ✅ |
| `open-tab` | 在新标签打开 | ✅ folder | ✅ folder | — | ✅ |
| `open-split` | 在另一窗格打开 | ✅ folder · 已分栏 | 同 | — | 同 |
| `inspect` | 显示简介 | ✅ | ✅ | ✅ | ✅ |

**B. 整理**

| ID | 文案 | Ent | Local | Trash | NAS |
|---|---|---|---|---|---|
| `shelf` | 加入暂存架 | ✅ | ✅ | — | ✅ |
| `favorite` | 加入/取消收藏 | ✅ | ⏳ | — | ⏳ |
| `copy-peer` | 复制到另一窗格 | ✅ 分栏 | ✅→企业需确认上传 | — | ✅→企业 |
| `move-peer` | 移动到另一窗格 | ✅ 可写 | ❌ | — | ❌ |
| `download` | 下载到本地 | ✅ | — | — | ✅ |
| `copy-ref` | 复制资源引用 | ✅ | —（无 ResourceRef） | ✅ 若仍有 ref | ✅ |

**C. 变更（危险区分隔）**

| ID | 文案 | Ent | Local | Trash | NAS |
|---|---|---|---|---|---|
| `rename` | 重命名 | ✅ 可写 | ❌ 隐藏 | — | ❌ |
| `trash` | 移入企业回收站 | ✅ | ❌ | — | ❌ |
| `unbind` | 从暂存架/绑定移除 | Shelf 上下文 | Shelf | — | — |
| `restore` | 恢复 | — | — | ✅ | — |
| `purge` | 彻底删除… | — | — | ✅ | — |
| `local-delete` | 删除本地原件… | — | **仅 FS-N2** | — | — |

**明确不做（B/S）**：Reveal in Explorer、Open Terminal、Open with 系统应用、复制绝对路径、设为壁纸、Windows「更多选项」。

### 3.3 空白处菜单（`surface=background`）

| ID | 文案 | Ent 可写 | Ent 只读 / NAS | Local Web | Trash |
|---|---|---|---|---|---|
| `new-folder` | 新建文件夹 | ✅ | ❌ | ❌ | — |
| `paste` | 粘贴 | ✅ + clipboard | ❌ | ❌ | — |
| `upload` | 上传到此处… | ✅ | ❌ | — | — |
| `refresh` | 刷新 | ✅ | ✅ | ✅ | ✅ |
| `view-*` | 视图 ▸ | ✅ | ✅ | ✅ | ✅ |
| `sort-*` | 排序 ▸ | ✅ | ✅ | ✅ | ✅ |
| `select-all` | 全选 | ✅ | ✅ | ✅ | ✅ |
| `authorize-local` | 授权 / 更换本地目录 | — | — | ✅ | — |
| `props-here` | 当前位置信息 | ✅ | ✅ | ✅ | ✅ |

### 3.4 其他表面（V2）

| 表面 | 最小集 |
|---|---|
| path-bar | 复制当前位置标识（locationKey + 显示路径，非 OS path）· 编辑地址 · 清除历史 |
| home-tile | 打开 · 在新标签打开 · 从主页移除（若可） |
| shelf-item | 打开/定位 · 复制到此处（目标）· 移除书签 |

---

## 4. 与本系统红线对齐

1. **分层删除文案**：菜单项必须写清「企业回收站」vs「本地原件」；企业 trash **不得**调用本地删除。
2. **引用优先**：跨应用只暴露 `ResourceRef`；本地菜单用「加入暂存架 / 显式上传」，禁止「分享本机路径」。
3. **能力诚实**：不支持的项 **隐藏**（优先）或单一「桌面端可用」说明，避免整页灰色噪音（Arke 对 remote 也是 `remote_menu` 过滤，而非堆 disabled）。
4. **纯文本**：菜单标签无 HTML；确认框走既有 `ConfirmDialog`。
5. **iframe Host**：FSA 受限不影响菜单结构；本地写项仍隐藏。

---

## 5. 实现架构（建议）

```
apps/file-system/src/menu/
  types.ts          // MenuSurface, MenuSource, MenuItemSpec
  buildFsMenu.ts    // 纯函数：上下文 → MenuItemSpec[]（可单测）
  FsEntryContextMenu.tsx
  FsBackgroundContextMenu.tsx
```

- `buildFsMenu` **零 React**，Vitest 覆盖各 `MenuSource × 单选/多选/空选`。
- UI 只负责渲染 + 调用 `browser.*` 已有动作。
- 与 `FsSelectionBar` / 快捷键 **共用同一动作 ID**（单一动作表），避免右键与工具条语义漂移。

动作表草案键：`open | preview | openTab | shelf | cut | copy | paste | rename | trash | restore | purge | copyRef | download | copyPeer | movePeer | refresh | newFolder | upload | inspect`。

---

## 6. 分期

### V1（本 sprint 建议立刻做）

- [x] `buildFsMenu` + 单测矩阵（`apps/file-system/src/menu/`）  
- [x] 条目菜单按 `enterprise | trash | local | nas` 裁剪  
- [x] ActionRow 随源变化；本地/NAS 不显示假删除  
- [x] 空白处菜单：刷新 / 视图 / 全选 / 粘贴(企业可写+clipboard) / 授权本地（**新建文件夹**因无 API 隐藏）  
- [x] 右键未选中 → 先选中；空白 → 清选  
- [x] 文案：移入**企业**回收站；本地无删除项  

### V2

- [x] 新标签打开、另一窗格打开；复制/移动到另一窗格（`Alt+C` / `Alt+M`）  
- [x] 显示简介 → 打开 Inspector  
- [x] 复制 ResourceRef、企业文件下载  
- [x] path-bar / shelf-item 菜单  
- [x] `Shift+F10` / ContextMenu 键  

### V3-Prep / FS-N2

- [x] `MenuCapabilities` 闸门：Web 隐藏本地写删 / Open with / Reveal；`localDisks:true` 单测露出  
- [x] 企业多选批量重命名（顺序 prompt）  
- [ ] 本地写：重命名 / 删除本地原件（二次确认）— **需 Companion FS-N2**  
- [ ] Open with / Reveal 实装 — **需 `shell` port / FS-N2**  
- [ ] 压缩解压、Undo 操作名 — **无 API，挂后**  

---

## 7. 验收清单

| # | 标准 |
|---|---|
| 1 | 企业可写目录：四键可用；删除确认文案含「企业回收站」 |
| 2 | 本地未授权：空白/空态仍可「授权」；有挂载后条目菜单无「移入企业回收站」冒充本地删 |
| 3 | 回收站：恢复 + 彻底删除；无剪切重命名 |
| 4 | NAS：无新建/粘贴/删除 |
| 5 | `pnpm test` 覆盖 `buildFsMenu` 各源快照；无 Arke 源码依赖 |
| 6 | 键盘：列表焦点下 Delete / F2 / Ctrl+C/X/V 与菜单项一致 |

---

## 8. 非目标

- Windows/macOS Shell 扩展、「打开方式」系统列表、终端、绝对路径进剪贴板给第三方 App。  
- 复制 Arke i18n key 或菜单自定义 Settings 面板（可后置简化版「隐藏菜单项」）。  
- 用右键菜单承载教学长文案。
