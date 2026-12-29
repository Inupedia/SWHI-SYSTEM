# Legacy 企业接口 OpenAPI 同步、清洗与 SDK 生成指南

本文说明如何通过源无关工具 `scripts/sync-legacy-openapi.mjs` 从 **Swagger/SpringDoc OpenAPI 3.x URL（首选）**、**本地导出的 OpenAPI JSON** 或 **Apifox 项目 `9116383`（可选兜底）** 同步旧版企业接口契约，按白名单拆分为三份前端/代理可用的 legacy 契约，并自动在 `@swhi/api-client` 中生成强类型 `.d.ts` 与可直接调用的 SDK（`*.sdk.ts`；同时覆盖原生 `platform-api.sdk.ts`）。

> 范围约束：该工具链只产出 `contracts/openapi/legacy/*.json` 与对应的 `packages/api-client/src/generated/legacy/*.{d.ts,sdk.ts}`，不改动 `services/platform-api` 和 `services/production-api`。在线拉取仅限本机手动运行，绝不接入 CI；缺少凭证/源时严禁写入虚假占位 JSON。

## 1. 本机配置与运行步骤

前置条件：Node.js >= 22、pnpm >= 10。

### 方式 A（推荐）：直连后端 Swagger / SpringDoc OpenAPI 3.x

```bash
# 1) 直拉 SpringDoc swagger-config（自动展开所有子微服务）或单个/多个 /v3/api-docs
pnpm openapi:sync:legacy --swagger-url https://<gateway>/v3/api-docs/swagger-config --dry-run
pnpm openapi:sync:legacy --swagger-url https://<gateway>/v3/api-docs/swagger-config

# 或传入多个微服务 OpenAPI URL（如 pm / system / resource）：
pnpm openapi:sync:legacy \
  --swagger-url https://<host>/sw-pm/v3/api-docs \
  --swagger-url https://<host>/system/v3/api-docs \
  --swagger-url https://<host>/resource/v3/api-docs

# 也可通过环境变量提供 URL 列表与可选鉴权头（均自动脱敏，不写入仓库）：
export SWAGGER_URLS="https://<host>/sw-pm/v3/api-docs,https://<host>/system/v3/api-docs"
export SWAGGER_BEARER_TOKEN="<optional-token>"
pnpm openapi:sync:legacy
```

### 方式 B：离线模式（本地导出的 Swagger / OpenAPI JSON）

```bash
# 无需任何网络或令牌，支持重复指定多个 --input-file 合并清洗
pnpm openapi:sync:legacy --input-file ./tmp/swagger-pm.json --input-file ./tmp/swagger-system.json --dry-run
pnpm openapi:sync:legacy --input-file ./tmp/swagger-pm.json --input-file ./tmp/swagger-system.json
```

### 方式 C（可选兜底）：从 Apifox 项目 `9116383` 导出

仅当后端未暴露可直连的 Swagger/OpenAPI 3.x 端点、且文档托管在 Apifox 时使用（需在 Apifox「个人设置 / Open API」拥有项目 `9116383` 的访问令牌）：

```bash
# 1) 仅当前终端临时设置令牌，避免写入 shell 历史（按提示粘贴后回车）
read -r -s APIFOX_ACCESS_TOKEN
export APIFOX_ACCESS_TOKEN
export APIFOX_PROJECT_ID=9116383                       # 可选，默认 9116383
export APIFOX_API_BASE=https://api.apifox.com          # 可选，默认值

# 2) 先演练校验：只打印路由统计，不写盘、不生成类型与 SDK
pnpm openapi:sync:legacy --apifox --dry-run

# 3) 正式同步：写盘后自动调用 pnpm api:types:generate 生成 .d.ts 与 *.sdk.ts
pnpm openapi:sync:legacy --apifox

# 4) 如需仅写盘、暂不生成类型与 SDK
pnpm openapi:sync:legacy --apifox --no-generate-types

# 5) 检查结果并清理令牌
git status --short
unset APIFOX_ACCESS_TOKEN
```

### 前端 Store 直接消费生成的 SDK

`pnpm api:types:generate` 会同时产出 `packages/api-client/src/generated/legacy/*.sdk.ts`，经 `@swhi/api-client/legacy` 的 `createEnterpriseSdk` 统一暴露强类型可调用方法（内置同源 Cookie、CSRF 注入、401 单飞续期和 RuoYi `R<T>` / `PageDataVo<T>` 自动拆包）。新业务模块只需同步契约后直接在 Zustand Store 中调用，无需手写 per-endpoint 包装函数：

```ts
import { enterpriseApi } from '@/integration/enterprise-api'

const page = await enterpriseApi.pm.engineering.page({ pageNum: 1, pageSize: 20 })
const dicts = await enterpriseApi.system.dict.dataTypeByDictType({ dictType: 'pm_specialty' })
const uploaded = await enterpriseApi.resource.uploadFile(file, file.name)
```

