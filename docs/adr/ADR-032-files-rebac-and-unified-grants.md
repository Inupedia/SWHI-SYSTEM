# ADR-032 · 水利水电协同设计文件权限架构（三层解耦、ReBAC 主体、统一授权表与强制约束水印）

- **状态**：已采纳
- **日期**：2026-12-30
- **关联**：[ADR-014](ADR-014-files-access-and-lifecycle.md)、[ADR-025](ADR-025-files-engineering-collaboration-lifecycle.md)、[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)、[ADR-029](ADR-029-message-collaboration-and-external-tools.md)

## 1. 背景与三层解耦原则

面向水利水电多专业（水工、施工、机电、水文、地质、测绘等）协同设计与职能部门跨群发件场景，同一物理文件会在项目空间、部门空间、即时通讯附件、正文文件引用、工作流卡片、正式提资校审与手动分享中多入口流转，且不能在 MinIO / POSIX 对象层重复拷贝。为此确立**物理对象、逻辑资源、访问授权三层彻底解耦**：

1. **物理对象层（MinIO / POSIX Blob）**：内容寻址只读对象，**零权限语义**。浏览器与各前端永不直连对象存储或签发裸预签名 URL；上传在完整接收流式字节并计算 `sha256` 后，于 `lockStorageReferences` 咨询锁内按 `sha256 + size_bytes` 复用既有物理 `storage_key`（先收完整流再去重，杜绝跨空间哈希探测攻击）。
2. **逻辑资源与版本层（`fs_nodes` + `fs_file_versions`）**：唯一 `resourceId` 与不可变 `versionId`；空间划分为个人空间（`personal`）、受控非浏览聊天附件区（`chat`，按上传者所有者隔离且禁止目录枚举）、部门空间（`department`）、项目空间（`project`）、与项目空间并列的数据中台空间（`datahub`，`space.datahub`）以及院级知识库（`knowledge`）。
3. **访问入口与统一授权层（目录树 `fs_node_acls` + 统一授权表 `fs_grants`）**：分享、聊天发件（附件、正文文件引用与工作流卡片）、提资、校审、交付与零拷贝「保存到我的文件」（`POST /api/v1/system-files/:id/save-to-personal`）仅增加授权记录或版本引用指针，物理存储零复制。旧 `fs_shares`、`fs_readable_shares` 视图及 `fs_resource_links.authorized_*` 字段已在迁移 `0017_rebac_grants_and_constraints.sql` 中迁移并移除。

## 2. 聊天统一授权闸门与核心业务规则

`file-api` 通过 `fs_departments` 与 `fs_principal_members` 维护多维关系主体（`user`、`role`/`org_role`、`dept`、`dept_lead`、`project_role`、`conversation`），由 `platform-api`、`production-api`、`message-api` 经内部桥接同步；`message-api` 内所有写入 `attachments`、`segments`、`mentions`（含 `file`/`drawing`/`submission` 资源引用）与 `card` 文件引用的入口（发消息、编辑消息、转发、工作流卡片）统一收口至单一闸门 `bindMessageFileRefs()`（由 `scripts/check-boundaries.mjs` 静态拦截绕过，并在缺少 `FILE_API_PROVIDER_TOKEN` 或下游异常时 Fail-Closed 拒发，生产环境启动强校验该令牌）。历史存量未授权消息通过 `pnpm --filter @swhi/message-api grants:backfill -- --apply` 幂等补齐。

1. **新入群历史截断与退群历史文件保留（`0018_conversation_grant_windows.sql`）**：
   - 新入群：`msg_conversation_members.visible_from_seq` 与 `fs_principal_members.visible_from_seq` 记录入群时刻 `MAX(seq) + 1`，新成员无法访问入群前的消息与文件；
   - 退群保留在群期文件：退群时同步记录 `fs_principal_members.visible_until_seq = MAX(seq)` 与 `valid_to = now()`，离群成员对**在群期间**已共享的文件（`visible_from_seq <= source_seq <= visible_until_seq`）仍保留查看权（并在「文件 → 与我共享」可见），对退群后群内新发文件无权访问；
   - 退群重进：将前一次已完成窗口 `[visible_from_seq, visible_until_seq]` 归档至 `metadata.retainedWindows` 后重置新入群序号，既保留曾获授权的历史文件，也阻断离群空档期的新文件。
2. **发件可选权限档位、只读默认水印与完全访问可再转发**：
   - 发件/转发/共享时发送人可配置访问档位：默认 `download_watermarked`（只读可下载·带水印，不可再转发），另支持 `preview_only`（仅在线预览·带水印）、`preview_only_timed`（限时仅预览·带水印，必带 `expires_at`）与 `full`（完全访问·可下载与再转发）；
   - **再转发规则**：仅 `full` 档位授予 `share` 动作允许收件人继续转发（且严格受非提权与资源 `max_access_tier` 收紧约束）；`download_watermarked` 与 `preview_only*` 不授予 `share`，阻断二次转发；
   - **只读水印约束**：非 `full` 档位以及 `sensitivity_level = 'controlled'` 且访问者无 `edit` 修改权的只读场景自动强制注入服务端水印；
   - **授权人失权兜底**：已发出的 `share`/`message` 授权不因原分享人调岗失效；资源所有者与空间管理员（`manage`）可随时撤销任意第三方授权，消息撤回同步撤销对应 `source_type = 'message'` 授权，MAC 变更实时覆盖一切历史授权。
