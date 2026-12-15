# Phase 3.1 · 文件资源底座加固

2026-12-08 · 基于 [F01–F07](files-plan.md) 与[外部评审](https://chatgpt.com/s/t_6b178d3460a48191820ed92ef998d715)。

| 阶段 | 实施范围 | 验收条件 |
| --- | --- | --- |
| H01 | 共享授权、目录隔离、回收站、上传与永久删除、会话和内容响应 | 真实 PostgreSQL 验证目录操作、共享授权和故障恢复。独立 Origin 浏览器验证真实 Platform API 与 Files 的会话和写请求 |
| H02 | 逻辑空间与物理存储分离，按 Backend 注册适配器，文件不可变版本 | 验证历史引用、旧数据迁移、至少两种后端及引用指定版本 |
| H03 | NAS 索引的分批后台扫描、检查点、挂载状态和故障隔离 | 本轮先修复截断误标和原路径换件后的旧引用问题。完整验收需要真实 NAS、超过单次批量的索引和断线恢复 |
| H04 | 通用 ResourceRef、Resource Provider、Picker 与 Intent Router | 用真实账号从 Production Management 关联 Files 文件，并在 Spotlight 搜索、打开和重新核验权限 |
| H05 | 大文件预览、访问历史和领域拆分 | 本轮落实分段读取、按用户记录最近访问并分离共享、NAS 索引与上传回收。后续测试大文件、独立 Origin 本地目录兼容性和重型查看器 |

Message 等应用接入前，完成其依赖的资源身份、授权和解析验收。企业协作空间继续采用显式成员授权。组织目录、Native Runtime 与 Office/CAD/BIM/GIS 查看器按各自阶段接入。