### 在线导出请求约定

- 地址：`POST ${APIFOX_API_BASE}/v1/projects/${APIFOX_PROJECT_ID}/export-openapi`（默认 `https://api.apifox.com/v1/projects/9116383/export-openapi`）。
- 请求头：`Authorization: Bearer ${APIFOX_ACCESS_TOKEN}`、`X-Apifox-Api-Version: 2024-03-28`、`Content-Type: application/json`。
- 请求体：`{ "scope": { "type": "ALL" }, "options": { "includeApifoxExtensionProperties": false, "addFoldersToTags": true }, "oasVersion": "3.1", "exportFormat": "JSON" }`。
- 令牌只从环境变量读取；脚本不会接受 `--token` 参数，不会打印令牌，并在错误输出中对令牌做 `[REDACTED]` 脱敏。缺少令牌时输出设置指引并以非零状态退出，不写入任何文件。

## 2. 输出文件与白名单拆分

三份契约与 `services/production-api` 的 legacy 代理前缀 100% 对齐，前端直接请求 `/api/v1/ext/...`，不得再叠加一次前缀：

| 输出文件 | 上游白名单 | 方法白名单 | 重写后的对外路径前缀 |
| --- | --- | --- | --- |
| `contracts/openapi/legacy/enterprise-pm.json` | `/sw-pm/**`，以及编号文档中的服务相对路径 `PM_RELATIVE_ROUTES`、`/project/v1/**`、`/engineering/v1/**` | `GET` / `POST` / `PUT` / `DELETE` | `/api/v1/ext/pm/<rest>` |
| `contracts/openapi/legacy/enterprise-system-readonly.json` | `/system/dict/**`、`/system/user/**`、`/system/dept/**` | 仅 `GET` | `/api/v1/ext/system/<rest>` |
| `contracts/openapi/legacy/enterprise-resource.json` | `/resource/oss/**` | `GET` / `POST` / `PUT` / `DELETE` | `/api/v1/ext/resource/oss/<rest>` |

硬性隔离规则：

- system 文件只读：严禁纳入任何写方法（`POST/PUT/PATCH/DELETE`），且严禁纳入 `/auth/**`、`/system/role/**`、`/system/menu/**`。
- resource 文件只保留 OSS：严禁纳入短信、邮件、微信推送等 `/resource/sms|mail|wechat/**`，并保守排除任何含 `config/setting/properties/admin` 等 OSS 配置管理路径，避免泄露或修改 OSS 配置。
- 每个保留的 operation 与 path item 都写入 `x-swhi-upstream-path`，值为重写前的上游原始路径（例如 `/sw-pm/project/v1/page`）。
- 每份拆分结果只保留从保留路径可达的 `components`（包括跨 `responses`/`parameters` 等组件的传递引用），未被引用的孤立 `components.schemas` 会自动裁剪；`securitySchemes` 因 OpenAPI 通过名称引用而保留。
- 三份输出统一设置 `servers: [{ "url": "/" }]`，移除 `http://*-cn.your-api-server.com` 等占位上游地址以及 operation/path 级别的 `servers` 覆盖。

## 3. 确定性清洗规则

1. **Java 脏默认值清理**：递归扫描 Schema（含 `properties`、`items`、`prefixItems`、`additionalProperties`、`allOf`、`oneOf`、`anyOf`、`not`、`if/then/else`、`$defs`、参数/响应/请求体/回调等）。凡 `default` 与声明 `type` 冲突，或为 `new ArrayList<>()`、`new HashMap<>()`、`new StringBuilder()` 等 Java 占位表达式，按 JSON Schema 2020-12 归一化：能安全解析的（如 `"[]"`、`"true"`、数字字符串）转为合法值，其余非法字符串直接删除 `default`。
2. **Snowflake `int64` 转十进制字符串**：凡 `type: "integer"`（含 `type: ["integer", "null"]`）且 `format: "int64"` 的字段，改为 `type: "string"`（或 `["string", "null"]`），删除 `format` 并写入 `x-swhi-original-format: "int64"`；递归覆盖 `properties`/`items`/`additionalProperties`/`allOf`/`oneOf`/`anyOf`/参数。普通 `int32` 或没有 `int64` 标记的整数字段（`pageNum`、`pageSize`、`code`、`total` 等）保持 `integer` 不变。
3. **重复 `operationId` 确定性去重**：同一份拆分契约内出现重复 `operationId`（如资源服务中重复的「查询OSS对象基于id串」）时，按 `(method, final path)` 生成稳定且唯一的 `operationId`（例如 `getApiV1ExtResourceOssGetById`），并在冲突时追加确定性数字后缀；未重复的 `operationId` 原样保留。
4. **占位 servers 清理**：三份输出固定为同源相对路径 `servers: [{ "url": "/" }]`。
5. **确定性排序与幂等**：所有对象键按 UTF-16 code unit 排序，输出 2 空格缩进 JSON 并带尾换行；同一输入重复运行、或输入对象键顺序变化时，输出字节完全一致，产生零无关 diff。
6. **写盘后自动验证**：默认在写盘后执行 `pnpm api:types:generate`，由仓内开放 API 类型管线把三份 legacy 契约编译到 `packages/api-client/src/generated/legacy/*.d.ts`；`--dry-run` 与 `--no-generate-types` 可控制跳过。

