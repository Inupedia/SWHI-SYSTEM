import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { parseArgs } from './lib/legacy-openapi-cli.mjs';
import {
  exportOpenApiFromApifox,
  exportOpenApiModulesFromApifox,
  fetchOpenApiFromSwaggerUrls,
} from './lib/legacy-openapi-sources.mjs';
import {
  buildSplitSpecs,
  buildSplitSpecsFromModules,
  runSync,
} from './sync-legacy-openapi.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..');
const SCRIPT_PATH = path.join(TEST_DIR, 'sync-legacy-openapi.mjs');
const LEGACY_DIR = path.join(REPO_ROOT, 'contracts', 'openapi', 'legacy');

function createFixture() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Apifox 9116383 sanitized legacy fixture',
      version: '1.0.0',
      description: 'Sanitized local fixture that mirrors Apifox project 9116383 export pitfalls.',
    },
    servers: [
      { url: 'http://enterprise-cn.your-api-server.com', description: 'upstream placeholder' },
      { url: 'http://backup-cn.your-api-server.com' },
    ],
    tags: [
      { name: '项目管理' },
      { name: '系统只读' },
      { name: '资源服务' },
    ],
    paths: {
      '/sw-pm/project/v1/page': {
        post: {
          operationId: 'pageProject',
          tags: ['项目管理'],
          summary: '分页查询项目',
          servers: [{ url: 'http://pm-cn.your-api-server.com' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    pageNum: { type: 'integer', format: 'int32', default: 1 },
                    pageSize: { type: 'integer', default: 20 },
                    keyword: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            200: { $ref: '#/components/responses/ProjectPageResponse' },
            400: {
              description: 'Bad Request',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      code: { type: 'integer', default: 0 },
                      total: { type: 'integer', default: 0 },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/sw-pm/project/v1/{id}': {
        get: {
          operationId: 'getProjectDetail',
          tags: ['项目管理'],
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'integer', format: 'int64' },
            },
            {
              name: 'traceId',
              in: 'query',
              schema: { type: 'integer', format: 'int64', default: 12345 },
            },
          ],
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ProjectVO' },
                },
              },
            },
          },
        },
      },
      '/sw-pm/project/v1/update': {
        put: {
          operationId: 'updateProject',
          requestBody: {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ProjectBasicsPayload' },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/sw-pm/project/v1/delete': {
        delete: {
          operationId: 'deleteProject',
          parameters: [
            {
              name: 'id',
              in: 'query',
              required: true,
              schema: { type: 'integer', format: 'int64' },
            },
          ],
          responses: { 200: { description: 'OK' } },
        },
      },
      '/sw-pm/project/v1/patch': {
        patch: {
          operationId: 'patchProjectShouldBeDropped',
          requestBody: {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OrphanPatchPayload' },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/sw-pm-extra/leak': {
        get: {
          operationId: 'leakOutsidePrefix',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/system/dict/type': {
        get: {
          operationId: 'listDictType',
          tags: ['系统只读'],
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: {
                    type: 'array',
                    items: { $ref: '#/components/schemas/SystemDictType' },
                  },
                },
              },
            },
          },
        },
        post: {
          operationId: 'createDictType',
          requestBody: {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SystemWritePayload' },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/system/user/profile': {
        get: {
          operationId: 'getUserProfile',
          parameters: [{ $ref: '#/components/parameters/TenantIdParam' }],
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SystemUser' },
                },
              },
            },
          },
        },
      },
      '/system/dept/tree': {
        get: {
          operationId: 'getDeptTree',
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: {
                    type: 'array',
                    items: { $ref: '#/components/schemas/SystemDept' },
                  },
                },
              },
            },
          },
        },
      },
      '/system/role/list': {
        get: {
          operationId: 'listRolesForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/system/menu/list': {
        get: {
          operationId: 'listMenusForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/system/user/update': {
        post: {
          operationId: 'updateUserForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/auth/login': {
        post: {
          operationId: 'loginForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/resource/oss/upload': {
        post: {
          operationId: 'uploadOssObject',
          tags: ['资源服务'],
          requestBody: {
            content: {
              'multipart/form-data': {
                schema: { $ref: '#/components/schemas/OssUploadRequest' },
              },
            },
          },
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/OssUploadResult' },
                },
              },
            },
          },
        },
      },
      '/resource/oss/getById': {
        get: {
          operationId: '查询OSS对象基于id串',
          parameters: [
            {
              name: 'id',
              in: 'query',
              required: true,
              schema: { type: 'integer', format: 'int64' },
            },
          ],
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/OssObject' },
                },
              },
            },
          },
        },
      },
      '/resource/oss/getByIdString': {
        get: {
          operationId: '查询OSS对象基于id串',
          parameters: [
            {
              name: 'id',
              in: 'query',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/OssObject' },
                },
              },
            },
          },
        },
      },
      '/resource/oss/delete': {
        delete: {
          operationId: 'deleteOssObject',
          parameters: [
            {
              name: 'id',
              in: 'query',
              schema: { type: 'integer', format: 'int64' },
            },
          ],
          responses: { 200: { description: 'OK' } },
        },
      },
      '/resource/oss/config/update': {
        post: {
          operationId: 'updateOssConfigForbidden',
          requestBody: {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OssConfig' },
              },
            },
          },
          responses: { 200: { description: 'OK' } },
        },
      },
      '/resource/sms/send': {
        post: {
          operationId: 'sendSmsForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/resource/mail/send': {
        post: {
          operationId: 'sendMailForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
      '/resource/wechat/push': {
        post: {
          operationId: 'sendWechatForbidden',
          responses: { 200: { description: 'OK' } },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' },
      },
      parameters: {
        TenantIdParam: {
          name: 'tenantId',
          in: 'header',
          required: false,
          schema: { type: 'integer', format: 'int64' },
        },
        UnusedParam: {
          name: 'unused',
          in: 'query',
          schema: { type: 'string' },
        },
      },
      responses: {
        ProjectPageResponse: {
          description: 'OK',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ResultProjectPage' },
            },
          },
        },
      },
      schemas: {
        ResultProjectPage: {
          type: 'object',
          properties: {
            code: { type: 'integer', format: 'int32', default: 0 },
            message: { type: 'string' },
            data: { $ref: '#/components/schemas/ProjectPageVO' },
          },
        },
        ProjectPageVO: {
          type: 'object',
          properties: {
            id: { type: 'integer', format: 'int64', description: 'Snowflake id' },
            pageNum: { type: 'integer', format: 'int32', default: 1 },
            pageSize: { type: 'integer', default: 20 },
            total: { type: 'integer', default: 0 },
            code: { type: 'integer', format: 'int32', default: 200 },
            records: {
              type: 'array',
              items: { $ref: '#/components/schemas/ProjectVO' },
              default: 'new ArrayList<>()',
            },
            extra: {
              type: 'object',
              additionalProperties: { type: 'string' },
              default: 'new HashMap<>()',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              default: '[]',
            },
            enabled: { type: 'boolean', default: 'true' },
            nullableCode: { type: ['integer', 'null'], format: 'int64' },
          },
        },
        ProjectVO: {
          type: 'object',
          properties: {
            projectId: { type: 'integer', format: 'int64' },
            createdAt: { type: 'integer', format: 'int64' },
            allOfGroup: {
              type: 'object',
              allOf: [
                {
                  type: 'object',
                  properties: { nestedSnowflake: { type: 'integer', format: 'int64' } },
                },
                {
                  type: 'object',
                  properties: {
                    nestedArray: {
                      type: 'array',
                      items: { type: 'integer', format: 'int64' },
                      default: 'new ArrayList<>()',
                    },
                  },
                },
              ],
            },
            anyOfValue: {
              anyOf: [
                { type: 'string' },
                { oneOf: [{ type: 'integer', format: 'int64' }] },
              ],
            },
            metadata: {
              type: 'object',
              additionalProperties: { type: 'integer', format: 'int64' },
            },
            treeItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: { childId: { type: 'integer', format: 'int64' } },
              },
            },
            additionalProps: {
              type: 'object',
              additionalProperties: {
                type: 'object',
                properties: { deepId: { type: 'integer', format: 'int64' } },
              },
            },
          },
        },
        ProjectBasicsPayload: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            leadId: { type: 'integer', format: 'int64' },
          },
        },
        SystemDictType: {
          type: 'object',
          properties: {
            id: { type: 'integer', format: 'int64' },
            dictName: { type: 'string', default: 'new StringBuilder()' },
          },
        },
        SystemUser: {
          type: 'object',
          properties: {
            id: { type: 'integer', format: 'int64' },
            username: { type: 'string' },
            deptId: { type: 'integer', format: 'int64' },
          },
        },
        SystemDept: {
          type: 'object',
          properties: {
            id: { type: 'integer', format: 'int64' },
            parentId: { type: 'integer', format: 'int64' },
          },
        },
        SystemWritePayload: {
          type: 'object',
          properties: { username: { type: 'string' } },
        },
        OssUploadRequest: {
          type: 'object',
          properties: {
            fileName: { type: 'string' },
            fileSize: { type: 'integer', format: 'int64' },
          },
        },
        OssUploadResult: {
          type: 'object',
          properties: {
            objectId: { type: 'integer', format: 'int64' },
            url: { type: 'string' },
          },
        },
        OssObject: {
          type: 'object',
          properties: {
            id: { type: 'integer', format: 'int64' },
            url: { type: 'string' },
          },
        },
        OssConfig: {
          type: 'object',
          properties: {
            endpoint: { type: 'string' },
            bucket: { type: 'string' },
          },
        },
        OrphanPatchPayload: {
          type: 'object',
          properties: { patch: { type: 'string' } },
        },
        UnusedOrphanSchema: {
          type: 'object',
          properties: { ghost: { type: 'string' } },
        },
      },
    },
  };
}