3. **项目内跨专业在编可见、本专业写隔离、数据中台并列菜单空间（`space.datahub`）与任意层级子目录独立授权**：项目空间创建时初始化默认 ReBAC 规则——`project_role:<id>#member` 对项目空间享只读可见（`browse/preview/download`），各专业目录（`02-专业设计/<专业>`）仅向对应 `#discipline:<专业>` 与 `#lead` / `#design_chief` 开放写入、删除与编辑锁权限；同时在左侧「企业空间」导航中提供与「项目空间」（`space.project`，受上游菜单 `files:project:view` 控制）并列的一级「数据中台」空间（`space.datahub`，`0024_datahub_peer_space.sql`，由上游菜单 `files:datahub:view` 控制可见与只读基线、`files:datahub:write` 授予空间写入、`files:datahub:manage` 授予空间管理与子目录 ACL 委派，默认直绑 `swhi-datahub` 专属存储桶与 `500 GiB` 配额）。`platform-api` 在票据核销时向 `file-api` 权威同步上游企业可读账号 `enterpriseLogin`、部门 `dept`、企业角色 `org_role`（含撤权失活对账）及菜单细粒度权限 `grantedPermissions`（在 HTTP 会话、溯源、快捷方式、桌面小组件与 AI 工具全链路统一强制执行）。此外，`space.project`、`space.datahub` 等任意托管空间内的任一层级文件夹均支持开启 `acl_inherit = false` 建立独立权限隔离子树：对仅获授深层或顶层子目录 `allow` ACL 的账号，`resolveLocationPermission` 与目录浏览自动推导 `traverse` 路径穿越权限，空间根与中间祖先目录仅裁剪展示通往受权子树的最小祖先路径（同级目录与无关文件零可见，且严格受祖先/节点 `deny` 与 MAC `clearance_level` 约束，禁止向无写权父目录或空间根逃逸移动），进入受权子目录后即可按所授动作自主新建多层子文件夹、读写及向下委派子目录 ACL（`GET /api/v1/acl/principals` 仅对持 `manage` 或空间管理权者开放并按项目角色过滤候选范围）。
4. **部门负责人向下只读穿透、同级与普通成员隔离**：部门空间根节点默认 `acl_inherit = false` 隔离同级部门；上级部门 `dept_lead` 通过 `fs_departments` 递归子树推导，自动对所有下级部门空间享**只读**穿透可见（`browse/preview/download`，不含默认写权限），上级部门普通成员不向下穿透。
5. **四档防外带与服务端字节级水印**：非管理员最终档位取 `strictest(grant.access_tier, resource.max_access_tier)`：
   - `preview_only*` 剥离 `download`、`copy` 与 `share` 能力，阻断 `?download=1`、ZIP 打包（`GET/POST /api/v1/files/archive`）与跨空间零拷贝转存；
   - 带水印响应关闭裸 `206 Partial Content` 字节直出，返回 `Cache-Control: private, no-store`，并在服务端对 PDF（增量矢量斜向水印流）、PNG（像素级光栅水印）、DXF（`SWHI_WATERMARK` 图层实体）、文本/工作表注入包含**访问者姓名、工号/登录名、时间戳与来源渠道**的可溯源水印，不可内联加水印的原格式强制收口至转换预览端点（`/preview/office|drawing|worksheet`）。

## 3. 单一鉴权引擎、强制约束（MAC）、可解释审计与权限申请闭环

所有读写、预览、下载、引用解析、复制与内部流端点统一收口至 `services/file-api/src/auth/authorize.ts`：

$$\text{EffectiveAccess} = (\text{Ownership} \cup \text{ContainerACL} \cup \text{ActiveGrants}) \cap \text{MandatoryConstraints}$$

- **版本锁定**：聊天附件、正文文件引用与工作流卡片在入库前自动锁定发件当刻 `versionId`（`mode: 'pinned'`）；绑定 `version_id = V3` 的授权仅对 `V3` 生效，后续升版 `V5` 对该被分享人默认不可见。
- **实时强制约束（MAC）**：`sensitivity_level`（`public < internal < controlled`）须不高于访问者 `clearance_level`；`no_external_share = true` 实时阻断面向项目/部门外部主体与外部会话的授权；项目空间 `status = 'archived'` 冻结一切变更类动作。
- **界面按能力显隐与申请访问闭环**：解析接口返回收件人真实有效能力（`canReveal`、`canDownload`、`accessTier`、`watermark`、`deniedReason`），无浏览权不展示「在文件中心定位」，可下载但不可浏览时提供零拷贝「保存到我的文件」；被拒时通过 `/api/v1/system-files/:id/access-explain` 展示结构化拦截原因，并支持一键经 `/api/v1/system-files/:id/request-access` 向所有者/空间管理员发送平台通知申请授权。每次预览、下载与申请事件均写入 `fs_audit_events`。