## 4. 单测与门禁

单测位于 `scripts/sync-legacy-openapi.test.mjs`，覆盖 Swagger/SpringDoc URL、多文件离线导入、Apifox 回退、白名单拆分/越权拦截、路径重写与 `x-swhi-upstream-path`、Java 默认值清理、`int64` 转换与 `int32` 保留、重复 `operationId` 去重、孤立 schema 裁剪、幂等排序，以及调用仓内 `openapi-typescript` 把三份清洗结果编译为 `.d.ts`（并用 TypeScript parser 检查语法）。

```bash
pnpm exec vitest run scripts/sync-legacy-openapi.test.mjs
git diff --check
pnpm check:boundaries
pnpm check:openapi
pnpm check:api-types
pnpm lint
pnpm typecheck
```

本机无 `APIFOX_ACCESS_TOKEN` 时，仓库中不提交 `contracts/openapi/legacy/*.json` 占位文件，`pnpm check:openapi` / `pnpm check:api-types` 保持洁净；待具备令牌的本机执行正式同步后，再提交真实导出契约与生成的 legacy 类型文件。

## 5. `apps/production-management/src/services/*.ts` 与 legacy 前缀映射概览

> 本节为只读盘点，用于说明后续迁移与首期切片范围；本分支未改动上述业务文件，也未改动 Monkey 并行开发的 `services/production-api` 代理实现。实际 Apifox 路径名以导出契约和代理白名单为准，前端统一只调用 `/api/v1/ext/{pm,system,resource}/...`。

### 5.1 首期切片

| 首期主题 | 服务文件与关键函数 | 目标 legacy 契约/前缀 | 说明 |
| --- | --- | --- | --- |
| 工程与项目建档 | `projects.ts`（`updateProjectBasics`、`addProjectStage`、`renameProjectStage`）、`production.ts`（`productionService.queryProjects/exportProjects`、项目/阶段权限判定）、`applications.ts`（`saveApplicationDraft`、`submitApplication`、`decideApplication`、`confirmApplicationArchive`） | `enterprise-pm.json` → `/api/v1/ext/pm/project/**`、`/api/v1/ext/pm/application/**` | 项目分页/详情/基础信息、阶段与立项申请审批。对应上游示例 `/sw-pm/project/v1/page`、`/sw-pm/project/v1/{id}`、`/sw-pm/project/v1/update`、`/sw-pm/project/v1/delete` 等，统一由 `/api/v1/ext/pm/...` 暴露。 |
| 专业字典/人员 | `administration.ts`（`administrationService.snapshot/setDictionary`、`SystemConfigRelease.dictionaries`、人员 CSV 导入与审批链配置）、`team.ts`（`addTeamAppointments`、`endTeamAppointment`、`updateParticipatingDisciplines`、`getParticipatingDisciplineIds`、`hasCurrentQualification`）、`production.ts` 的 `canManageStageTeam` 等权限辅助 | `enterprise-system-readonly.json` → `/api/v1/ext/system/dict/**`、`/api/v1/ext/system/user/**`、`/api/v1/ext/system/dept/**` | 专业字典、人员目录、部门 Tree 只读拉取走 system 只读契约（仅 GET）。新增/修改人员、角色、菜单、认证一律不进入该文件，写操作继续由 `production-api` 或后续自研接口承接；团队任命等业务写操作如确需 legacy 化，只能落在 pm 白名单下。 |
| OSS 上传 | `materials.ts`（`uploadMaterialFile`、`completeMaterialRegistration`、`saveMaterialDraft`、`getPreviewUrl`、`getDownloadUrl`、材料文件夹与授权）、以及 `task-workflow.ts`/`collaboration.ts`/`delivery.ts` 中的 `WorkflowFile` 附件模型 | `enterprise-resource.json` → `/api/v1/ext/resource/oss/**` | `POST /api/v1/ext/resource/oss/upload` 承接实体文件上传；对象查询/下载/预览/删除走 `/api/v1/ext/resource/oss/*`。短信、邮件、微信推送和 OSS 配置修改接口不会进入契约；材料业务元数据仍由现代 `production-api` 材料接口持久化。 |

### 5.2 其余 `services/*.ts` 服务盘点