function splitMap(doc = createFixture()) {
  const splits = buildSplitSpecs(doc);
  return {
    splits,
    pm: splits.find((split) => split.fileName === 'enterprise-pm.json'),
    system: splits.find((split) => split.fileName === 'enterprise-system-readonly.json'),
    resource: splits.find((split) => split.fileName === 'enterprise-resource.json'),
  };
}

function createEncodedRefFixture() {
  const pageRequestRef = `#/components/schemas/${encodeURIComponent('分页请求DTO')}`;
  const pageVoRef = `#/components/schemas/${encodeURIComponent('R«项目VO»')}`;
  const innerRef = `#/components/schemas/${encodeURIComponent('内层«泛型»DTO')}`;
  return {
    openapi: '3.1.0',
    info: {
      title: 'Apifox percent-encoded component ref fixture',
      version: '1.0.0',
    },
    servers: [{ url: 'http://encoded-cn.your-api-server.com' }],
    paths: {
      '/sw-pm/project/v1/page': {
        post: {
          operationId: 'pageProjectEncodedRef',
          requestBody: {
            content: {
              'application/json': {
                schema: { $ref: pageRequestRef },
              },
            },
          },
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: pageVoRef },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        '分页请求DTO': {
          type: 'object',
          properties: {
            pageNum: { type: 'integer', format: 'int32' },
            nested: { $ref: innerRef },
          },
        },
        'R«项目VO»': {
          type: 'object',
          properties: {
            id: { type: 'integer', format: 'int64' },
            name: { type: 'string' },
          },
        },
        '内层«泛型»DTO': {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
        },
        '孤立未引用«Schema»': { type: 'object' },
      },
    },
  };
}

function sortedCopy(value) {
  if (Array.isArray(value)) return value.map(sortedCopy);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortedCopy(value[key]);
    return out;
  }
  return value;
}

function reverseObjectKeys(value) {
  if (Array.isArray(value)) return value.map(reverseObjectKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).reverse()) out[key] = reverseObjectKeys(value[key]);
    return out;
  }
  return value;
}

function emptyEnvWithoutApifox() {
  const env = { ...process.env };
  delete env.APIFOX_ACCESS_TOKEN;
  delete env.APIFOX_PROJECT_ID;
  delete env.APIFOX_API_BASE;
  return env;
}

async function loadOpenApiTypescript() {
  const require = createRequire(
    path.join(REPO_ROOT, 'packages', 'api-client', 'package.json')
  );
  const resolved = require.resolve('openapi-typescript');
  const mod = await import(pathToFileURL(resolved).href);
  return { openapiTS: mod.default, astToString: mod.astToString };
}

