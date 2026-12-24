# SWHI Files 备份、隔离恢复与发布回退手册（FS-33 / FS-34）

本手册规范 SWHI Files（`@swhi/file-api`、`swhi_files` 数据库及托管对象存储 `SWHI-Managed` / 可选内网 S3/MinIO）的一致性备份、空白隔离实例恢复核验与版本发布回退流程。

---

## 1. 备份范围与一致性原则

SWHI Files 的持久化状态由两部分组成：
1. **元数据与版本/提资/Blob 引用库**：PostgreSQL 16 独立数据库 `swhi_files`（含 `fs_nodes`、`fs_file_versions`、`fs_storage_backends`、`fs_blobs`、`fs_blob_external_refs`、`fs_grants`、`fs_resource_links`、`fs_resumable_uploads`、`fs_upload_parts`、`fs_audit_events` 等全部业务表与 `schema_migrations`）。
2. **不可变托管物理对象**：
   - 默认 `FILE_MANAGED_BACKEND=posix`：本机持久化目录 `SWHI-Managed/objects/<aa>/<uuid>`（对象写入后不可变，仅在无引用且超过宽限期后由 `blob-gc` 事务外回收；`tmp/` 下的临时上传分片无需纳入持久备份）。
   - 可选 `FILE_MANAGED_BACKEND=s3`：内网 S3 兼容存储桶中的 `objects/<aa>/<uuid>` 对象（建议开启 Bucket Versioning、`AbortIncompleteMultipartUpload` 生命周期规则，并通过 `scripts/files-backup.sh --s3-mc-source <alias/bucket>` 或 `--s3-mirror-dir` 归档镜像）。

> **一致性顺序**：由于 `SWHI-Managed/objects` 为不可变内容寻址/UUID 分片对象且在数据库事务发布前已落盘，**先执行 PostgreSQL 一致性快照（`pg_dump --format=custom`），再归档 `objects/` 目录并生成全量 `objects.sha256` 清单**，即可确保快照时刻数据库引用的每一份活跃文件、历史版本及 `pinned_submission` 提资锁定对象均完整存在且 SHA-256 精确匹配。

---

## 2. 执行一致性备份（`scripts/files-backup.sh`）

### 2.1 本机 / 直连 PostgreSQL 模式
```bash
bash scripts/files-backup.sh \
  --database-url "postgresql://swhi_files:PASSWORD@127.0.0.1:5432/swhi_files" \
  --managed-root "/data/swhi-files/SWHI-Managed" \
  --output-dir "/var/backups/swhi-files"
```

### 2.2 Docker 容器内 PostgreSQL 模式（如测试服 / 单机部署）
```bash
bash scripts/files-backup.sh \
  --pg-container "swhi-system-postgres-1" \
  --pg-user "swhi_migrator" \
  --pg-db "swhi_files" \
  --managed-root "/data/swhi-files/SWHI-Managed" \
  --output-dir "/var/backups/swhi-files"
```

### 2.3 备份产物结构
每次运行在目标目录下生成独立时间目录 `files-backup-<UTC_TS>/`：
- `db.dump`：PostgreSQL custom 格式逻辑备份（`--no-owner --no-privileges`）
- `objects.tar.gz`：`SWHI-Managed/objects/` 全量归档
- `objects.sha256`：按路径字典序排列的逐对象 SHA-256 清单
- `versions-manifest.tsv`：备份时刻所有托管文件与版本记录快照
- `backup-meta.json`：顶层元数据与归档/转储 SHA-256 摘要（含锁定提资版本数与业务引用数）

---

## 3. 空白隔离实例恢复与 SHA-256 自动核验（`scripts/files-restore-verify.sh`）

任何备份在视为可用前，**严禁仅凭 `pg_dump` 退出码宣称成功**，必须在空白隔离数据库与临时目录完成恢复核验：

```bash
# Docker 容器 PostgreSQL 示例（自动创建临时隔离库并在退出时清理）
bash scripts/files-restore-verify.sh \
  --bundle-dir "/var/backups/swhi-files/files-backup-20261217T093000Z" \
  --pg-container "swhi-system-postgres-1" \
  --pg-user "swhi_migrator"

# 直连 PostgreSQL 示例
bash scripts/files-restore-verify.sh \
  --bundle-dir "/var/backups/swhi-files/files-backup-20261217T093000Z" \
  --admin-database-url "postgresql://postgres:PASSWORD@127.0.0.1:5432/postgres"
```

