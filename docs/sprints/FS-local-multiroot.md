# FS · Web 多根「本地电脑」（非整盘）

> 状态：**PASS（本轮落地）**  
> 关联：[FS-gap-arke.md](FS-gap-arke.md)、[ADR-022](../adr/ADR-022-file-system-app-and-independent-vfs.md)

## 诚实边界

- 浏览器 **无法**一次授权整台电脑；仅有目录级 `showDirectoryPicker` / `webkitdirectory`。
- 本产品将「本地电脑」做成 **虚拟根 + 多个目录 grant 聚合**，观感接近「此电脑」，能力仍是 **scoped 多根**。
- **禁止**默认整盘 / 无沙箱任意路径；C/S 盘符枚举与容量条仍属 **FS-N1/N2**。

## 行为

| 场景 | 行为 |
|---|---|
| 无授权 | Empty CTA：「添加本机文件夹」；可多次添加 |
| 虚拟根 | `pathStack = [本地电脑]` 下列出每个 mount 文件夹（`local:{id}:`） |
| 添加 | 追加 mount；native 写入 IndexedDB `swhi-fs-local`；snapshot 仅会话 |
| 进入根 | 沿用 `listLocalMountEntries` |
| 移除 | 右键 mount 行 / 背景「移除此位置」；删 IDB；栈回退到虚拟根 |
| 丢权 | native 列表 `NotAllowedError` →「需要重新授权此本地目录」 |

## 实现落点

- `apps/file-system/src/lib/local-grants.ts` — IDB + `listVirtualLocalRoots`
- `apps/file-system/src/hooks/useLocalMounts.ts`
- `useFsBrowser` / `FsChrome` / 菜单 / 侧栏 badge count

## 非本轮

Companion `LocalGrantPort`、`localDisks:true`、盘符容量条、与 `apps/files` 共享 IDB。
