import {
  hasPermission,
  SafeRelativeRouteSchema,
  type GrantedApp,
  type SpotlightCommandMode,
  type SpotlightExecutionErrorCode,
  type SpotlightParamValues,
  type SpotlightParamsSchema,
} from '@swhi/system-contracts';

export function validateSpotlightParams(
  params: SpotlightParamValues | undefined,
  schema: SpotlightParamsSchema | undefined
): string | null {
  if (!schema) return null;
  for (const [key, field] of Object.entries(schema)) {
    const label = field.description?.trim() || key;
    const val = params?.[key];
    if (val === undefined || val === '') {
      if (field.required) {
        return `缺少必填参数「${label}」`;
      }
      continue;
    }
    if (field.type === 'string' && typeof val !== 'string') {
      return `参数「${label}」必须为文本`;
    }
    if (field.type === 'number' && typeof val !== 'number') {
      return `参数「${label}」必须为数值`;
    }
    if (field.type === 'boolean' && typeof val !== 'boolean') {
      return `参数「${label}」必须为布尔值`;
    }
    if (field.type === 'enum') {
      if (typeof val !== 'string' || (field.enumValues && !field.enumValues.includes(val))) {
        return `参数「${label}」不在允许选项范围内`;
      }
    }
  }
  return null;
}

export function validateSpotlightDraftInput(
  inputText: string | undefined,
  params: SpotlightParamValues | undefined,
  inputSpec?: { maxLength?: number; required?: boolean }
): string | null {
  const text = inputText ?? '';
  const maxLength = inputSpec?.maxLength ?? 500;
  const hasParams = Boolean(params && Object.keys(params).length > 0);
  const required = inputSpec?.required ?? !hasParams;
  if (required && text.trim().length === 0 && !hasParams) {
    return '请输入内容后再提交';
  }
  if (text.length > maxLength) {
    return `输入内容超出最大长度限制（${maxLength} 字）`;
  }
  return null;
}

export function validateManifestCommandDeclaration(
  entry: GrantedApp,
  req: {
    commandId: string;
    mode?: SpotlightCommandMode;
    inputText?: string;
    params?: SpotlightParamValues;
  }
):
  | {
      ok: true;
      mode: SpotlightCommandMode;
      route: string;
      params?: SpotlightParamValues;
    }
  | {
      ok: false;
      code: SpotlightExecutionErrorCode;
      message: string;
    } {
  const decl = (entry.manifest.spotlightCommands ?? []).find((c) => c.id === req.commandId);
  if (!decl) {
    return {
      ok: false,
      code: 'COMMAND_REVOKED',
      message: '该静态命令已从应用清单中移除，无法执行',
    };
  }
  if (decl.requiredCapability && !entry.grantedCapabilities.includes(decl.requiredCapability)) {
    return {
      ok: false,
      code: 'CAPABILITY_DENIED',
      message: `应用「${entry.manifest.name}」缺少能力「${decl.requiredCapability}」，已阻止执行`,
    };
  }
  if (
    decl.requiredPermission &&
    !hasPermission(entry.grantedPermissions ?? [], decl.requiredPermission)
  ) {
    return {
      ok: false,
      code: 'PERMISSION_DENIED',
      message: `当前账号缺少权限「${decl.requiredPermission}」，已阻止执行`,
    };
  }
  const routeParsed = SafeRelativeRouteSchema.safeParse(decl.route);
  if (!routeParsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: '静态命令路由无效，已阻止跳转',
    };
  }
  const declMode: SpotlightCommandMode = decl.mode ?? 'navigate';
  if (req.mode !== undefined && req.mode !== declMode) {
    return {
      ok: false,
      code: 'COMMAND_REVOKED',
      message: '该静态命令的执行模式与请求不一致，已阻止执行',
    };
  }
  if (declMode === 'draft') {
    if (!entry.grantedCapabilities.includes('navigation:receive')) {
      return {
        ok: false,
        code: 'CAPABILITY_DENIED',
        message: `应用「${entry.manifest.name}」缺少 Spotlight 草稿接收能力授权（navigation:receive），已阻止执行`,
      };
    }
    const draftErr = validateSpotlightDraftInput(req.inputText, req.params, decl.input);
    if (draftErr) {
      return { ok: false, code: 'INVALID_INPUT', message: draftErr };
    }
  }
  const paramErr = validateSpotlightParams(req.params, decl.paramsSchema);
  if (paramErr) {
    return { ok: false, code: 'INVALID_INPUT', message: paramErr };
  }
  return {
    ok: true,
    mode: declMode,
    route: routeParsed.data,
    ...(req.params ? { params: req.params } : {}),
  };
}
