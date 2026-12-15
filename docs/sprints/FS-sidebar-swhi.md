# FS Sidebar — SWHI-native IA

> Structure may take inspiration from explorer patterns; IA and chrome follow InupediaOS / `file-system-architecture.md` §7 — not an Arke five-segment clone.

## IA

| Block | Content |
|---|---|
| 首页 | Always present |
| **快捷入口** (`quick`) | Up to 3 tiles: 我的文件、现场影像、本地电脑（only if mounts exist） |
| **位置** (`places`) | 我的文件 / 项目 / 与我共享 → 本机 authorized roots (+ add) → 企业 NAS / 回收站 |
| **暂存架** (`shelf`) | Independent; Lucide `Layers`; ResourceRef / fingerprint only |
| **标签页** (`tabs`) | Bottom; empty state =「新建标签」+ split toggle |

Width: `w-60` default, `w-56` when split. Icons: Lucide + `bg-secondary` wells.

## Layout prefs

- Key: `swhi-fs-layout-prefs-v3`
- Migration: `favorites→quick`, `thisPc|enterprise|network→places`, `shelf` stays

## Validation

| Check | Result |
|---|---|
| `@swhi/file-system` typecheck | **PASS** |
| `@swhi/system-ui` typecheck | **PASS** |
| `@swhi/file-system` test | **PASS** (30) |
| `@swhi/system-ui` test | **PASS** (46) |

## Out of scope

Favorite DnD, real volume bars, network tree, Saved Workspaces dropdown.
