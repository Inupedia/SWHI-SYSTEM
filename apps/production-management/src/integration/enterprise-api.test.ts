import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRuoYiCondition } from '@swhi/api-client/legacy'
import {
  clearProductionCsrfToken,
  productionApiClient,
  ProductionApiError,
} from './production-api'
import {
  enterpriseApi,
  setEnterpriseUnauthorizedHandler,
} from './enterprise-api'
import { useSystemHostStatus } from './host-status'
import {
  ENTERPRISE_DICT_TYPES,
  mapDeptAndUserTreeVos,
  mapDictDataVosToOptions,
  mapEngineeringFormToBo,
  mapEngineeringVoToRecord,
  mapEnterpriseProjectToDomainView,
  mapProjectFormToBo,
  mapProjectVoToRecord,
  mapSysOssUploadVoToAttachment,
  mapSysOssVoToAttachment,
  mapSysUserVosToOptions,
  collectEnterpriseOssIds,
  isEnterpriseOssId,
  joinOssIdList,
  parseOssIdList,
  toIdString,
} from '@/services/enterprise-archiving'
import { mockDatabase } from '@/services/production'
import { updateProjectBasics } from '@/services/projects'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'

const SNOWFLAKE_ENG_ID = '1890123456789012347'
const SNOWFLAKE_PROJ_ID = '1890123456789012349'
const SNOWFLAKE_CHIEF_ID = '1890123456789012351'
const SNOWFLAKE_DEPT_ID = '1890123456789012355'
const SNOWFLAKE_OSS_1 = '1890123456789012361'
const SNOWFLAKE_OSS_2 = '1890123456789012363'