async function compileSpecToDts(spec) {
  const { openapiTS, astToString } = await loadOpenApiTypescript();
  const ast = await openapiTS(spec, { alphabetize: true, silent: true });
  const dts = astToString(ast).replace(/\r\n/g, '\n').trimEnd();
  const sourceFile = ts.createSourceFile(
    'generated.d.ts',
    dts,
    ts.ScriptTarget.ESNext,
    true,
    ts.ScriptKind.TS
  );
  return { dts, parseDiagnostics: sourceFile.parseDiagnostics ?? [] };
}

describe('Apifox legacy OpenAPI strict whitelist split and path rewrite', () => {
  it('keeps PM relative operations without admitting arbitrary paths from other modules', () => {
    const doc = createFixture();
    const operation = { post: { responses: { 200: { description: 'OK' } } } };
    doc.paths = Object.fromEntries(
      [
        '/meeting/page',
        '/sourceFolder/tree',
        '/sourceFolder/move',
        '/projectStage/list',
        '/map/layer/tree',
        '/map/object/list',
        '/map/link/catalog',
        '/exchange/details',
        '/meeting/unrelated',
        '/sw-se/hazard/page',
      ].map((routePath) => [routePath, structuredClone(operation)])
    );
    const { pm } = splitMap(doc);
    expect(Object.keys(JSON.parse(pm.serialized).paths).sort()).toEqual([
      '/api/v1/ext/pm/exchange/details',
      '/api/v1/ext/pm/map/layer/tree',
      '/api/v1/ext/pm/map/link/catalog',
      '/api/v1/ext/pm/map/object/list',
      '/api/v1/ext/pm/meeting/page',
      '/api/v1/ext/pm/projectStage/list',
      '/api/v1/ext/pm/sourceFolder/move',
      '/api/v1/ext/pm/sourceFolder/tree',
    ]);
  });
  it('keeps only /sw-pm/** GET/POST/PUT/DELETE and rewrites to /api/v1/ext/pm/*', () => {
    const { pm } = splitMap();
    const expectedPaths = [
      '/api/v1/ext/pm/project/v1/delete',
      '/api/v1/ext/pm/project/v1/page',
      '/api/v1/ext/pm/project/v1/update',
      '/api/v1/ext/pm/project/v1/{id}',
    ];
    expect(Object.keys(pm.spec.paths)).toEqual(expectedPaths);
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/page'].post.operationId).toBe('pageProject');
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/delete'].delete).toBeDefined();
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/update'].put).toBeDefined();
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/{id}'].get).toBeDefined();
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/patch']).toBeUndefined();
    expect(pm.spec.paths['/api/v1/ext/pm-extra/leak']).toBeUndefined();
    expect(pm.serialized).not.toContain('/sw-pm-extra');
    expect(pm.serialized).not.toContain('patchProjectShouldBeDropped');
  });

  it('keeps only GET /system/{dict,user,dept}/** and drops auth/role/menu and writes', () => {
    const { system } = splitMap();
    expect(Object.keys(system.spec.paths)).toEqual([
      '/api/v1/ext/system/dept/tree',
      '/api/v1/ext/system/dict/type',
      '/api/v1/ext/system/user/profile',
    ]);
    const dictPath = system.spec.paths['/api/v1/ext/system/dict/type'];
    expect(dictPath.get.operationId).toBe('listDictType');
    expect(dictPath.post).toBeUndefined();
    for (const pathItem of Object.values(system.spec.paths)) {
      expect(Object.keys(pathItem).filter((key) => ['get', 'post', 'put', 'delete', 'patch'].includes(key))).toEqual([
        'get',
      ]);
    }
    expect(system.serialized).not.toContain('/auth/login');
    expect(system.serialized).not.toContain('/system/role/list');
    expect(system.serialized).not.toContain('/system/menu/list');
    expect(system.serialized).not.toContain('updateUserForbidden');
    expect(system.serialized).not.toContain('createDictType');
  });

  it('keeps only /resource/oss/** and drops SMS/mail/WeChat and OSS config writes', () => {
    const { resource } = splitMap();
    expect(Object.keys(resource.spec.paths)).toEqual([
      '/api/v1/ext/resource/oss/delete',
      '/api/v1/ext/resource/oss/getById',
      '/api/v1/ext/resource/oss/getByIdString',
      '/api/v1/ext/resource/oss/upload',
    ]);
    expect(resource.spec.paths['/api/v1/ext/resource/oss/upload'].post).toBeDefined();
    expect(resource.serialized).not.toContain('/resource/sms/send');
    expect(resource.serialized).not.toContain('/resource/mail/send');
    expect(resource.serialized).not.toContain('/resource/wechat/push');
    expect(resource.serialized).not.toContain('/resource/oss/config/update');
    expect(resource.serialized).not.toContain('updateOssConfigForbidden');
    expect(resource.serialized).not.toContain('sendSmsForbidden');
  });

  it('preserves original upstream paths in x-swhi-upstream-path and strips placeholder servers', () => {
    const { splits, pm, system, resource } = splitMap();
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/page']['x-swhi-upstream-path']).toBe(
      '/sw-pm/project/v1/page'
    );
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/page'].post['x-swhi-upstream-path']).toBe(
      '/sw-pm/project/v1/page'
    );
    expect(system.spec.paths['/api/v1/ext/system/dict/type']['x-swhi-upstream-path']).toBe(
      '/system/dict/type'
    );
    expect(resource.spec.paths['/api/v1/ext/resource/oss/upload'].post['x-swhi-upstream-path']).toBe(
      '/resource/oss/upload'
    );

    for (const split of splits) {
      expect(split.spec.servers).toEqual([{ url: '/' }]);
      expect(split.serialized).not.toContain('your-api-server.com');
      expect(split.serialized).not.toContain('"servers": [\n        {\n          "url": "http');
    }
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/page'].post.servers).toBeUndefined();
  });
});