核验脚本自动完成四道防线：
1. 核对 `backup-meta.json` 中记录的 `db.dump`、`objects.tar.gz`、`objects.sha256` 完整性摘要；
2. 解压对象归档至隔离临时目录，逐一重算并比对 `objects.sha256` 中全部物理对象的 SHA-256；
3. 创建全新空白隔离库 `swhi_files_restore_verify_*`，使用 `pg_restore --exit-on-error` 完整恢复结构与数据；
4. 遍历恢复后的全部活跃托管 `fs_nodes`、全部 `fs_file_versions`（重点核验 `retention_state = 'pinned_submission'`）以及 `fs_resource_links`（核验零孤儿引用），确认每个 `storage_key` 物理存在、字节数一致且 SHA-256 精确吻合。

---

## 4. 生产 / 测试环境发布回退流程（FS-34）

### 4.1 仅应用代码回退（数据库迁移向前兼容场景）
`0013_parallel_multipart_uploads.sql` 为严格增量迁移（新增可空/带默认值列、新增 `fs_upload_parts` 表及只读复合索引，未删除或破坏旧列）：
1. 如需仅回退前端静态产物，可直接执行 `pnpm deploy:local:rollback -- files`（秒级原子切回上一版本，零容器重启）；如需同步回退后端，停止当前 `file-api` 容器；
2. 切回上一个稳定镜像/Tag（或上一个稳定 Git Commit）并启动 `file-api` 服务；
3. 核验 `GET /health/ready` 返回 `200 ok`，且现有 `FileRef` / 历史版本读取与下载正常。

### 4.2 完整数据回退（需要回滚到发布前数据快照）
1. 切入维护模式：停止 `file-api` 容器写入流量；
2. 确认待恢复的发布前备份包已通过 `scripts/files-restore-verify.sh` 校验；
3. 对当前故障库改名保留现场（例如 `ALTER DATABASE swhi_files RENAME TO swhi_files_pre_rollback_<ts>;`），新建空白 `swhi_files` 库并执行 `pg_restore --no-owner --no-privileges --exit-on-error` 恢复 `db.dump`；
4. 如对象目录有损坏，将 `objects.tar.gz` 解压覆盖到新目录并原子切换目录软链/挂载点（不直接覆盖尚未保留现场的旧目录）；
5. 启动回退版本的 `file-api`（并按需通过 `pnpm deploy:local:rollback -- files` 回退前端静态版本，统一前端网关为 `swhi-web`），抽检活跃文件、`pinned` 提资快照读取及 SHA-256 一致性；
6. 确认业务恢复后归档并按留存策略清理 `swhi_files_pre_rollback_*` 现场库。

### 4.3 企业 `wg_oss`、内网 S3 与多存储后端运维补充说明（ADR-034）
- **企业 `wg_oss` 模式**：配置 `ENTERPRISE_BASE_URL` 时默认启用 `FILE_MANAGED_BACKEND=wg_oss`（默认单文件上传上限收敛为 `512 MiB`，可通过 `MAX_UPLOAD_BYTES` 调整；单用户个人空间默认配额 `PERSONAL_STORAGE_QUOTA_BYTES=53687091200` 即 `50 GiB`，共享空间可通过 `SPACE_STORAGE_QUOTA_BYTES` 按需限额）。分片上传暂存固定落在锁定持久卷 `SWHI-Managed/tmp/wg-oss`（脱离容器内存 `/tmp`，合并失败自动保留分片供重试并在启动时清扫 >36h 陈旧暂存）。
- **内网 S3 / POSIX 模式**：无企业网关时默认为 `FILE_MANAGED_BACKEND=posix`（默认单文件上限 `5 GiB`）；若启用 `FILE_MANAGED_BACKEND=s3`，启动前必须完整配置 `S3_ENDPOINT`、`S3_BUCKET`、`S3_REGION`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`（内网对象存储推荐 `S3_FORCE_PATH_STYLE=1`），缺失任一变量服务将 fail-closed 拒绝启动。
- **每日全量自动备份与空白库自检（`scripts/nightly-backup.sh`）**：生产/准生产服务器通过定时任务每日执行 `bash scripts/nightly-backup.sh --output-dir /var/backups/swhi-system`（先校验磁盘水位，随后对 `swhi_system` 与 `swhi_files` + `SWHI-Managed/objects` 执行一致性备份，自动在两个空白临时隔离库完成 `pg_restore`、`objects.sha256`、`fs_blobs` 及 `wg-oss/*` 引用完整性核验并按保留天数轮转）。
- **S3 镜像备份与孤儿对账**：S3 模式下，`scripts/files-backup.sh` 支持 `--s3-mc-source <alias/bucket>`（自动调用 `mc mirror`）或 `--s3-mirror-dir <dir>` 一并打包 `s3-objects.tar.gz` 与 `s3-objects.sha256` 及 `blobs-manifest.tsv`；历史未定位后端的对象可通过 `pnpm --filter @swhi/file-api blobs:locate` 探测回填 `backend_id`，孤儿物理对象可通过 `pnpm --filter @swhi/file-api blobs:reconcile`（默认 dry-run，`--apply` 执行清理）与数据库对账。
