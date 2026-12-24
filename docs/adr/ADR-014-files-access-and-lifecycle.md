# ADR-014 · Files 访问权限与生命周期

- **状态**：部分被 [ADR-032](ADR-032-files-rebac-and-unified-grants.md)、[ADR-034](ADR-034-files-blob-layer-and-gc.md) 取代
- **日期**：2026-12-08
- **关联**：[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-013](ADR-013-resource-and-vfs-architecture.md)、[ADR-032](ADR-032-files-rebac-and-unified-grants.md)、[ADR-034](ADR-034-files-blob-layer-and-gc.md)

## 访问权限

> **现役权威说明**：ReBAC 组织/项目专业/会话主体、统一授权表 `fs_grants`、强制访问约束（MAC）、四档访问权限与服务端水印规范见 [ADR-032](ADR-032-files-rebac-and-unified-grants.md)（旧 `fs_shares` 表已迁移并移除）。以下保留会话核验与响应头基线：

- 每个受保护请求在 Platform API 核验会话。浏览器写接口校验精确 Origin 与 Files 会话绑定的 CSRF 值。开始后持续的流每隔约 5 秒复核 Files 会话、平台会话与节点访问权限。已送达客户端的字节不受后续撤销影响。
- 文件内容带 `nosniff`、Sandbox CSP 和 `private, no-store`。直接打开只允许已知被动格式 inline。其他类型作为二进制附件，Quick Look 中的文本使用纯文本渲染。

## 元数据与存储

- 目录结构由 `parent_id` 决定。元数据变更持有所属空间的数据库行锁，移动在同一事务更新目录和后代展示路径。新写入校验同级名称、父节点类型、空间、个人所有者和循环关系。
- 回收站保留每个节点原有状态。目录进回收站后，后代从浏览、搜索、共享与内容接口隐藏。恢复该目录重新显示仍处于活跃状态的后代。永久删除与内容寻址物理对象回收现由 [ADR-034](ADR-034-files-blob-layer-and-gc.md) 规范（事务内仅摘除/脱离逻辑指针，事务提交后经宽限期由 `blob-gc` 异步删除物理对象）。
- 上传在写入存储前记录待完成的对象 ID。同一事务登记文件和移除待上传记录。失败时尝试立即清理，超过一小时的孤立记录由服务定期回收。永久删除失败通过回收站重试。
- NAS 索引仅在完整遍历后对未看到的现有条目做缺失判定。明确观察到原路径被替换时，新文件使用新 ID。旧引用保留其缺失状态。当前扫描仍是单请求内的有界遍历，后台扫描、移动识别和实际挂载健康检查留待 H03。
- 最近访问按 Platform 用户 UUID 记录。旧的全局访问历史不回填到单个用户。

## 发布顺序

先备份 Files 数据库及存储，再应用 `0002_file_isolation.sql`，同步切换 File API 与 Files Web。若迁移发现历史父子关系越界，修复元数据后再迁移。为需要企业空间和 NAS 访问的用户配置显式成员关系，核查未生效的旧共享记录。新数据库由迁移初始化空的托管空间；NAS 需要显式登记挂载。发布流程已移除 Files 样本数据初始化。
