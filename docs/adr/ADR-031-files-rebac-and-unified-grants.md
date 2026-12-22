# ADR-031 · 水利水电协同设计文件权限架构（三层解耦、ReBAC 主体、统一授权表与强制约束水印）

- **状态**：已采纳
- **日期**：2026-12-22
- **关联**：[ADR-014](ADR-014-files-access-and-lifecycle.md)、[ADR-025](ADR-025-files-engineering-collaboration-lifecycle.md)、[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)、[ADR-029](ADR-029-message-collaboration-and-external-tools.md)

## 1. 背景与三层解耦原则

面向水利水电多专业（水工、施工、机电、水文、地质、测绘等）协同设计与职能部门跨群发件场景，同一物理文件会在项目空间、部门空间、即时通讯附件、正式提资校审与手动分享中多入口流转，且不能在 MinIO / POSIX 对象层重复拷贝。为此确立**物理对象、逻辑资源、访问授权三层彻底解耦**：

1. **物理对象层（MinIO / POSIX Blob）**：内容寻址只读对象，**零权限语义**。浏览器与各前端永不直连对象存储或签发裸预签名 URL；上传在完整接收流式字节并计算 `sha256` 后，于 `lockStorageReferences` 咨询锁内按 `sha256 + size_bytes` 复用既有物理 `storage_key`（先收完整流再去重，杜绝跨空间哈希探测攻击）。
2. **逻辑资源与版本层（`fs_nodes` + `fs_file_versions`）**：唯一 `resourceId` 与不可变 `versionId`；空间划分为个人空间（`personal`）、受控非浏览聊天附件区（`chat`，按上传者所有者隔离且禁止目录枚举）、部门空间（`department`）、项目空间（`project`）与院级知识库（`knowledge`）。
3. **访问入口与统一授权层（目录树 `fs_node_acls` + 统一授权表 `fs_grants`）**：分享、聊天发件、提资、校审、交付与零拷贝「保存到我的文件」仅增加授权记录或版本引用指针，物理存储零复制。旧 `fs_shares`、`fs_readable_shares` 视图及 `fs_resource_links.authorized_*` 字段在同一迁移（`0017_rebac_grants_and_constraints.sql`）中迁移并彻底移除。

## 2. ReBAC 权限主体与五项核心业务规则

`file-api` 通过 `fs_departments` 与 `fs_principal_members` 维护多维关系主体（`user`、`role`/`org_role`、`dept`、`dept_lead`、`project_role`、`conversation`），由 `platform-api`、`production-api`、`message-api` 经内部桥接同步：

1. **新入群成员历史消息与历史附件双截断**：`msg_conversation_members.visible_from_seq` 与 `fs_principal_members.visible_from_seq` 同步记录入群时刻的 `MAX(seq) + 1`。新成员在 `message-api`（历史拉取、会话摘要、未读数、搜索、表态、引用回复、转任务）与 `file-api`（`conversation` 授权匹配 `g.source_seq >= pm.visible_from_seq`）均无法访问入群前的消息与附件；退群重进将重置为新入群序号。
2. **授权人后续失权不级联击穿既有分享/聊天附件**：已发出的 `share` 与 `message` 授权不因原分享人调岗或移出项目而自动失效，保障收件人协作连续性；同时提供两道安全兜底——资源所有者与空间管理员（`manage` 动作）可在共享面板查看并撤销任意第三方创建的授权，且资源级强制约束（MAC）变更实时覆盖一切历史授权。
3. **项目内跨专业在编可见与本专业写隔离**：项目空间创建时初始化默认 ReBAC 规则——`project_role:<id>#member` 对项目空间享只读可见（`browse/preview/download`），各专业目录（`02-专业设计/<专业>`）仅向对应 `#discipline:<专业>` 与 `#lead` / `#design_chief` 开放写入、删除与编辑锁权限；`01-基础与输入资料`、`03-提资与接口`、`04-校审与批注`、`05-成果与归档` 按校审/设总职责分层控权。
4. **部门负责人向下只读穿透、同级与普通成员隔离**：部门空间根节点默认 `acl_inherit = false` 隔离同级部门；上级部门 `dept_lead` 通过 `fs_departments` 递归子树推导，自动对所有下级部门空间享**只读**穿透可见（`browse/preview/download`，不含默认写权限），上级部门普通成员不向下穿透。
5. **四档访问权限与服务端字节级水印**：支持 `full`（完全访问）、`download_watermarked`（下载带水印）、`preview_only`（仅在线预览·带水印）、`preview_only_timed`（限时仅预览·带水印，必带 `expires_at`）。非管理员最终档位取 `strictest(grant.access_tier, resource.max_access_tier)`：
   - `preview_only*` 剥离 `download` 与 `copy` 能力，阻断 `?download=1`、ZIP 打包（`GET/POST /api/v1/files/archive`）与跨空间复制外带；
   - 带水印响应关闭裸 `206 Partial Content` 字节直出，返回 `Cache-Control: private, no-store`，并在服务端对 PDF（增量矢量斜向水印流）、PNG（像素级光栅水印）、DXF（`SWHI_WATERMARK` 图层实体）、文本/工作表注入包含**访问者姓名、工号/登录名、时间戳与来源渠道**的可溯源水印，不可内联加水印的原格式强制收口至转换预览端点（`/preview/office|drawing|worksheet`）。

## 3. 单一鉴权引擎、强制约束（MAC）与可解释审计

所有读写、预览、下载、引用解析、复制与内部流端点统一收口至 `services/file-api/src/auth/authorize.ts`：

$$\text{EffectiveAccess} = (\text{Ownership} \cup \text{ContainerACL} \cup \text{ActiveGrants}) \cap \text{MandatoryConstraints}$$

- **版本锁定**：聊天附件发件时自动锁定发件当刻 `versionId`（`mode: 'pinned'`）；绑定 `version_id = V3` 的授权仅对 `V3` 生效，后续升版 `V5` 对该被分享人默认不可见。
- **实时强制约束（MAC）**：`sensitivity_level`（`public < internal < controlled`）须不高于访问者 `clearance_level`；`no_external_share = true` 实时阻断面向项目/部门外部主体与外部会话的授权；项目空间 `status = 'archived'` 冻结一切变更类动作。
- **可解释性与审计**：`GET /api/v1/resources/{id}/access-explain` 输出结构化放行路径（`via`: `ownership | container | grant | retention`）或拦截约束（`deniedBy`），每次预览与下载均将生效路径、档位与水印标识写入 `fs_audit_events`。