describe('Phase 1 enterprise integration: archiving, system readonly, OSS, and resilience', () => {
  beforeEach(() => {
    useEnterpriseArchiving.getState().reset()
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      runtimeState: 'active',
      userSummary: null,
    })
    productionApiClient.csrf.set('csrf-enterprise-initial-token')
    setEnterpriseUnauthorizedHandler(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    clearProductionCsrfToken()
    setEnterpriseUnauthorizedHandler(null)
    useEnterpriseArchiving.getState().reset()
    useSystemHostStatus.setState({
      hosted: false,
      connected: false,
      businessAuth: 'idle',
      runtimeState: 'active',
      userSummary: null,
    })
  })

  it('1) executes engineering & project page/details/add/update with lossless 19-digit Snowflake string IDs', async () => {
    const calls: Array<{ path: string; method: string; csrf: string | null; body: unknown }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const url = new URL(req.url, 'http://localhost')
      const rawBody = await req.text()
      const parsedBody = rawBody ? JSON.parse(rawBody) : null
      calls.push({
        path: url.pathname,
        method: req.method,
        csrf: req.headers.get('x-csrf-token'),
        body: parsedBody,
      })

      const json = (payload: unknown) =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })

      switch (url.pathname) {
        case '/api/v1/ext/pm/engineering/v1/page':
          return json({
            code: 200,
            msg: '查询成功',
            current: 1,
            size: 10,
            total: 1,
            rows: [
              {
                id: SNOWFLAKE_ENG_ID,
                engineeringCode: 'GC-2026-0088',
                engineeringName: '富春江梯级防洪枢纽工程',
                engineeringType: '01',
                engineeringTypeName: '水库工程',
                engineeringGrade: 'Ⅱ等',
                engineeringScale: '大(2)型',
                constructionNature: '新建',
                location: '浙江省杭州市',
                ownerName: '浙江省水利厅',
                ossId: `${SNOWFLAKE_OSS_1},${SNOWFLAKE_OSS_2}`,
                projectCount: '1',
              },
            ],
          })
        case '/api/v1/ext/pm/engineering/v1/details':
          return json({
            code: 200,
            msg: '操作成功',
            data: {
              id: SNOWFLAKE_ENG_ID,
              engineeringCode: 'GC-2026-0088',
              engineeringName: '富春江梯级防洪枢纽工程',
              engineeringType: '01',
              ossId: SNOWFLAKE_OSS_1,
            },
          })
        case '/api/v1/ext/pm/engineering/v1/add':
        case '/api/v1/ext/pm/engineering/v1/update':
          return json({
            code: 200,
            msg: '操作成功',
            data: {
              id: SNOWFLAKE_ENG_ID,
              engineeringCode: 'GC-2026-0088',
              engineeringName: (parsedBody as { engineeringName?: string })?.engineeringName,
              engineeringType: '01',
              ossId: (parsedBody as { ossId?: string })?.ossId,
            },
          })
        case '/api/v1/ext/pm/project/v1/page':
          return json({
            code: 200,
            msg: '查询成功',
            current: 1,
            size: 10,
            total: 1,
            rows: [
              {
                id: SNOWFLAKE_PROJ_ID,
                engineeringId: SNOWFLAKE_ENG_ID,
                engineeringCode: 'GC-2026-0088',
                engineeringName: '富春江梯级防洪枢纽工程',
                projectCode: 'XM-2026-0088',
                projectName: '富春江梯级防洪可行性研究',
                chiefUserId: SNOWFLAKE_CHIEF_ID,
                chiefUserName: '陈文远',
                constructionStage: '可行性研究',
                contractNo: 'HT-2026-0088',
                contractAmount: '1280.50',
                ossId: SNOWFLAKE_OSS_1,
              },
            ],
          })
        case '/api/v1/ext/pm/project/v1/details':
          return json({
            code: 200,
            msg: '操作成功',
            data: {
              id: SNOWFLAKE_PROJ_ID,
              engineeringId: SNOWFLAKE_ENG_ID,
              chiefUserId: SNOWFLAKE_CHIEF_ID,
              projectCode: 'XM-2026-0088',
              projectName: '富春江梯级防洪可行性研究',
              constructionStage: '可行性研究',
              ossId: SNOWFLAKE_OSS_1,
            },
          })
        case '/api/v1/ext/pm/project/v1/add':
        case '/api/v1/ext/pm/project/v1/update':
          return json({
            code: 200,
            msg: '操作成功',
            data: {
              id: SNOWFLAKE_PROJ_ID,
              engineeringId: SNOWFLAKE_ENG_ID,
              chiefUserId: SNOWFLAKE_CHIEF_ID,
              projectCode: 'XM-2026-0088',
              projectName: (parsedBody as { projectName?: string })?.projectName,
              constructionStage: '初步设计',
              ossId: (parsedBody as { ossId?: string })?.ossId,
            },
          })
        default:
          return new Response('Not found', { status: 404 })
      }
    })

    // Confirm test IDs genuinely exceed IEEE-754 MAX_SAFE_INTEGER
    expect(String(Number(SNOWFLAKE_ENG_ID))).not.toBe(SNOWFLAKE_ENG_ID)
    expect(String(Number(SNOWFLAKE_PROJ_ID))).not.toBe(SNOWFLAKE_PROJ_ID)

    const engPage = await enterpriseApi.pm.engineering.page({ pageNum: 1, pageSize: 10 })
    expect(engPage.total).toBe(1)
    expect(engPage.rows[0]?.id).toBe(SNOWFLAKE_ENG_ID)
    expect(parseOssIdList(engPage.rows[0]?.ossId)).toEqual([SNOWFLAKE_OSS_1, SNOWFLAKE_OSS_2])

    const engDetail = await enterpriseApi.pm.engineering.details({
      conditions: [createRuoYiCondition('id', 'eq', SNOWFLAKE_ENG_ID)],
    })
    expect(engDetail?.id).toBe(SNOWFLAKE_ENG_ID)

    const engAdded = await enterpriseApi.pm.engineering.add({
      engineeringName: '新建工程测试',
      engineeringType: '01',
      ossId: SNOWFLAKE_OSS_1,
    })
    expect(engAdded?.id).toBe(SNOWFLAKE_ENG_ID)

    const engUpdated = await enterpriseApi.pm.engineering.update({
      id: SNOWFLAKE_ENG_ID,
      engineeringName: '更新工程测试',
      engineeringType: '01',
    })
    expect(engUpdated?.id).toBe(SNOWFLAKE_ENG_ID)

    const projPage = await enterpriseApi.pm.project.page({ pageNum: 1, pageSize: 10 })
    expect(projPage.rows[0]?.id).toBe(SNOWFLAKE_PROJ_ID)
    expect(projPage.rows[0]?.engineeringId).toBe(SNOWFLAKE_ENG_ID)
    expect(projPage.rows[0]?.chiefUserId).toBe(SNOWFLAKE_CHIEF_ID)

    const domainMapped = mapEnterpriseProjectToDomainView(projPage.rows[0]!)
    expect(domainMapped.project.id).toBe(SNOWFLAKE_PROJ_ID)
    expect(domainMapped.project.engineeringId).toBe(SNOWFLAKE_ENG_ID)
    expect(domainMapped.project.leadId).toBe(SNOWFLAKE_CHIEF_ID)
    expect(domainMapped.project.ossId).toBe(SNOWFLAKE_OSS_1)

    const projDetail = await enterpriseApi.pm.project.details({
      conditions: [createRuoYiCondition('id', 'eq', SNOWFLAKE_PROJ_ID)],
    })
    expect(projDetail?.id).toBe(SNOWFLAKE_PROJ_ID)

    const projAdded = await enterpriseApi.pm.project.add({
      engineeringId: SNOWFLAKE_ENG_ID,
      chiefUserId: SNOWFLAKE_CHIEF_ID,
      projectName: '新建项目测试',
      constructionStage: '初步设计',
      ossId: SNOWFLAKE_OSS_1,
    })
    expect(projAdded?.id).toBe(SNOWFLAKE_PROJ_ID)

    const projUpdated = await enterpriseApi.pm.project.update({
      id: SNOWFLAKE_PROJ_ID,
      engineeringId: SNOWFLAKE_ENG_ID,
      chiefUserId: SNOWFLAKE_CHIEF_ID,
      projectName: '更新项目测试',
      constructionStage: '初步设计',
    })
    expect(projUpdated?.id).toBe(SNOWFLAKE_PROJ_ID)

    expect(calls.every((c) => c.method === 'POST' && c.csrf === 'csrf-enterprise-initial-token')).toBe(true)

    const createdEngineering = await useEnterpriseArchiving.getState().createEngineering({
      engineeringName: '带附件新建工程',
      engineeringType: '01',
      ossIds: [SNOWFLAKE_OSS_1, SNOWFLAKE_OSS_2],
    })
    expect(createdEngineering.ossIds).toEqual([SNOWFLAKE_OSS_1, SNOWFLAKE_OSS_2])
    expect(calls.find((c) => c.path === '/api/v1/ext/pm/engineering/v1/add' && (c.body as { engineeringName?: string })?.engineeringName === '带附件新建工程')?.body).toMatchObject({
      ossId: `${SNOWFLAKE_OSS_1},${SNOWFLAKE_OSS_2}`,
    })

    const createdProject = await useEnterpriseArchiving.getState().createProject({
      engineeringId: SNOWFLAKE_ENG_ID,
      projectName: '带附件新建项目',
      chiefUserId: SNOWFLAKE_CHIEF_ID,
      constructionStage: '初步设计',
      ossIds: [SNOWFLAKE_OSS_1],
    })
    expect(createdProject.ossIds).toEqual([SNOWFLAKE_OSS_1])
    expect(calls.find((c) => c.path === '/api/v1/ext/pm/project/v1/add' && (c.body as { projectName?: string })?.projectName === '带附件新建项目')?.body).toMatchObject({
      ossId: SNOWFLAKE_OSS_1,
    })
  })

  it('2) reads enterprise-system dictionaries, user list, and dept/user tree strictly via GET', async () => {
    const requests: Array<{ path: string; search: string; method: string; csrf: string | null }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const url = new URL(req.url, 'http://localhost')
      requests.push({
        path: url.pathname,
        search: url.search,
        method: req.method,
        csrf: req.headers.get('x-csrf-token'),
      })

      if (url.pathname.startsWith('/api/v1/ext/system/dict/data/type/')) {
        const dictType = decodeURIComponent(url.pathname.split('/').pop() ?? '')
        return new Response(
          JSON.stringify({
            code: 200,
            msg: 'ok',
            data: [
              {
                dictCode: '1890123456789012391',
                dictType,
                dictLabel: dictType === ENTERPRISE_DICT_TYPES.specialty ? '水工结构' : '可行性研究',
                dictValue: dictType === ENTERPRISE_DICT_TYPES.specialty ? 'hydro' : 'feasibility',
                dictSort: 1,
                isDefault: 'Y',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.pathname === '/api/v1/ext/system/user/list') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: 'ok',
            current: 1,
            size: 200,
            total: 1,
            rows: [
              {
                userId: SNOWFLAKE_CHIEF_ID,
                userName: 'chenwy',
                nickName: '陈文远',
                deptId: SNOWFLAKE_DEPT_ID,
                deptName: '水利设计一院',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.pathname === '/api/v1/ext/system/dept/getDeptAndUserTree') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: 'ok',
            data: [
              {
                deptId: SNOWFLAKE_DEPT_ID,
                parentId: '0',
                deptName: '水利设计一院',
                deptCode: 'D01',
                userVos: [{ userId: SNOWFLAKE_CHIEF_ID, userName: 'chenwy', nickName: '陈文远' }],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return new Response('Not found', { status: 404 })
    })

    const specialtyDict = await enterpriseApi.system.dict.dataTypeByDictType({
      dictType: ENTERPRISE_DICT_TYPES.specialty,
    })
    expect(specialtyDict[0]?.dictCode).toBe('1890123456789012391')
    expect(specialtyDict[0]?.dictLabel).toBe('水工结构')

    const userPage = await enterpriseApi.system.user.list({
      pageQuery: { pageNum: 1, pageSize: 50 },
      user: { deptId: SNOWFLAKE_DEPT_ID, nickName: '', phonenumber: '', userName: '' },
    })
    expect(userPage.rows[0]?.userId).toBe(SNOWFLAKE_CHIEF_ID)

    const tree = await enterpriseApi.system.dept.getDeptAndUserTree()
    expect(tree[0]?.deptId).toBe(SNOWFLAKE_DEPT_ID)
    expect(tree[0]?.userVos?.[0]?.userId).toBe(SNOWFLAKE_CHIEF_ID)

    // Hydrate store from live enterprise-system endpoints
    await useEnterpriseArchiving.getState().loadSystemReferenceData(true)
    const store = useEnterpriseArchiving.getState()
    expect(store.referenceSource).toBe('enterprise')
    expect(store.users[0]?.userId).toBe(SNOWFLAKE_CHIEF_ID)
    expect(store.deptUserTree[0]?.deptId).toBe(SNOWFLAKE_DEPT_ID)
    expect(store.dictionaries[ENTERPRISE_DICT_TYPES.specialty]?.[0]?.label).toBe('水工结构')

    expect(requests.every((r) => r.method === 'GET' && r.csrf === null)).toBe(true)
    expect(requests[1]?.search).toContain(`deptId=${SNOWFLAKE_DEPT_ID}`)
  })

  it('3) uploads OSS attachments via FormData with X-CSRF-Token (preserving multipart boundary), lists by ossIds, and downloads', async () => {
    const captured: Array<{
      path: string
      method: string
      csrf: string | null
      contentType: string | null
      uploadedName?: string
    }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const url = new URL(req.url, 'http://localhost')
      let uploadedName: string | undefined
      if (req.method === 'POST') {
        const form = await req.formData()
        const entry = form.get('file')
        if (entry && typeof entry !== 'string') {
          uploadedName = entry.name
        }
      }
      captured.push({
        path: url.pathname,
        method: req.method,
        csrf: req.headers.get('x-csrf-token'),
        contentType: req.headers.get('content-type'),
        uploadedName,
      })

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '上传成功',
            data: {
              ossId: SNOWFLAKE_OSS_1,
              fileName: '2026/feasibility-approval.pdf',
              fileSize: '4096',
              url: 'https://oss.internal/feasibility-approval.pdf',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.pathname === `/api/v1/ext/resource/oss/listByIds/${SNOWFLAKE_OSS_1},${SNOWFLAKE_OSS_2}`) {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '查询成功',
            data: [
              {
                ossId: SNOWFLAKE_OSS_1,
                originalName: '可行性研究批复.pdf',
                fileName: '2026/feasibility-approval.pdf',
                fileSuffix: '.pdf',
                fileSize: '4096',
                createByName: '陈文远',
              },
              {
                ossId: SNOWFLAKE_OSS_2,
                originalName: '委托设计任务书.docx',
                fileName: '2026/commission.docx',
                fileSuffix: '.docx',
                fileSize: '8192',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.pathname === `/api/v1/ext/resource/oss/download/${SNOWFLAKE_OSS_1}`) {
        return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
          status: 200,
          headers: { 'content-type': 'application/pdf' },
        })
      }

      return new Response('Not found', { status: 404 })
    })

    const uploadPayload = new Blob(['%PDF-1.7 approval'], { type: 'application/pdf' })
    const uploaded = await enterpriseApi.resource.uploadFile(uploadPayload, '可行性研究批复.pdf')
    expect(uploaded?.ossId).toBe(SNOWFLAKE_OSS_1)
    expect(captured[0]?.csrf).toBe('csrf-enterprise-initial-token')
    expect(captured[0]?.contentType).toMatch(/^multipart\/form-data;\s*boundary=/i)
    expect(captured[0]?.contentType).not.toContain('application/json')
    expect(captured[0]?.uploadedName).toBe('可行性研究批复.pdf')

    const metadata = await enterpriseApi.resource.oss.listByIds({
      ossIds: [SNOWFLAKE_OSS_1, SNOWFLAKE_OSS_2],
    })
    expect(metadata.map((m) => m.ossId)).toEqual([SNOWFLAKE_OSS_1, SNOWFLAKE_OSS_2])
    expect(metadata[0]?.originalName).toBe('可行性研究批复.pdf')

    const blob = await enterpriseApi.resource.oss.downloadByOssId({ ossId: SNOWFLAKE_OSS_1 })
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBe(4)
    expect(enterpriseApi.resource.getDownloadUrl(SNOWFLAKE_OSS_1)).toBe(
      `/api/v1/ext/resource/oss/download/${SNOWFLAKE_OSS_1}`,
    )
  })

  it('4) handles 401 single-flight re-auth, 423 lock-screen prompt, and 503 UPSTREAM_NOT_CONFIGURED graceful degradation', async () => {
    let requestCounter = 0
    const uploadCsrfs: Array<string | null> = []

    const reauthSpy = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15))
      productionApiClient.csrf.set('csrf-enterprise-refreshed-token')
      return true
    })
    setEnterpriseUnauthorizedHandler(reauthSpy)

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const url = new URL(req.url, 'http://localhost')
      requestCounter += 1

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        uploadCsrfs.push(req.headers.get('x-csrf-token'))
      }

      // First two concurrent calls return 401 -> single-flight re-auth triggers once and retries both
      if (requestCounter <= 2) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_UNAUTHORIZED',
              message: 'Enterprise upstream token expired',
              upstreamCode: 401,
            },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.pathname === '/api/v1/ext/pm/engineering/v1/page') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: 'ok',
            current: 1,
            size: 10,
            total: 1,
            rows: [{ id: SNOWFLAKE_ENG_ID, engineeringCode: 'GC-01', engineeringName: '续期后成功工程' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: 'ok',
            data: { ossId: SNOWFLAKE_OSS_1, fileName: 'after-reauth.pdf' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return new Response('Not found', { status: 404 })
    })

    const [engRes, uploadRes] = await Promise.all([
      enterpriseApi.pm.engineering.page({ pageNum: 1, pageSize: 10 }),
      enterpriseApi.resource.uploadFile(
        new Blob(['pdf'], { type: 'application/pdf' }),
        'after-reauth.pdf',
      ),
    ])

    expect(reauthSpy).toHaveBeenCalledTimes(1)
    expect(engRes.rows[0]?.engineeringName).toBe('续期后成功工程')
    expect(uploadRes?.ossId).toBe(SNOWFLAKE_OSS_1)
    expect(uploadCsrfs).toEqual([
      'csrf-enterprise-initial-token',
      'csrf-enterprise-refreshed-token',
    ])

    // 423 lock-screen rejection: store surfaces locked status cue and NEVER silently falls back to mock
    vi.restoreAllMocks()
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'SESSION_LOCKED', message: 'Platform session is locked' },
        }),
        { status: 423, headers: { 'content-type': 'application/json' } },
      ),
    )

    await useEnterpriseArchiving.getState().loadEngineerings({ page: 1 })
    const lockedState = useEnterpriseArchiving.getState()
    expect(lockedState.statusKind).toBe('locked')
    expect(lockedState.statusMessage).toContain('锁屏')
    expect(lockedState.engineerings).toEqual([])

    // Also verify direct API error shape for 423
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'SESSION_LOCKED', message: 'Platform session is locked' },
        }),
        { status: 423, headers: { 'content-type': 'application/json' } },
      ),
    )
    let lockedCaught: unknown
    try {
      await enterpriseApi.pm.project.details({
        conditions: [createRuoYiCondition('id', 'eq', SNOWFLAKE_PROJ_ID)],
      })
    } catch (err) {
      lockedCaught = err
    }
    expect(lockedCaught).toBeInstanceOf(ProductionApiError)
    expect((lockedCaught as ProductionApiError).status).toBe(423)

    // 503 UPSTREAM_NOT_CONFIGURED -> graceful degradation to fallback mode with clear cue (no blank screen)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'UPSTREAM_NOT_CONFIGURED',
            message: 'Enterprise upstream gateway is not configured for this service',
          },
        }),
        { status: 503, headers: { 'content-type': 'application/json' } },
      ),
    )

    await useEnterpriseArchiving.getState().loadEngineerings({ page: 1 })
    const degradedState = useEnterpriseArchiving.getState()
    expect(degradedState.mode).toBe('fallback')
    expect(degradedState.statusKind).toBe('unavailable')
    expect(degradedState.statusMessage).toContain('降级')
    expect(degradedState.engineerings.length).toBeGreaterThan(0)

    // 409 ENTERPRISE_AUTH_NOT_ENABLED -> also degrades gracefully
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'ENTERPRISE_AUTH_NOT_ENABLED',
            message: 'Enterprise authentication provider is not enabled',
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      ),
    )

    await useEnterpriseArchiving.getState().loadProjects({ engineeringId: degradedState.engineerings[0]!.id, page: 1 })
    const nonEnterpriseState = useEnterpriseArchiving.getState()
    expect(nonEnterpriseState.mode).toBe('fallback')
    expect(nonEnterpriseState.statusKind).toBe('unavailable')
    expect(nonEnterpriseState.projects.length).toBeGreaterThan(0)

    // P2: Opening engineering/project detail while mode === 'fallback' (even in hosted/authenticated mode)
    // must resolve directly from local fallback records with ZERO network fetch calls.
    const fallbackEngId = degradedState.engineerings[0]!.id
    const fallbackProjId = nonEnterpriseState.projects[0]!.id
    expect(fallbackEngId.startsWith('mock-eng-')).toBe(true)

    vi.restoreAllMocks()
    const detailFetchSpy = vi.spyOn(globalThis, 'fetch')
    const localEngDetail = await useEnterpriseArchiving.getState().loadEngineeringDetail(fallbackEngId)
    const localProjDetail = await useEnterpriseArchiving.getState().loadProjectDetail(fallbackProjId)
    expect(detailFetchSpy).not.toHaveBeenCalled()
    expect(localEngDetail?.id).toBe(fallbackEngId)
    expect(localProjDetail?.id).toBe(fallbackProjId)
    expect(useEnterpriseArchiving.getState().selectedEngineering?.id).toBe(fallbackEngId)
    expect(useEnterpriseArchiving.getState().selectedProject?.id).toBe(fallbackProjId)
  })

  it('5) drives useEnterpriseArchiving store create/read/update, attachment resolution, and enterprise-backed updateProjectBasics sync', async () => {
    const sentPaths: string[] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const url = new URL(req.url, 'http://localhost')
      const bodyText = req.method === 'POST' ? await req.text() : ''
      const body = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : null
      sentPaths.push(url.pathname)

      const json = (payload: unknown) =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })

      if (url.pathname === '/api/v1/ext/pm/engineering/v1/add') {
        return json({
          code: 200,
          msg: 'ok',
          data: {
            id: SNOWFLAKE_ENG_ID,
            engineeringCode: 'GC-2026-0101',
            engineeringName: body?.engineeringName,
            engineeringType: '01',
            ossId: SNOWFLAKE_OSS_1,
          },
        })
      }
      if (url.pathname === '/api/v1/ext/pm/project/v1/add') {
        return json({
          code: 200,
          msg: 'ok',
          data: {
            id: SNOWFLAKE_PROJ_ID,
            engineeringId: SNOWFLAKE_ENG_ID,
            chiefUserId: SNOWFLAKE_CHIEF_ID,
            projectCode: 'XM-2026-0101',
            projectName: body?.projectName,
            constructionStage: body?.constructionStage,
            ossId: SNOWFLAKE_OSS_1,
          },
        })
      }
      if (url.pathname === '/api/v1/ext/pm/project/v1/update') {
        return json({
          code: 200,
          msg: 'ok',
          data: {
            id: SNOWFLAKE_PROJ_ID,
            engineeringId: SNOWFLAKE_ENG_ID,
            chiefUserId: SNOWFLAKE_CHIEF_ID,
            projectCode: 'XM-2026-0101',
            projectName: body?.projectName,
            constructionStage: '初步设计',
          },
        })
      }
      if (url.pathname === `/api/v1/ext/resource/oss/listByIds/${SNOWFLAKE_OSS_1}`) {
        return json({
          code: 200,
          msg: 'ok',
          data: [
            {
              ossId: SNOWFLAKE_OSS_1,
              originalName: '批复文件.pdf',
              fileName: '2026/approval.pdf',
              fileSize: '2048',
            },
          ],
        })
      }
      return new Response('Not found', { status: 404 })
    })

    const createdEng = await useEnterpriseArchiving.getState().createEngineering({
      engineeringName: '苕溪流域防洪工程',
      engineeringType: '水库工程',
      ossIds: [SNOWFLAKE_OSS_1],
    })
    expect(createdEng.id).toBe(SNOWFLAKE_ENG_ID)

    const createdProj = await useEnterpriseArchiving.getState().createProject({
      engineeringId: SNOWFLAKE_ENG_ID,
      projectName: '苕溪防洪初设项目',
      chiefUserId: SNOWFLAKE_CHIEF_ID,
      constructionStage: '初步设计',
      ossIds: [SNOWFLAKE_OSS_1],
    })
    expect(createdProj.id).toBe(SNOWFLAKE_PROJ_ID)

    const resolved = await useEnterpriseArchiving.getState().resolveAttachments([SNOWFLAKE_OSS_1])
    expect(resolved[0]?.originalName).toBe('批复文件.pdf')

    // Verify updateProjectBasics syncs enterprise-backed project without losing Snowflake ID
    mockDatabase.projects.push({
      id: SNOWFLAKE_PROJ_ID,
      code: 'XM-2026-0101',
      name: '苕溪防洪初设项目',
      type: '水库工程',
      region: '杭州市',
      basin: '太湖流域',
      owner: '浙江省水利厅',
      contract: 'HT-0101',
      leadId: 'person-chen',
      status: '进行中',
      updatedAt: '2026-12-15T00:00:00.000Z',
      sourceSystem: 'enterprise-pm',
      engineeringId: SNOWFLAKE_ENG_ID,
      ossId: SNOWFLAKE_OSS_1,
      stageIds: [],
      currentStageId: '',
      accessible: true,
      description: '企业同步测试项目',
    })
    try {
      const updatedBasics = await updateProjectBasics(SNOWFLAKE_PROJ_ID, 'person-chen', {
        name: '苕溪防洪初设项目（修订）',
        type: '水库工程',
        region: '杭州市',
        basin: '太湖流域',
        location: '浙江省杭州市',
        customerContactName: '联系人',
        customerContactPhone: '0571-88888888',
        projectScope: '堤防与枢纽加固设计',
        managementGoals: '按期保质完成初步设计',
        engineeringTraits: '防洪标准 50 年一遇',
      })
      expect(updatedBasics.id).toBe(SNOWFLAKE_PROJ_ID)
      expect(updatedBasics.name).toBe('苕溪防洪初设项目（修订）')
    } finally {
      const idx = mockDatabase.projects.findIndex((p) => p.id === SNOWFLAKE_PROJ_ID)
      if (idx >= 0) mockDatabase.projects.splice(idx, 1)
    }

    expect(useEnterpriseArchiving.getState()).not.toHaveProperty('deleteProject')
    expect(sentPaths).toEqual([
      '/api/v1/ext/pm/engineering/v1/add',
      '/api/v1/ext/pm/project/v1/add',
      `/api/v1/ext/resource/oss/listByIds/${SNOWFLAKE_OSS_1}`,
      '/api/v1/ext/pm/project/v1/update',
    ])
  })

  it('6) normalizes RuoYi safe-integer numeric int64 IDs via toIdString without losing 19-digit Snowflake IDs', async () => {
    expect(toIdString(1)).toBe('1')
    expect(toIdString(0)).toBe('0')
    expect(toIdString(100)).toBe('100')
    expect(toIdString(null)).toBe('')
    expect(toIdString(undefined)).toBe('')
    expect(toIdString(SNOWFLAKE_ENG_ID)).toBe(SNOWFLAKE_ENG_ID)

    // Simulate runtime JSON responses where json-int64 leaves safe integers as JS numbers
    // while keeping 19-digit Snowflake IDs as strings.
    const numericEngVo = {
      id: 1001,
      engineeringCode: 'GC-2026-0001',
      engineeringName: '内置测试工程',
      engineeringType: '01',
      ossId: 5001,
      projectCount: 3,
    } as unknown as Parameters<typeof mapEngineeringVoToRecord>[0]
    const mappedEng = mapEngineeringVoToRecord(numericEngVo)
    expect(mappedEng.id).toBe('1001')
    expect(mappedEng.ossIds).toEqual(['5001'])
    expect(mappedEng.projectCount).toBe('3')

    const numericProjVo = {
      id: 2001,
      engineeringId: 1001,
      chiefUserId: 1,
      chiefUserName: '管理员',
      projectCode: 'XM-2026-0001',
      projectName: '内置测试项目',
      constructionStage: '可行性研究',
      contractAmount: 1280.5,
      ossId: 5001,
    } as unknown as Parameters<typeof mapProjectVoToRecord>[0]
    const mappedProj = mapProjectVoToRecord(numericProjVo)
    expect(mappedProj.id).toBe('2001')
    expect(mappedProj.engineeringId).toBe('1001')
    expect(mappedProj.chiefUserId).toBe('1')
    expect(mappedProj.contractAmount).toBe('1280.5')
    expect(mappedProj.ossIds).toEqual(['5001'])

    const mappedUsers = mapSysUserVosToOptions([
      {
        userId: 1,
        userName: 'admin',
        nickName: '管理员',
        deptId: 100,
        deptName: '总院',
      },
      {
        userId: SNOWFLAKE_CHIEF_ID,
        userName: 'chenwy',
        nickName: '陈文远',
        deptId: SNOWFLAKE_DEPT_ID,
        deptName: '水利设计一院',
      },
    ] as unknown as Parameters<typeof mapSysUserVosToOptions>[0])
    expect(mappedUsers[0]).toMatchObject({ userId: '1', deptId: '100', nickName: '管理员' })
    expect(mappedUsers[1]).toMatchObject({
      userId: SNOWFLAKE_CHIEF_ID,
      deptId: SNOWFLAKE_DEPT_ID,
    })

    // Select control strict string matching works cleanly for both numeric-origin and Snowflake IDs
    expect(mappedUsers.some((u) => u.userId === mappedProj.chiefUserId)).toBe(true)

    const mappedTree = mapDeptAndUserTreeVos([
      {
        deptId: 100,
        parentId: 0,
        deptName: '总院',
        userVos: [{ userId: 1, userName: 'admin', nickName: '管理员' }],
      },
      {
        deptId: SNOWFLAKE_DEPT_ID,
        parentId: 100,
        deptName: '水利设计一院',
        userVos: [{ userId: SNOWFLAKE_CHIEF_ID, userName: 'chenwy', nickName: '陈文远' }],
      },
    ] as unknown as Parameters<typeof mapDeptAndUserTreeVos>[0])
    expect(mappedTree[0]).toMatchObject({ deptId: '100', parentId: '0' })
    expect(mappedTree[0]?.users[0]).toMatchObject({ userId: '1', deptId: '100' })
    expect(mappedTree[1]).toMatchObject({ deptId: SNOWFLAKE_DEPT_ID, parentId: '100' })
    expect(mappedTree[1]?.users[0]).toMatchObject({
      userId: SNOWFLAKE_CHIEF_ID,
      deptId: SNOWFLAKE_DEPT_ID,
    })

    const mappedDicts = mapDictDataVosToOptions(ENTERPRISE_DICT_TYPES.engineeringType, [
      { dictCode: 10, dictType: ENTERPRISE_DICT_TYPES.engineeringType, dictValue: '01', dictLabel: '水库工程', dictSort: 1 },
      { dictCode: SNOWFLAKE_ENG_ID, dictType: ENTERPRISE_DICT_TYPES.engineeringType, dictValue: '02', dictLabel: '河道治理', dictSort: 2 },
    ] as unknown as Parameters<typeof mapDictDataVosToOptions>[1])
    expect(mappedDicts[0]?.dictCode).toBe('10')
    expect(mappedDicts[1]?.dictCode).toBe(SNOWFLAKE_ENG_ID)

    const mappedScales = mapDictDataVosToOptions(ENTERPRISE_DICT_TYPES.engineeringScale, [
      { dictCode: 21, dictType: ENTERPRISE_DICT_TYPES.engineeringScale, dictValue: '中型', dictLabel: '中型', dictSort: 1 },
      { dictCode: 22, dictType: ENTERPRISE_DICT_TYPES.engineeringScale, dictValue: '不适用', dictLabel: '不适用', dictSort: 2 },
      { dictCode: 23, dictType: ENTERPRISE_DICT_TYPES.engineeringScale, dictValue: '待确定', dictLabel: '待确定', dictSort: 3 },
    ] as unknown as Parameters<typeof mapDictDataVosToOptions>[1])
    expect(mappedScales.map((item) => item.value)).toEqual(['中型'])

    const mappedOss = mapSysOssVoToAttachment({
      ossId: 5001,
      originalName: '批复.pdf',
      fileName: '2026/approval.pdf',
      fileSize: 4096,
    } as unknown as Parameters<typeof mapSysOssVoToAttachment>[0])
    expect(mappedOss.ossId).toBe('5001')
    expect(mappedOss.fileSize).toBe('4096')

    const mappedUpload = mapSysOssUploadVoToAttachment(
      { ossId: 5002, fileName: 'upload.pdf', fileSize: 2048 } as unknown as Parameters<typeof mapSysOssUploadVoToAttachment>[0],
      'upload.pdf',
    )
    expect(mappedUpload.ossId).toBe('5002')
    expect(mappedUpload.fileSize).toBe('2048')

    // Editing & submitting payloads with numeric-origin IDs succeeds with zero TypeError
    const engBo = mapEngineeringFormToBo(
      {
        engineeringName: '内置测试工程（改）',
        engineeringType: '01',
        ossIds: [5001 as unknown as string, SNOWFLAKE_OSS_1],
      },
      1001 as unknown as string,
    )
    expect(engBo.id).toBe('1001')
    expect(engBo.ossId).toBe(`5001,${SNOWFLAKE_OSS_1}`)

    const projBo = mapProjectFormToBo(
      {
        engineeringId: 1001 as unknown as string,
        projectName: '内置测试项目（改）',
        chiefUserId: 1 as unknown as string,
        constructionStage: '初步设计',
        contractAmount: 1280.5 as unknown as string,
        ossIds: [5001 as unknown as string, SNOWFLAKE_OSS_1],
      },
      2001 as unknown as string,
    )
    expect(projBo.id).toBe('2001')
    expect(projBo.engineeringId).toBe('1001')
    expect(projBo.chiefUserId).toBe('1')
    expect(projBo.contractAmount).toBe(1280.5)
    expect(projBo.ossId).toBe(`5001,${SNOWFLAKE_OSS_1}`)
    expect(isEnterpriseOssId(SNOWFLAKE_OSS_1)).toBe(true)
    expect(isEnterpriseOssId('swhi-ref:abc')).toBe(false)
    expect(joinOssIdList([SNOWFLAKE_OSS_1, 'swhi-ref:abc', 'pending-1'])).toBe(SNOWFLAKE_OSS_1)
    expect(collectEnterpriseOssIds([{ ossId: SNOWFLAKE_OSS_1 }, { ossId: 'swhi-ref:abc' }])).toEqual([
      SNOWFLAKE_OSS_1,
    ])

    // End-to-end store round-trip with numeric upstream IDs + Snowflake IDs
    const submittedBodies: Array<{ path: string; body: unknown }> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const url = new URL(req.url, 'http://localhost')
      const raw = req.method === 'POST' ? await req.text() : ''
      const body = raw ? JSON.parse(raw) : null
      if (req.method === 'POST') {
        submittedBodies.push({ path: url.pathname, body })
      }
      const json = (payload: unknown) =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      if (url.pathname === '/api/v1/ext/pm/project/v1/page') {
        const owner = body.conditions.find((condition: { field: string }) => condition.field === 'engineeringId').value
        return json({
          code: 200,
          msg: 'ok',
          current: 1,
          size: 10,
          total: 1,
          rows: [
            {
              id: 2001,
              engineeringId: 1001,
              chiefUserId: 1,
              chiefUserName: '管理员',
              projectCode: 'XM-2026-0001',
              projectName: '内置测试项目',
              constructionStage: '可行性研究',
              ossId: 5001,
            },
            {
              id: SNOWFLAKE_PROJ_ID,
              engineeringId: SNOWFLAKE_ENG_ID,
              chiefUserId: SNOWFLAKE_CHIEF_ID,
              chiefUserName: '陈文远',
              projectCode: 'XM-2026-0002',
              projectName: '雪花ID项目',
              constructionStage: '初步设计',
              ossId: SNOWFLAKE_OSS_1,
            },
          ].filter(row => String(row.engineeringId) === owner),
        })
      }
      if (url.pathname === '/api/v1/ext/pm/project/v1/update') {
        return json({
          code: 200,
          msg: 'ok',
          data: {
            id: 2001,
            engineeringId: 1001,
            chiefUserId: 1,
            projectName: (body as { projectName?: string })?.projectName,
            constructionStage: '初步设计',
          },
        })
      }
      return new Response('Not found', { status: 404 })
    })

    await useEnterpriseArchiving.getState().selectEngineering('1001')
    const loadedProjects = [...useEnterpriseArchiving.getState().projects]
    await useEnterpriseArchiving.getState().selectEngineering(SNOWFLAKE_ENG_ID)
    loadedProjects.push(...useEnterpriseArchiving.getState().projects)
    expect(loadedProjects[0]).toMatchObject({
      id: '2001',
      engineeringId: '1001',
      chiefUserId: '1',
      ossIds: ['5001'],
    })
    expect(loadedProjects[1]).toMatchObject({
      id: SNOWFLAKE_PROJ_ID,
      engineeringId: SNOWFLAKE_ENG_ID,
      chiefUserId: SNOWFLAKE_CHIEF_ID,
      ossIds: [SNOWFLAKE_OSS_1],
    })

    const updated = await useEnterpriseArchiving.getState().updateProject(loadedProjects[0]!.id, {
      engineeringId: loadedProjects[0]!.engineeringId,
      projectName: '内置测试项目（更新）',
      chiefUserId: loadedProjects[0]!.chiefUserId,
      constructionStage: '初步设计',
      ossIds: loadedProjects[0]!.ossIds,
    })
    expect(updated.id).toBe('2001')
    expect(updated.chiefUserId).toBe('1')
    expect(submittedBodies.find((b) => b.path === '/api/v1/ext/pm/project/v1/update')?.body).toMatchObject({
      id: '2001',
      engineeringId: '1001',
      chiefUserId: '1',
      ossId: '5001',
    })
  })
})