describe('Apifox legacy OpenAPI deterministic sanitization', () => {
  it('cleans Java dirty defaults into JSON Schema 2020-12 compatible values', () => {
    const { splits, pm } = splitMap();
    const pageSchema = pm.spec.components.schemas.ProjectPageVO;
    expect(pageSchema.properties.records.default).toBeUndefined();
    expect(pageSchema.properties.extra.default).toBeUndefined();
    expect(pageSchema.properties.tags.default).toEqual([]);
    expect(pageSchema.properties.enabled.default).toBe(true);

    const projectSchema = pm.spec.components.schemas.ProjectVO;
    const nestedArray =
      projectSchema.properties.allOfGroup.allOf[1].properties.nestedArray;
    expect(nestedArray.default).toBeUndefined();

    const systemDict = splitMap().system.spec.components.schemas.SystemDictType;
    expect(systemDict.properties.dictName.default).toBeUndefined();

    for (const split of splits) {
      expect(split.serialized).not.toContain('new ArrayList');
      expect(split.serialized).not.toContain('new HashMap');
      expect(split.serialized).not.toContain('new StringBuilder');
    }
    expect(pm.stats.cleanedDefaults).toBeGreaterThan(0);
    expect(splitMap().system.stats.cleanedDefaults).toBeGreaterThan(0);
  });

  it('converts int64 Snowflake fields to decimal string while keeping int32/integer fields', () => {
    const { pm, system, resource } = splitMap();
    const pageSchema = pm.spec.components.schemas.ProjectPageVO;
    expect(pageSchema.properties.id.type).toBe('string');
    expect(pageSchema.properties.id['x-swhi-original-format']).toBe('int64');
    expect(pageSchema.properties.id.format).toBeUndefined();

    expect(pageSchema.properties.pageNum.type).toBe('integer');
    expect(pageSchema.properties.pageNum.format).toBe('int32');
    expect(pageSchema.properties.pageSize.type).toBe('integer');
    expect(pageSchema.properties.pageSize.format).toBeUndefined();
    expect(pageSchema.properties.total.type).toBe('integer');
    expect(pageSchema.properties.code.type).toBe('integer');
    expect(pageSchema.properties.code.format).toBe('int32');
    expect(pm.spec.components.schemas.ResultProjectPage.properties.code.type).toBe('integer');

    expect(pageSchema.properties.nullableCode.type).toEqual(['string', 'null']);
    expect(pageSchema.properties.nullableCode['x-swhi-original-format']).toBe('int64');
    expect(pageSchema.properties.nullableCode.format).toBeUndefined();

    const projectSchema = pm.spec.components.schemas.ProjectVO;
    expect(projectSchema.properties.projectId.type).toBe('string');
    expect(projectSchema.properties.createdAt.type).toBe('string');
    expect(projectSchema.properties.allOfGroup.allOf[0].properties.nestedSnowflake.type).toBe(
      'string'
    );
    expect(
      projectSchema.properties.allOfGroup.allOf[1].properties.nestedArray.items.type
    ).toBe('string');
    expect(projectSchema.properties.anyOfValue.anyOf[1].oneOf[0].type).toBe('string');
    expect(projectSchema.properties.metadata.additionalProperties.type).toBe('string');
    expect(projectSchema.properties.treeItems.items.properties.childId.type).toBe('string');
    expect(
      projectSchema.properties.additionalProps.additionalProperties.properties.deepId.type
    ).toBe('string');

    const projectDetail = pm.spec.paths['/api/v1/ext/pm/project/v1/{id}'].get;
    expect(projectDetail.parameters[0].schema.type).toBe('string');
    expect(projectDetail.parameters[0].schema['x-swhi-original-format']).toBe('int64');
    expect(projectDetail.parameters[1].schema.default).toBe('12345');

    const resourceGet = resource.spec.paths['/api/v1/ext/resource/oss/getById'].get;
    expect(resourceGet.parameters[0].schema.type).toBe('string');
    expect(resourceGet.parameters[0].schema['x-swhi-original-format']).toBe('int64');

    expect(system.spec.components.schemas.SystemDictType.properties.id.type).toBe('string');
    expect(system.spec.components.parameters.TenantIdParam.schema.type).toBe('string');
    expect(system.spec.components.parameters.TenantIdParam.schema.format).toBeUndefined();

    for (const split of [pm, system, resource]) {
      expect(split.serialized).not.toContain('"format": "int64"');
      expect(split.stats.int64Converted).toBeGreaterThan(0);
    }
  });

  it('deduplicates duplicate operationIds deterministically by (method, path)', () => {
    const { resource } = splitMap();
    const getById = resource.spec.paths['/api/v1/ext/resource/oss/getById'].get;
    const getByIdString =
      resource.spec.paths['/api/v1/ext/resource/oss/getByIdString'].get;
    expect(getById.operationId).toBe('getApiV1ExtResourceOssGetById');
    expect(getByIdString.operationId).toBe('getApiV1ExtResourceOssGetByIdString');
    expect(getById.operationId).not.toBe(getByIdString.operationId);
    expect(getById.operationId).not.toBe('查询OSS对象基于id串');
    expect(resource.spec.paths['/api/v1/ext/resource/oss/upload'].post.operationId).toBe(
      'uploadOssObject'
    );
    expect(resource.stats.dedupedOperationIds).toBe(2);
  });

  it('prunes unreferenced orphan schemas and unreferenced component entries', () => {
    const { pm, system, resource } = splitMap();
    expect(Object.keys(pm.spec.components.schemas).sort()).toEqual([
      'ProjectBasicsPayload',
      'ProjectPageVO',
      'ProjectVO',
      'ResultProjectPage',
    ]);
    expect(pm.spec.components.responses.ProjectPageResponse).toBeDefined();
    expect(pm.spec.components.parameters).toBeUndefined();

    expect(Object.keys(system.spec.components.schemas).sort()).toEqual([
      'SystemDept',
      'SystemDictType',
      'SystemUser',
    ]);
    expect(Object.keys(system.spec.components.parameters)).toEqual(['TenantIdParam']);

    expect(Object.keys(resource.spec.components.schemas).sort()).toEqual([
      'OssObject',
      'OssUploadRequest',
      'OssUploadResult',
    ]);

    for (const split of [pm, system, resource]) {
      expect(split.spec.components.schemas.UnusedOrphanSchema).toBeUndefined();
      expect(split.spec.components.schemas.OssConfig).toBeUndefined();
      expect(split.spec.components.schemas.SystemWritePayload).toBeUndefined();
      expect(split.spec.components.schemas.OrphanPatchPayload).toBeUndefined();
      expect(split.stats.prunedSchemas).toBeGreaterThan(0);
    }
  });

  it('produces stable sorted output and zero diff on repeated or key-reordered runs', () => {
    const first = splitMap();
    const second = splitMap();
    const reordered = splitMap(reverseObjectKeys(createFixture()));

    for (const split of first.splits) {
      const again = second.splits.find((item) => item.fileName === split.fileName);
      const shuffled = reordered.splits.find((item) => item.fileName === split.fileName);
      expect(again.serialized).toBe(split.serialized);
      expect(shuffled.serialized).toBe(split.serialized);
      expect(split.serialized.endsWith('\n')).toBe(true);
      expect(Object.keys(split.spec)).toEqual(Object.keys(sortedCopy(split.spec)));
      expect(Object.keys(split.spec.paths)).toEqual(
        Object.keys(sortedCopy(split.spec.paths))
      );
    }
  });
});