| 服务文件 | 业务职责 | 目标归属/映射概览 |
| --- | --- | --- |
| `production.ts` | Mock 数据库引导、项目列表/导出、项目与阶段访问权限、Mock 场景模拟 | 基础权限与查询辅助；项目列表/导出对应 `/api/v1/ext/pm/project/**`，其余为后续自研 API 复用 |
| `projects.ts` | 项目基础资料、阶段新增与重命名 | `/api/v1/ext/pm/project/**`（工程与项目建档首期切片） |
| `applications.ts` | 项目立项申请、提交、审批、归档建档与材料引用 | `/api/v1/ext/pm/application/**`（项目建档链路） |
| `administration.ts` | 系统配置版本、审批链、业务字典、人员 CSV 导入、备份/接口任务/审计快照 | 字典与人员只读字段映射 `/api/v1/ext/system/**`；配置写入、备份、审计留 `production-api`/平台能力，不进入 system 只读契约 |
| `team.ts` | 阶段专业团队任命、专业负责人交接、校核/审查资格校验、参与专业 | 人员/专业字典读取来自 `/api/v1/ext/system/**`；任命类写操作后续走 `/api/v1/ext/pm/**` 或自研 API |
| `materials.ts` | 材料登记、文件上传/换版、材料授权、预览/下载、文件夹聚合 | 文件实体上传/预览/下载映射 `/api/v1/ext/resource/oss/**`（OSS 上传首期切片）；材料业务元数据留现代 API |
| `planning.ts` | WBS 计划版本、评审、审批、发布与签收文件 | 后续切片 `/api/v1/ext/pm/plan/**` 或自研 API；附件上传复用 OSS |
| `progress.ts` | 进度填报、计划变更、影响评估与审批 | 后续切片 `/api/v1/ext/pm/progress/**` |
| `dispatch.ts` | 任务派工、工作负荷核对、人员可用性证据 | 后续切片 `/api/v1/ext/pm/dispatch/**` |
| `task-workflow.ts` | 任务草稿产物、提交、校核/审查意见、流程事件 | 后续切片 `/api/v1/ext/pm/task-workflow/**`；附件走 OSS |
| `collaboration.ts` | 跨专业协同、提资批次/回执、现场问题、设计变更、备忘录 | 后续切片 `/api/v1/ext/pm/collaboration/**`；附件走 OSS |
| `hours.ts` | 实际工时填报、批次核对与审批、更正/撤回 | 后续切片 `/api/v1/ext/pm/hours/**` |
| `commercial.ts` | 产值依据、结果、专业分配、成本归属核对与改进项 | 后续切片 `/api/v1/ext/pm/commercial/**` |
| `outsourcing.ts` | 外协记录、提交与审批 | 后续切片 `/api/v1/ext/pm/outsourcing/**` |
| `delivery.ts` | 成果交付批次、签署、归档移交 | 后续切片 `/api/v1/ext/pm/delivery/**`；附件走 OSS |
| `closeout.ts` | 项目关闭检查、顾客回访、后评价报告 | 后续切片 `/api/v1/ext/pm/closeout/**` |
| `standard-forms.ts` | 标准表单草稿、字段来源填充与导出记录 | 后续切片 `/api/v1/ext/pm/forms/**` |
| `work-package-routing.ts` / `survey-workflows.ts` / `task-phase-schedules.ts` / `deliverable-packages.ts` | 发布后工作包执行、踏勘任务/记录、进度调整、交付包流转 | 后续切片 `/api/v1/ext/pm/workflow/**` |
| `workbench-calendar.ts` | 工作台会议与日程事件聚合 | 后续切片 `/api/v1/ext/pm/calendar/**` |
| `spatial.ts` | 空间图层/对象与 GeoJSON 上传解析 | 自研空间能力/现代 API，不在 legacy 白名单内 |
| `audit.ts` | 权限拒绝审计事件记录 | 平台/现代 API 审计能力，不映射 legacy |

### 5.3 关键边界提醒

- `enterprise-system-readonly.json` 的定位是只读数据源：`GET /system/dict/*`、`GET /system/user/*`、`GET /system/dept/*` 可用于填充专业字典、人员与部门下拉；任何人员维护、角色权限、菜单配置、登录认证接口都不应通过该契约下发。
- `enterprise-resource.json` 首期只承载 OSS 对象上传/查询/下载/删除等对象操作；业务材料登记、版本审批仍在 `apps/production-management` 与 `production-api` 的现代业务接口完成。
- `apps/production-management` 后续接入时，应通过 `@swhi/api-client` 生成的 legacy 类型（由 `pnpm api:types:generate` 产出）消费 `/api/v1/ext/...`，避免在服务函数中硬编码上游 `/sw-pm/...` 路径或重复拼接 `/api/v1/ext`。
