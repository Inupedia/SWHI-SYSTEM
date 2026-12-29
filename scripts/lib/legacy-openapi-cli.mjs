export const LEGACY_USAGE = `用法:
  # 方式 1（推荐）：直连后端 Swagger / SpringDoc OpenAPI 3.x URL（支持重复传多个，或直接传 swagger-config）
  pnpm openapi:sync:legacy --swagger-url <url> [--swagger-url <url2>] [--dry-run] [--no-generate-types]

  # 方式 2：读取本地导出的 Swagger / OpenAPI JSON（离线、可重复传多个文件）
  pnpm openapi:sync:legacy --input-file <openapi.json> [--input-file <openapi2.json>] [--dry-run] [--no-generate-types]

  # 方式 3（可选兜底）：从 Apifox Open API 导出（需环境变量 APIFOX_ACCESS_TOKEN）
  pnpm openapi:sync:legacy --apifox [--dry-run] [--no-generate-types]

选项:
  --swagger-url <url>    直拉 Swagger / OpenAPI 3.x JSON 或 SpringDoc swagger-config（可多次指定）
  --input-file <path>    离线模式：读取本地 OpenAPI JSON（可多次指定）
  --apifox               使用 Apifox Open API 导出（回退模式）
  --dry-run              仅校验并打印每个拆分文件的路由统计，不写盘、不生成类型/SDK
  --no-generate-types    写盘后跳过 pnpm api:types:generate（别名 --no-generate）
  --help, -h             显示帮助

环境变量:
  SWAGGER_URLS           逗号或空白分隔的 Swagger / OpenAPI URL 列表（未传 CLI 源参数时自动使用）
  SWAGGER_AUTH_HEADER    拉取 Swagger 时附带的 Authorization 头（可选，脱敏不打印）
  SWAGGER_BEARER_TOKEN   拉取 Swagger 时附带的 Bearer Token（可选，脱敏不打印）
  APIFOX_ACCESS_TOKEN    仅 --apifox 模式使用（可选）`;

export function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function redactSecrets(text, ...secretsList) {
  if (typeof text !== 'string') return '';
  const secrets = new Set();
  for (const item of secretsList) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (item.length > 0) secrets.add(item);
    if (trimmed.length > 0) secrets.add(trimmed);
  }
  let redacted = text;
  for (const secret of secrets) {
    redacted = redacted.split(secret).join('[REDACTED]');
  }
  return redacted;
}

export function parseEnvUrlList(value) {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatCountMap(counter) {
  const entries = Object.entries(counter).sort(([a], [b]) => compareCodeUnit(a, b));
  if (entries.length === 0) return 'none';
  return entries.map(([key, count]) => `${key} ${count}`).join(', ');
}

export function formatSplitStats(split) {
  const stats = split.stats;
  return [
    `${split.fileName}: ${stats.includedOperations} routes across ${stats.includedPaths} paths`,
    `[${formatCountMap(stats.methodCounts)}]`,
    `skipped ${stats.skippedOperations} [${formatCountMap(stats.skippedReasons)}]`,
    `schemas kept ${stats.keptSchemas}/pruned ${stats.prunedSchemas}`,
    `defaults cleaned ${stats.cleanedDefaults}`,
    `int64->string ${stats.int64Converted}`,
    `operationId renamed ${stats.dedupedOperationIds}`,
  ].join('; ');
}

export function parseArgs(argv, usageText = LEGACY_USAGE) {
  const inputFiles = [];
  const swaggerUrls = [];
  const options = {
    inputFile: null,
    inputFiles,
    swaggerUrls,
    useApifox: false,
    dryRun: false,
    generateTypes: true,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--no-generate-types' || arg === '--no-generate') {
      options.generateTypes = false;
    } else if (arg === '--apifox') {
      options.useApifox = true;
    } else if (arg === '--input-file') {
      const value = argv[index + 1];
      if (!value) throw new Error('❌ 缺少 --input-file 的路径参数');
      inputFiles.push(value);
      index += 1;
    } else if (arg.startsWith('--input-file=')) {
      const value = arg.slice('--input-file='.length);
      if (!value) throw new Error('❌ 缺少 --input-file 的路径参数');
      inputFiles.push(value);
    } else if (arg === '--swagger-url') {
      const value = argv[index + 1];
      if (!value) throw new Error('❌ 缺少 --swagger-url 的地址参数');
      swaggerUrls.push(value);
      index += 1;
    } else if (arg.startsWith('--swagger-url=')) {
      const value = arg.slice('--swagger-url='.length);
      if (!value) throw new Error('❌ 缺少 --swagger-url 的地址参数');
      swaggerUrls.push(value);
    } else {
      throw new Error(`❌ 未知参数: ${arg}\n\n${usageText}`);
    }
  }

  options.inputFile = inputFiles.length > 0 ? inputFiles[inputFiles.length - 1] : null;
  return options;
}

export function missingSourceMessage() {
  return [
    '❌ 未指定 OpenAPI 契约来源。请选择以下任一方式：',
    '',
    '  1. 直连后端 Swagger / SpringDoc（推荐）：',
    '       pnpm openapi:sync:legacy --swagger-url https://<gateway>/v3/api-docs/swagger-config',
    '     或设置环境变量：',
    '       export SWAGGER_URLS="https://<host>/sw-pm/v3/api-docs,https://<host>/system/v3/api-docs"',
    '       pnpm openapi:sync:legacy',
    '',
    '  2. 本地导出的 Swagger / OpenAPI JSON（离线）：',
    '       pnpm openapi:sync:legacy --input-file ./tmp/swagger.json',
    '',
    '  3. Apifox Open API 回退导出：',
    '       export APIFOX_ACCESS_TOKEN="<your-token>"',
    '       pnpm openapi:sync:legacy --apifox',
  ].join('\n');
}

export function missingTokenMessage() {
  return [
    '❌ 缺少 APIFOX_ACCESS_TOKEN，无法调用 Apifox Open API 在线导出。',
    '',
    '本机手动运行步骤：',
    '  1. 在 Apifox「个人设置 / Open API」创建访问令牌，不要发送到聊天、日志或提交到 Git。',
    '  2. 仅在当前终端临时设置环境变量（不要写入 .env 或仓库文件）：',
    '       export APIFOX_ACCESS_TOKEN="<your-apifox-access-token>"',
    '     （可选）export APIFOX_PROJECT_ID=9116383',
    '     （可选）export APIFOX_API_BASE=https://api.apifox.com',
    '  3. 先演练校验：pnpm openapi:sync:legacy --apifox --dry-run',
    '  4. 正式同步：  pnpm openapi:sync:legacy --apifox',
    '',
    '推荐使用直连 Swagger（无需 Apifox 令牌）：',
    '  pnpm openapi:sync:legacy --swagger-url https://<gateway>/v3/api-docs --dry-run',
    '离线校验（无需令牌）：pnpm openapi:sync:legacy --input-file <openapi.json> --dry-run',
    '在线导出模式仅限本机手动执行，绝不接入 CI，也不要在缺少令牌时写入占位 JSON。',
  ].join('\n');
}