describe('Apifox legacy OpenAPI pruning regressions', () => {
  it('keeps active schemas referenced by percent-encoded Chinese/generic $ref and compiles', async () => {
    const { pm } = splitMap(createEncodedRefFixture());
    const schemaNames = Object.keys(pm.spec.components.schemas).sort();
    expect(schemaNames).toHaveLength(3);
    expect(schemaNames).toContain('分页请求DTO');
    expect(schemaNames).toContain('R«项目VO»');
    expect(schemaNames).toContain('内层«泛型»DTO');
    expect(pm.spec.components.schemas['孤立未引用«Schema»']).toBeUndefined();

    const { dts, parseDiagnostics } = await compileSpecToDts(pm.spec);
    expect(parseDiagnostics).toHaveLength(0);
    expect(dts).toContain('export interface paths');
    expect(dts).toContain('"/api/v1/ext/pm/project/v1/page"');
  });

  it('keeps active schemas referenced by properties.mapping.items.$ref and compiles', async () => {
    const fixture = {
      openapi: '3.1.0',
      info: { title: 'Apifox mapping property ref fixture', version: '1.0.0' },
      paths: {
        '/sw-pm/project/v1/page': {
          post: {
            operationId: 'pageProjectMappingItems',
            responses: {
              200: {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/DynamicMappingVO' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          DynamicMappingVO: {
            type: 'object',
            properties: {
              mapping: {
                type: 'array',
                items: { $ref: '#/components/schemas/MappedActiveSchema' },
              },
            },
          },
          MappedActiveSchema: {
            type: 'object',
            properties: { value: { type: 'string' } },
          },
          OrphanMappingSchema: { type: 'object' },
        },
      },
    };

    const { pm } = splitMap(fixture);
    expect(Object.keys(pm.spec.components.schemas).sort()).toEqual([
      'DynamicMappingVO',
      'MappedActiveSchema',
    ]);
    expect(pm.spec.components.schemas.OrphanMappingSchema).toBeUndefined();

    const { dts, parseDiagnostics } = await compileSpecToDts(pm.spec);
    expect(parseDiagnostics).toHaveLength(0);
    expect(dts).toContain('export interface paths');
    expect(dts).toContain('"/api/v1/ext/pm/project/v1/page"');
  });
});

describe('Apifox legacy OpenAPI -> openapi-typescript .d.ts compilation', () => {
  it('compiles all three cleaned specs into valid .d.ts via repo openapi-typescript', async () => {
    const { splits } = splitMap();
    const { openapiTS, astToString } = await loadOpenApiTypescript();

    for (const split of splits) {
      const ast = await openapiTS(split.spec, { alphabetize: true, silent: true });
      const dts = astToString(ast).replace(/\r\n/g, '\n').trimEnd();
      expect(dts.length).toBeGreaterThan(0);
      expect(dts).toContain('export interface paths');
      for (const pathKey of Object.keys(split.spec.paths)) {
        expect(dts).toContain(`"${pathKey}"`);
      }
      const sourceFile = ts.createSourceFile(
        `${split.name}.d.ts`,
        dts,
        ts.ScriptTarget.ESNext,
        true,
        ts.ScriptKind.TS
      );
      const parseDiagnostics = sourceFile.parseDiagnostics ?? [];
      expect(parseDiagnostics).toHaveLength(0);
    }
  });
});

describe('sync-legacy-openapi CLI, online export contract and runners', () => {
  it('fails clearly with setup guidance when --apifox lacks APIFOX_ACCESS_TOKEN and writes nothing', () => {
    const before = fs.existsSync(LEGACY_DIR)
      ? fs.readdirSync(LEGACY_DIR).sort()
      : null;
    const result = spawnSync(process.execPath, [SCRIPT_PATH, '--apifox'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: emptyEnvWithoutApifox(),
    });
    expect(result.status).toBe(1);
    const output = `${result.stdout}\n${result.stderr}`;
    expect(output).toContain('APIFOX_ACCESS_TOKEN');
    expect(output).toContain('export APIFOX_ACCESS_TOKEN');
    expect(output).toContain('--input-file');
    expect(output).toContain('绝不接入 CI');
    const after = fs.existsSync(LEGACY_DIR)
      ? fs.readdirSync(LEGACY_DIR).sort()
      : null;
    expect(after).toEqual(before);
  });

  it('supports offline --input-file --dry-run without token or disk writes', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-apifox-dry-'));
    try {
      const fixturePath = path.join(tempDir, 'fixture.json');
      fs.writeFileSync(fixturePath, JSON.stringify(createFixture()), 'utf8');
      const before = fs.existsSync(LEGACY_DIR)
        ? fs.readdirSync(LEGACY_DIR).sort()
        : null;
      const result = spawnSync(
        process.execPath,
        [SCRIPT_PATH, '--input-file', fixturePath, '--dry-run'],
        {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          env: emptyEnvWithoutApifox(),
        }
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('[dry-run]');
      expect(result.stdout).toContain('enterprise-pm.json');
      expect(result.stdout).toContain('enterprise-system-readonly.json');
      expect(result.stdout).toContain('enterprise-resource.json');
      expect(result.stdout).toContain('routes across');
      expect(result.stdout).toContain('校验通过');
      const after = fs.existsSync(LEGACY_DIR)
        ? fs.readdirSync(LEGACY_DIR).sort()
        : null;
      expect(after).toEqual(before);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('calls Apifox Open API export with the required headers/body and redacts token errors', async () => {
    const token = 'fixture-only-credential-value';
    let captured;
    const fakeFetch = async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({ data: createFixture() }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const doc = await exportOpenApiFromApifox({
      token,
      projectId: '9116383',
      apiBase: 'https://api.apifox.example/',
      fetchImpl: fakeFetch,
    });
    expect(doc.openapi).toBe('3.1.0');
    expect(captured.url).toBe(
      'https://api.apifox.example/v1/projects/9116383/export-openapi'
    );
    expect(captured.init.method).toBe('POST');
    expect(captured.init.headers.Authorization).toBe(`Bearer ${token}`);
    expect(captured.init.headers['X-Apifox-Api-Version']).toBe('2024-03-28');
    expect(JSON.parse(captured.init.body)).toEqual({
      scope: { type: 'ALL' },
      options: {
        includeApifoxExtensionProperties: false,
        addFoldersToTags: true,
      },
      oasVersion: '3.1',
      exportFormat: 'JSON',
    });

    const failingFetch = async () =>
      new Response(`upstream error echoed ${token}`, {
        status: 401,
        statusText: 'Unauthorized',
      });
    let caught;
    try {
      await exportOpenApiFromApifox({
        token,
        projectId: '9116383',
        apiBase: 'https://api.apifox.example',
        fetchImpl: failingFetch,
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(caught.message).toContain('HTTP 401');
    expect(caught.message).not.toContain(token);
    expect(caught.message).toContain('[REDACTED]');
  });

  it('writes deterministic split files offline and conditionally invokes type generation', async () => {
    const fixturePath = path.join(os.tmpdir(), `swhi-apifox-fixture-${process.pid}.json`);
    const tempOut = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-apifox-out-'));
    try {
      fs.writeFileSync(fixturePath, JSON.stringify(createFixture()), 'utf8');
      let generationCalls = 0;
      const logs = [];
      const result = await runSync({
        inputFile: fixturePath,
        outDir: tempOut,
        generateTypes: true,
        token: '',
        generateTypesRunner: () => {
          generationCalls += 1;
        },
        log: (line) => logs.push(line),
      });

      expect(result.wroteFiles).toBe(true);
      expect(result.generatedTypes).toBe(true);
      expect(result.dryRun).toBe(false);
      expect(generationCalls).toBe(1);
      expect(logs.join('\n')).not.toContain('APIFOX_ACCESS_TOKEN');

      const expected = splitMap();
      for (const split of expected.splits) {
        const written = fs.readFileSync(path.join(tempOut, split.fileName), 'utf8');
        expect(written).toBe(split.serialized);
      }

      const rerun = await runSync({
        inputFile: fixturePath,
        outDir: tempOut,
        generateTypes: false,
        token: '',
        generateTypesRunner: () => {
          generationCalls += 1;
        },
        log: () => {},
      });
      expect(rerun.generatedTypes).toBe(false);
      expect(generationCalls).toBe(1);
      for (const split of expected.splits) {
        const written = fs.readFileSync(path.join(tempOut, split.fileName), 'utf8');
        expect(written).toBe(split.serialized);
      }
    } finally {
      fs.rmSync(fixturePath, { force: true });
      fs.rmSync(tempOut, { recursive: true, force: true });
    }
  });

  it('parses CLI flags and rejects unknown arguments', () => {
    const parsed = parseArgs([
      '--input-file=some.json',
      '--dry-run',
      '--no-generate-types',
    ]);
    expect(parsed).toEqual({
      inputFile: 'some.json',
      inputFiles: ['some.json'],
      swaggerUrls: [],
      useApifox: false,
      dryRun: true,
      generateTypes: false,
      help: false,
    });
    expect(() => parseArgs(['--token', 'secret'])).toThrow(/未知参数/);
  });
});

describe('Apifox real project multi-module and 工程与项目建档 compatibility', () => {
  it('prefers curated 2. 工程与项目建档 metadata onto canonical /sw-pm upstream paths', async () => {
    const fixture = {
      openapi: '3.1.0',
      info: { title: '项目管理', version: '1.0.0' },
      paths: {
        '/sw-pm/project/v1/page': {
          post: {
            operationId: 'legacyPage',
            tags: ['项目。建立、修改、分页、详情、删除走父类地址。'],
            summary: '通用分页查询接口',
            requestBody: {
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/PageQueryBo' },
                },
              },
            },
            responses: {
              200: {
                description: 'OK',
                content: {
                  '*/*': {
                    schema: { $ref: '#/components/schemas/RPmProject' },
                  },
                },
              },
            },
          },
        },
        '/project/v1/page': {
          post: {
            tags: ['2. 工程与项目建档'],
            summary: '分页查询某工程下的项目列表',
            requestBody: {
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/PageQueryBo' },
                },
              },
            },
            responses: {
              200: {
                description: '',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/RPmProjectVo' },
                  },
                },
              },
            },
          },
        },
        '/engineering/v1/add': {
          post: {
            tags: ['2. 工程与项目建档'],
            summary: '建立工程',
            requestBody: {
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/PmEngineeringBo' },
                },
              },
            },
            responses: {
              200: {
                description: '',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/RPmEngineeringVo' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          PageQueryBo: {
            type: 'object',
            properties: { pageNum: { type: 'integer' } },
          },
          RPmProject: {
            type: 'object',
            properties: { legacy: { type: 'string' } },
          },
          RPmProjectVo: {
            type: 'object',
            properties: { data: { type: 'string' } },
          },
          PmEngineeringBo: { type: 'object' },
          RPmEngineeringVo: { type: 'object' },
        },
      },
    };

    const { pm } = splitMap(fixture);
    expect(Object.keys(pm.spec.paths)).toEqual([
      '/api/v1/ext/pm/engineering/v1/add',
      '/api/v1/ext/pm/project/v1/page',
    ]);
    const pagePath = pm.spec.paths['/api/v1/ext/pm/project/v1/page'];
    expect(pagePath['x-swhi-upstream-path']).toBe('/sw-pm/project/v1/page');
    expect(pagePath.post['x-swhi-upstream-path']).toBe('/sw-pm/project/v1/page');
    expect(pagePath.post.summary).toBe('分页查询某工程下的项目列表');
    expect(pagePath.post.tags).toEqual(['2. 工程与项目建档']);
    expect(Object.keys(pm.spec.components.schemas).sort()).toEqual([
      'PageQueryBo',
      'PmEngineeringBo',
      'RPmEngineeringVo',
      'RPmProjectVo',
    ]);
    expect(pm.spec.components.schemas.RPmProject).toBeUndefined();
    expect(pm.stats.includedOperations).toBe(2);
    expect(pm.stats.skippedReasons['rewritten-path-collision']).toBe(1);

    const { dts, parseDiagnostics } = await compileSpecToDts(pm.spec);
    expect(parseDiagnostics).toHaveLength(0);
    expect(dts).toContain('"/api/v1/ext/pm/project/v1/page"');
    expect(dts).toContain('"/api/v1/ext/pm/engineering/v1/add"');
  });

  it('discovers multi-module Apifox exports and merges each module into its split', async () => {
    const token = 'fixture-only-module-token';
    const emptyDoc = {
      openapi: '3.1.0',
      info: { title: '默认模块', version: '1.0.0' },
      paths: {},
      components: { schemas: {} },
    };
    const pmDoc = {
      openapi: '3.1.0',
      info: { title: '项目管理', version: '1.0.0' },
      paths: {
        '/project/v1/page': {
          post: {
            tags: ['2. 工程与项目建档'],
            summary: '分页查询某工程下的项目列表',
            responses: {
              200: {
                description: '',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/PmProjectVo' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          PmProjectVo: {
            type: 'object',
            properties: { id: { type: 'integer', format: 'int64' } },
          },
        },
      },
    };
    const systemDoc = {
      openapi: '3.1.0',
      info: { title: '系统模块', version: '1.0.0' },
      paths: {
        '/system/dict/type': {
          get: {
            operationId: 'listDictType',
            responses: {
              200: {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/SystemDictType' },
                  },
                },
              },
            },
          },
          post: {
            operationId: 'createDictType',
            responses: { 200: { description: 'OK' } },
          },
        },
      },
      components: {
        schemas: {
          SystemDictType: {
            type: 'object',
            properties: { id: { type: 'integer', format: 'int64' } },
          },
        },
      },
    };
    const docsById = {
      9002590: emptyDoc,
      9003651: pmDoc,
      9054857: systemDoc,
    };
    const moduleList = [
      { id: 9003651, name: '项目管理', type: 'MODULE' },
      { id: 9002590, name: '默认模块', type: 'DEFAULT' },
      { id: 9054857, name: '系统模块', type: 'MODULE' },
    ];
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/api/v1/projects/9116383/modules')) {
        return new Response(JSON.stringify({ success: true, data: moduleList }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/projects/9116383/export-openapi')) {
        const body = JSON.parse(init.body);
        return new Response(JSON.stringify(docsById[body.moduleId]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    };

    const exported = await exportOpenApiModulesFromApifox({
      token,
      projectId: '9116383',
      apiBase: 'https://api.apifox.example',
      fetchImpl: fakeFetch,
    });
    expect(exported.map((entry) => entry.id)).toEqual([9002590, 9003651, 9054857]);
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].url).toBe(
      'https://api.apifox.example/api/v1/projects/9116383/modules'
    );
    const exportBodies = calls
      .filter((call) => call.url.endsWith('/export-openapi'))
      .map((call) => JSON.parse(call.init.body));
    expect(exportBodies.map((body) => body.moduleId)).toEqual([
      9002590, 9003651, 9054857,
    ]);
    expect(exportBodies.every((body) => body.scope.type === 'ALL')).toBe(true);
    expect(
      calls.every((call) => call.init.headers.Authorization === `Bearer ${token}`)
    ).toBe(true);

    const logs = [];
    const result = await runSync({
      useApifox: true,
      token,
      projectId: '9116383',
      apiBase: 'https://api.apifox.example',
      fetchImpl: fakeFetch,
      dryRun: true,
      log: (line) => logs.push(line),
    });
    const pm = result.splits.find((split) => split.fileName === 'enterprise-pm.json');
    const system = result.splits.find(
      (split) => split.fileName === 'enterprise-system-readonly.json'
    );
    expect(Object.keys(pm.spec.paths)).toEqual([
      '/api/v1/ext/pm/project/v1/page',
    ]);
    expect(pm.spec.paths['/api/v1/ext/pm/project/v1/page'].post.tags).toEqual([
      '2. 工程与项目建档',
    ]);
    expect(pm.spec.components.schemas.PmProjectVo.properties.id.type).toBe('string');
    expect(Object.keys(system.spec.paths)).toEqual([
      '/api/v1/ext/system/dict/type',
    ]);
    expect(system.spec.paths['/api/v1/ext/system/dict/type'].get).toBeDefined();
    expect(system.spec.paths['/api/v1/ext/system/dict/type'].post).toBeUndefined();
    expect(logs.join('\n')).toContain('apifox-online:3 modules');
    expect(logs.join('\n')).not.toContain(token);
  });

  it('falls back to single-document export when module listing is unavailable', async () => {
    const token = 'fixture-only-fallback-token';
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, init });
      if (url.includes('/api/v1/projects/')) {
        return new Response('<html>not an api response</html>', { status: 200 });
      }
      return new Response(JSON.stringify({ data: createFixture() }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const exported = await exportOpenApiModulesFromApifox({
      token,
      projectId: '9116383',
      apiBase: 'https://api.apifox.example',
      fetchImpl: fakeFetch,
    });
    expect(exported).toHaveLength(1);
    expect(exported[0].id).toBeNull();
    expect(exported[0].doc.openapi).toBe('3.1.0');
    expect(calls).toHaveLength(2);
  });

  it('rejects conflicting same-name component definitions across modules', () => {
    const makeDoc = (fileName, schema) => ({
      openapi: '3.1.0',
      info: { title: fileName, version: '1.0.0' },
      paths: {
        [`/sw-pm/${fileName}`]: {
          post: {
            responses: {
              200: {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/Shared' },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: { Shared: schema } },
    });
    expect(() =>
      buildSplitSpecsFromModules([
        {
          id: 1,
          name: '模块甲',
          doc: makeDoc('a', {
            type: 'object',
            properties: { a: { type: 'string' } },
          }),
        },
        {
          id: 2,
          name: '模块乙',
          doc: makeDoc('b', {
            type: 'object',
            properties: { b: { type: 'string' } },
          }),
        },
      ])
    ).toThrow(/组件冲突/);
  });
});

function makePmDoc() {
  return {
    openapi: '3.0.3',
    info: { title: 'sw-pm', version: '1.0.0' },
    paths: {
      '/sw-pm/project/v1/page': {
        post: {
          operationId: 'pageProject',
          summary: '分页查询项目',
          responses: {
            200: {
              description: 'ok',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      id: { type: 'integer', format: 'int64' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}

function makeSystemDoc() {
  return {
    openapi: '3.0.3',
    info: { title: 'system', version: '1.0.0' },
    paths: {
      '/system/dict/data/type/{dictType}': {
        get: {
          operationId: 'getDictByType',
          summary: '按字典类型查询',
          parameters: [
            { name: 'dictType', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: { 200: { description: 'ok' } },
        },
      },
      '/system/role/list': {
        get: {
          operationId: 'listRoles',
          responses: { 200: { description: 'forbidden' } },
        },
      },
    },
  };
}

function makeResourceDoc() {
  return {
    openapi: '3.0.3',
    info: { title: 'resource', version: '1.0.0' },
    paths: {
      '/resource/oss/listByIds/{ossIds}': {
        get: {
          operationId: 'listOssByIds',
          parameters: [
            { name: 'ossIds', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: { 200: { description: 'ok' } },
        },
      },
    },
  };
}

describe('sync-legacy-openapi multi-source support', () => {
  it('parses repeated --swagger-url, --input-file, and --apifox flags', () => {
    const opts = parseArgs([
      '--swagger-url',
      'https://gw.example.com/sw-pm/v3/api-docs',
      '--swagger-url=https://gw.example.com/system/v3/api-docs',
      '--dry-run',
      '--no-generate',
    ]);
    expect(opts.swaggerUrls).toEqual([
      'https://gw.example.com/sw-pm/v3/api-docs',
      'https://gw.example.com/system/v3/api-docs',
    ]);
    expect(opts.dryRun).toBe(true);
    expect(opts.generateTypes).toBe(false);
    expect(opts.useApifox).toBe(false);
  });

  it('expands SpringDoc swagger-config and merges specs across all three legacy splits', async () => {
    const requested = [];
    const fetchImpl = async (url, init) => {
      requested.push({ url, auth: init?.headers?.Authorization ?? null });
      if (url === 'https://gw.example.com/v3/api-docs/swagger-config') {
        return new Response(
          JSON.stringify({
            urls: [
              { name: 'sw-pm', url: '/sw-pm/v3/api-docs' },
              { name: 'system', url: '/system/v3/api-docs' },
              { name: 'resource', url: '/resource/v3/api-docs' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://gw.example.com/sw-pm/v3/api-docs') {
        return new Response(JSON.stringify(makePmDoc()), { status: 200 });
      }
      if (url === 'https://gw.example.com/system/v3/api-docs') {
        return new Response(JSON.stringify(makeSystemDoc()), { status: 200 });
      }
      if (url === 'https://gw.example.com/resource/v3/api-docs') {
        return new Response(JSON.stringify(makeResourceDoc()), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const logs = [];
    const result = await runSync({
      swaggerUrls: ['https://gw.example.com/v3/api-docs/swagger-config'],
      swaggerBearerToken: 'super-secret-swagger-token',
      dryRun: true,
      fetchImpl,
      log: (line) => logs.push(line),
    });

    expect(requested.map((r) => r.url)).toEqual([
      'https://gw.example.com/v3/api-docs/swagger-config',
      'https://gw.example.com/sw-pm/v3/api-docs',
      'https://gw.example.com/system/v3/api-docs',
      'https://gw.example.com/resource/v3/api-docs',
    ]);
    expect(requested.every((r) => r.auth === 'Bearer super-secret-swagger-token')).toBe(true);
    expect(result.splits[0].stats.includedOperations).toBe(1);
    expect(result.splits[0].stats.int64Converted).toBe(1);
    expect(result.splits[1].stats.includedOperations).toBe(1); // /system/role/list excluded
    expect(result.splits[2].stats.includedOperations).toBe(1);
    expect(logs.join('\n')).not.toContain('super-secret-swagger-token');
  });

  it('rejects Swagger 2.0 with a clear upgrade hint and redacts credentials on HTTP errors', async () => {
    await expect(
      fetchOpenApiFromSwaggerUrls({
        urls: ['https://gw.example.com/v2/api-docs'],
        fetchImpl: async () =>
          new Response(JSON.stringify({ swagger: '2.0', paths: {} }), { status: 200 }),
      })
    ).rejects.toThrow(/Swagger 2\.0/);

    await expect(
      fetchOpenApiFromSwaggerUrls({
        urls: ['https://gw.example.com/v3/api-docs'],
        authHeader: 'Bearer top-secret-xyz',
        fetchImpl: async () =>
          new Response('unauthorized token: Bearer top-secret-xyz', { status: 401 }),
      })
    ).rejects.toThrow(/\[REDACTED\]/);
  });

  it('supports multiple offline --input-file specs and merges them into splits', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-legacy-sync-'));
    try {
      const pmFile = path.join(tmpDir, 'pm.json');
      const sysFile = path.join(tmpDir, 'sys.json');
      fs.writeFileSync(pmFile, JSON.stringify(makePmDoc()), 'utf8');
      fs.writeFileSync(sysFile, JSON.stringify(makeSystemDoc()), 'utf8');

      const result = await runSync({
        inputFiles: [pmFile, sysFile],
        dryRun: true,
        log: () => {},
      });
      expect(result.splits[0].stats.includedOperations).toBe(1);
      expect(result.splits[1].stats.includedOperations).toBe(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails with clear guidance when no source is configured in auto mode', async () => {
    await expect(
      runSync({
        defaultSource: 'auto',
        envSwaggerUrls: '',
        log: () => {},
      })
    ).rejects.toThrow(/--swagger-url/);
  });
});
