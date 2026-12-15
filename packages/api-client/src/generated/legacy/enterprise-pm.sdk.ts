/* eslint-disable */
/**
 * Auto-generated callable SDK from contracts/openapi/legacy/enterprise-pm.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
import type { components, operations, paths } from "./enterprise-pm.js";
import { createRuoYiPageQuery, type RuoYiPageQueryInput } from "../../legacy/ruoyi.js";
import { createRuoYiTransport, type RuoYiCallOptions, type RuoYiTransport, type RuoYiTransportOptions } from "../../legacy/transport.js";

export type { components, operations, paths };

export type ConditionBo = components['schemas']["ConditionBo"];
export type HandlerWorkFlowBoPmCollectTaskBo = components['schemas']["HandlerWorkFlowBoPmCollectTaskBo"];
export type HandlerWorkFlowBoPmDeliverableBo = components['schemas']["HandlerWorkFlowBoPmDeliverableBo"];
export type HandlerWorkFlowBoPmEngineeringBo = components['schemas']["HandlerWorkFlowBoPmEngineeringBo"];
export type HandlerWorkFlowBoPmPlanNodeBo = components['schemas']["HandlerWorkFlowBoPmPlanNodeBo"];
export type HandlerWorkFlowBoPmProjectBo = components['schemas']["HandlerWorkFlowBoPmProjectBo"];
export type HandlerWorkFlowBoPmProjectSpecialtyBo = components['schemas']["HandlerWorkFlowBoPmProjectSpecialtyBo"];
export type HandlerWorkFlowBoPmProvideTaskBo = components['schemas']["HandlerWorkFlowBoPmProvideTaskBo"];
export type HandlerWorkFlowBoPmSourceMaterialBo = components['schemas']["HandlerWorkFlowBoPmSourceMaterialBo"];
export type HandlerWorkFlowBoPmSurveyAssigneeBo = components['schemas']["HandlerWorkFlowBoPmSurveyAssigneeBo"];
export type HandlerWorkFlowBoPmSurveyRecordBo = components['schemas']["HandlerWorkFlowBoPmSurveyRecordBo"];
export type HandlerWorkFlowBoPmTaskReviewBo = components['schemas']["HandlerWorkFlowBoPmTaskReviewBo"];
export type ImportDataByListBoPmCollectTaskImportVo = components['schemas']["ImportDataByListBoPmCollectTaskImportVo"];
export type ImportDataByListBoPmDeliverableImportVo = components['schemas']["ImportDataByListBoPmDeliverableImportVo"];
export type ImportDataByListBoPmEngineeringImportVo = components['schemas']["ImportDataByListBoPmEngineeringImportVo"];
export type ImportDataByListBoPmPlanNodeImportVo = components['schemas']["ImportDataByListBoPmPlanNodeImportVo"];
export type ImportDataByListBoPmProjectImportVo = components['schemas']["ImportDataByListBoPmProjectImportVo"];
export type ImportDataByListBoPmProjectSpecialtyImportVo = components['schemas']["ImportDataByListBoPmProjectSpecialtyImportVo"];
export type ImportDataByListBoPmProvideTaskImportVo = components['schemas']["ImportDataByListBoPmProvideTaskImportVo"];
export type ImportDataByListBoPmSourceMaterialImportVo = components['schemas']["ImportDataByListBoPmSourceMaterialImportVo"];
export type ImportDataByListBoPmSurveyAssigneeImportVo = components['schemas']["ImportDataByListBoPmSurveyAssigneeImportVo"];
export type ImportDataByListBoPmSurveyRecordImportVo = components['schemas']["ImportDataByListBoPmSurveyRecordImportVo"];
export type ImportDataByListBoPmTaskReviewImportVo = components['schemas']["ImportDataByListBoPmTaskReviewImportVo"];
export type JsonNode = components['schemas']["JsonNode"];
export type MapObject = components['schemas']["MapObject"];
export type PageDataVoPmCollectTaskVo = components['schemas']["PageDataVoPmCollectTaskVo"];
export type PageDataVoPmDeliverableVo = components['schemas']["PageDataVoPmDeliverableVo"];
export type PageDataVoPmEngineeringVo = components['schemas']["PageDataVoPmEngineeringVo"];
export type PageDataVoPmPlanNodeVo = components['schemas']["PageDataVoPmPlanNodeVo"];
export type PageDataVoPmProjectSpecialtyVo = components['schemas']["PageDataVoPmProjectSpecialtyVo"];
export type PageDataVoPmProjectVo = components['schemas']["PageDataVoPmProjectVo"];
export type PageDataVoPmProvideTaskVo = components['schemas']["PageDataVoPmProvideTaskVo"];
export type PageDataVoPmSourceMaterialVo = components['schemas']["PageDataVoPmSourceMaterialVo"];
export type PageDataVoPmSurveyAssigneeVo = components['schemas']["PageDataVoPmSurveyAssigneeVo"];
export type PageDataVoPmSurveyRecordVo = components['schemas']["PageDataVoPmSurveyRecordVo"];
export type PageDataVoPmTaskReviewVo = components['schemas']["PageDataVoPmTaskReviewVo"];
export type PageQueryBo = components['schemas']["PageQueryBo"];
export type PmCollectTask = components['schemas']["PmCollectTask"];
export type PmCollectTaskBo = components['schemas']["PmCollectTaskBo"];
export type PmCollectTaskImportVo = components['schemas']["PmCollectTaskImportVo"];
export type PmCollectTaskVo = components['schemas']["PmCollectTaskVo"];
export type PmDeliverable = components['schemas']["PmDeliverable"];
export type PmDeliverableBo = components['schemas']["PmDeliverableBo"];
export type PmDeliverableImportVo = components['schemas']["PmDeliverableImportVo"];
export type PmDeliverableVersionVo = components['schemas']["PmDeliverableVersionVo"];
export type PmDeliverableVo = components['schemas']["PmDeliverableVo"];
export type PmEngineeringBo = components['schemas']["PmEngineeringBo"];
export type PmEngineeringImportVo = components['schemas']["PmEngineeringImportVo"];
export type PmEngineeringVo = components['schemas']["PmEngineeringVo"];
export type PmPlanNode = components['schemas']["PmPlanNode"];
export type PmPlanNodeBo = components['schemas']["PmPlanNodeBo"];
export type PmPlanNodeImportVo = components['schemas']["PmPlanNodeImportVo"];
export type PmPlanNodePackageBo = components['schemas']["PmPlanNodePackageBo"];
export type PmPlanNodeTaskBo = components['schemas']["PmPlanNodeTaskBo"];
export type PmPlanNodeVo = components['schemas']["PmPlanNodeVo"];
export type PmProjectBo = components['schemas']["PmProjectBo"];
export type PmProjectImportVo = components['schemas']["PmProjectImportVo"];
export type PmProjectSpecialty = components['schemas']["PmProjectSpecialty"];
export type PmProjectSpecialtyBo = components['schemas']["PmProjectSpecialtyBo"];
export type PmProjectSpecialtyImportVo = components['schemas']["PmProjectSpecialtyImportVo"];
export type PmProjectSpecialtyItem = components['schemas']["PmProjectSpecialtyItem"];
export type PmProjectSpecialtySaveBo = components['schemas']["PmProjectSpecialtySaveBo"];
export type PmProjectSpecialtyVo = components['schemas']["PmProjectSpecialtyVo"];
export type PmProjectTeamVo = components['schemas']["PmProjectTeamVo"];
export type PmProjectVo = components['schemas']["PmProjectVo"];
export type PmProvideTask = components['schemas']["PmProvideTask"];
export type PmProvideTaskBo = components['schemas']["PmProvideTaskBo"];
export type PmProvideTaskImportVo = components['schemas']["PmProvideTaskImportVo"];
export type PmProvideTaskVo = components['schemas']["PmProvideTaskVo"];
export type PmSourceFileItem = components['schemas']["PmSourceFileItem"];
export type PmSourceFileVersionBo = components['schemas']["PmSourceFileVersionBo"];
export type PmSourceFileVersionVo = components['schemas']["PmSourceFileVersionVo"];
export type PmSourceFileVo = components['schemas']["PmSourceFileVo"];
export type PmSourceMaterial = components['schemas']["PmSourceMaterial"];
export type PmSourceMaterialBo = components['schemas']["PmSourceMaterialBo"];
export type PmSourceMaterialImportVo = components['schemas']["PmSourceMaterialImportVo"];
export type PmSourceMaterialRegisterBo = components['schemas']["PmSourceMaterialRegisterBo"];
export type PmSourceMaterialVo = components['schemas']["PmSourceMaterialVo"];
export type PmSpecialtyVo = components['schemas']["PmSpecialtyVo"];
export type PmSurveyAssignee = components['schemas']["PmSurveyAssignee"];
export type PmSurveyAssigneeBo = components['schemas']["PmSurveyAssigneeBo"];
export type PmSurveyAssigneeImportVo = components['schemas']["PmSurveyAssigneeImportVo"];
export type PmSurveyAssigneeVo = components['schemas']["PmSurveyAssigneeVo"];
export type PmSurveyRecord = components['schemas']["PmSurveyRecord"];
export type PmSurveyRecordBo = components['schemas']["PmSurveyRecordBo"];
export type PmSurveyRecordImportVo = components['schemas']["PmSurveyRecordImportVo"];
export type PmSurveyRecordVo = components['schemas']["PmSurveyRecordVo"];
export type PmTaskAssigneeBo = components['schemas']["PmTaskAssigneeBo"];
export type PmTaskHandleBo = components['schemas']["PmTaskHandleBo"];
export type PmTaskHandleVo = components['schemas']["PmTaskHandleVo"];
export type PmTaskReplyBo = components['schemas']["PmTaskReplyBo"];
export type PmTaskReview = components['schemas']["PmTaskReview"];
export type PmTaskReviewBo = components['schemas']["PmTaskReviewBo"];
export type PmTaskReviewImportVo = components['schemas']["PmTaskReviewImportVo"];
export type PmTaskReviewVo = components['schemas']["PmTaskReviewVo"];
export type QueryBo = components['schemas']["QueryBo"];
export type RJsonNode = components['schemas']["RJsonNode"];
export type RListLong = components['schemas']["RListLong"];
export type RListPmCollectTaskImportVo = components['schemas']["RListPmCollectTaskImportVo"];
export type RListPmCollectTaskVo = components['schemas']["RListPmCollectTaskVo"];
export type RListPmDeliverableImportVo = components['schemas']["RListPmDeliverableImportVo"];
export type RListPmDeliverableVersionVo = components['schemas']["RListPmDeliverableVersionVo"];
export type RListPmDeliverableVo = components['schemas']["RListPmDeliverableVo"];
export type RListPmEngineeringImportVo = components['schemas']["RListPmEngineeringImportVo"];
export type RListPmEngineeringVo = components['schemas']["RListPmEngineeringVo"];
export type RListPmPlanNodeImportVo = components['schemas']["RListPmPlanNodeImportVo"];
export type RListPmPlanNodeVo = components['schemas']["RListPmPlanNodeVo"];
export type RListPmProjectImportVo = components['schemas']["RListPmProjectImportVo"];
export type RListPmProjectSpecialtyImportVo = components['schemas']["RListPmProjectSpecialtyImportVo"];
export type RListPmProjectSpecialtyVo = components['schemas']["RListPmProjectSpecialtyVo"];
export type RListPmProjectVo = components['schemas']["RListPmProjectVo"];
export type RListPmProvideTaskImportVo = components['schemas']["RListPmProvideTaskImportVo"];
export type RListPmProvideTaskVo = components['schemas']["RListPmProvideTaskVo"];
export type RListPmSourceMaterialImportVo = components['schemas']["RListPmSourceMaterialImportVo"];
export type RListPmSourceMaterialVo = components['schemas']["RListPmSourceMaterialVo"];
export type RListPmSpecialtyVo = components['schemas']["RListPmSpecialtyVo"];
export type RListPmSurveyAssigneeImportVo = components['schemas']["RListPmSurveyAssigneeImportVo"];
export type RListPmSurveyAssigneeVo = components['schemas']["RListPmSurveyAssigneeVo"];
export type RListPmSurveyRecordImportVo = components['schemas']["RListPmSurveyRecordImportVo"];
export type RListPmSurveyRecordVo = components['schemas']["RListPmSurveyRecordVo"];
export type RListPmTaskReviewImportVo = components['schemas']["RListPmTaskReviewImportVo"];
export type RListPmTaskReviewVo = components['schemas']["RListPmTaskReviewVo"];
export type RPmCollectTask = components['schemas']["RPmCollectTask"];
export type RPmCollectTaskVo = components['schemas']["RPmCollectTaskVo"];
export type RPmDeliverable = components['schemas']["RPmDeliverable"];
export type RPmDeliverableVersionVo = components['schemas']["RPmDeliverableVersionVo"];
export type RPmDeliverableVo = components['schemas']["RPmDeliverableVo"];
export type RPmEngineeringVo = components['schemas']["RPmEngineeringVo"];
export type RPmPlanNode = components['schemas']["RPmPlanNode"];
export type RPmPlanNodeVo = components['schemas']["RPmPlanNodeVo"];
export type RPmProjectSpecialty = components['schemas']["RPmProjectSpecialty"];
export type RPmProjectSpecialtyVo = components['schemas']["RPmProjectSpecialtyVo"];
export type RPmProjectTeamVo = components['schemas']["RPmProjectTeamVo"];
export type RPmProjectVo = components['schemas']["RPmProjectVo"];
export type RPmProvideTask = components['schemas']["RPmProvideTask"];
export type RPmProvideTaskVo = components['schemas']["RPmProvideTaskVo"];
export type RPmSourceFileVersionVo = components['schemas']["RPmSourceFileVersionVo"];
export type RPmSourceMaterial = components['schemas']["RPmSourceMaterial"];
export type RPmSourceMaterialVo = components['schemas']["RPmSourceMaterialVo"];
export type RPmSurveyAssignee = components['schemas']["RPmSurveyAssignee"];
export type RPmSurveyAssigneeVo = components['schemas']["RPmSurveyAssigneeVo"];
export type RPmSurveyRecord = components['schemas']["RPmSurveyRecord"];
export type RPmSurveyRecordVo = components['schemas']["RPmSurveyRecordVo"];
export type RPmTaskHandleVo = components['schemas']["RPmTaskHandleVo"];
export type RPmTaskReview = components['schemas']["RPmTaskReview"];
export type RPmTaskReviewVo = components['schemas']["RPmTaskReviewVo"];
export type RStartProcessInstanceVo = components['schemas']["RStartProcessInstanceVo"];
export type RString = components['schemas']["RString"];
export type RVoid = components['schemas']["RVoid"];
export type StartProcessInstanceVo = components['schemas']["StartProcessInstanceVo"];
export type StartWorkflowBoPmCollectTaskBo = components['schemas']["StartWorkflowBoPmCollectTaskBo"];
export type StartWorkflowBoPmDeliverableBo = components['schemas']["StartWorkflowBoPmDeliverableBo"];
export type StartWorkflowBoPmEngineeringBo = components['schemas']["StartWorkflowBoPmEngineeringBo"];
export type StartWorkflowBoPmPlanNodeBo = components['schemas']["StartWorkflowBoPmPlanNodeBo"];
export type StartWorkflowBoPmProjectBo = components['schemas']["StartWorkflowBoPmProjectBo"];
export type StartWorkflowBoPmProjectSpecialtyBo = components['schemas']["StartWorkflowBoPmProjectSpecialtyBo"];
export type StartWorkflowBoPmProvideTaskBo = components['schemas']["StartWorkflowBoPmProvideTaskBo"];
export type StartWorkflowBoPmSourceMaterialBo = components['schemas']["StartWorkflowBoPmSourceMaterialBo"];
export type StartWorkflowBoPmSurveyAssigneeBo = components['schemas']["StartWorkflowBoPmSurveyAssigneeBo"];
export type StartWorkflowBoPmSurveyRecordBo = components['schemas']["StartWorkflowBoPmSurveyRecordBo"];
export type StartWorkflowBoPmTaskReviewBo = components['schemas']["StartWorkflowBoPmTaskReviewBo"];
export type UserInfoBo = components['schemas']["UserInfoBo"];
export type key = components['schemas']["key"];

export function createEnterprisePmSdk(
  transportOrOptions: RuoYiTransport<paths> | RuoYiTransportOptions = {}
) {
  const transport: RuoYiTransport<paths> =
    'client' in transportOrOptions && 'data' in transportOrOptions
      ? transportOrOptions
      : createRuoYiTransport<paths>(transportOrOptions);

  return {
    /** Underlying RuoYi transport (access `.client` or `.csrf` as escape hatch). */
    transport,
    collectTask: {
      /** 通用新增数据 (POST /sw-pm/collectTask/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmCollectTask"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/collectTask/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/collectTask/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/collectTask/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmCollectTaskVo"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/collectTask/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/collectTask/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/collectTask/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/collectTask/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/collectTask/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/collectTask/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmCollectTaskImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/collectTask/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/collectTask/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/collectTask/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/collectTask/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/collectTask/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmCollectTaskVo"]['data']>[number]>("post", "/api/v1/ext/pm/collectTask/list", { body: createRuoYiPageQuery(body) }, options),
      /** packages_1 (POST /sw-pm/collectTask/packages) */
      packages: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/packages"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/collectTask/packages", { body }, options),
      /** 通用分页查询接口 (POST /sw-pm/collectTask/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/collectTask/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmCollectTaskVo"]['rows']>[number]>("post", "/api/v1/ext/pm/collectTask/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/collectTask/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/collectTask/v1/pdf/download", { params: { query } }, options),
      /** 通用修改数据 (POST /sw-pm/collectTask/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmCollectTask"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/collectTask/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/collectTask/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/collectTask/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/collectTask/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/collectTask/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/collectTask/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/collectTask/v1/workflow/start", { body }, options),
    },
    deliverable: {
      /** 通用新增数据 (POST /sw-pm/deliverable/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverable"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/add", { body }, options),
      /** archive (POST /sw-pm/deliverable/archive) */
      archive: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/deliverable/archive"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmDeliverableVo"]['rows']>[number]>("post", "/api/v1/ext/pm/deliverable/archive", { body: createRuoYiPageQuery(body) }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/deliverable/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/deliverable/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/deliverable/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverableVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/deliverable/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/deliverable/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/deliverable/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/deliverable/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/deliverable/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/deliverable/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/deliverable/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/deliverable/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/deliverable/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/deliverable/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/list", { body: createRuoYiPageQuery(body) }, options),
      /** 通用分页查询接口 (POST /sw-pm/deliverable/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/deliverable/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmDeliverableVo"]['rows']>[number]>("post", "/api/v1/ext/pm/deliverable/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/deliverable/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/deliverable/v1/pdf/download", { params: { query } }, options),
      /** print (POST /sw-pm/deliverable/print) */
      print: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/print"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverableVersionVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/print", { body }, options),
      /** 通用修改数据 (POST /sw-pm/deliverable/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverable"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/update", { body }, options),
      /** version_1 (POST /sw-pm/deliverable/version) */
      version: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/version"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverableVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/version", { body }, options),
      /** versions (POST /sw-pm/deliverable/versions) */
      versions: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/versions"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableVersionVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/versions", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/deliverable/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/deliverable/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/deliverable/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/deliverable/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/deliverable/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/workflow/start", { body }, options),
    },
    engineering: {
      /** 建立工程 (POST /sw-pm/engineering/v1/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/engineering/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmEngineeringVo"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/add", body !== undefined ? { body } : undefined, options),
      /** 删除工程（本期不支持） (POST /sw-pm/engineering/v1/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/engineering/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/engineering/v1/delete", body !== undefined ? { body } : undefined, options),
      /** 查看工程详情 (POST /sw-pm/engineering/v1/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/engineering/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmEngineeringVo"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/details", body !== undefined ? { body } : undefined, options),
      /** 通用导出数据 (POST /sw-pm/engineering/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/engineering/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/engineering/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/engineering/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/engineering/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/engineering/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/engineering/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/engineering/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmEngineeringImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/engineering/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/engineering/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/engineering/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/engineering/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/engineering/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmEngineeringVo"]['data']>[number]>("post", "/api/v1/ext/pm/engineering/list", { body: createRuoYiPageQuery(body) }, options),
      /** 分页查询工程列表 (POST /sw-pm/engineering/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/engineering/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmEngineeringVo"]['rows']>[number]>("post", "/api/v1/ext/pm/engineering/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/engineering/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/engineering/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/engineering/v1/pdf/download", { params: { query } }, options),
      /** 修改工程 (POST /sw-pm/engineering/v1/update) */
      update: (body?: NonNullable<paths["/api/v1/ext/pm/engineering/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmEngineeringVo"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/update", body !== undefined ? { body } : undefined, options),
      /** 通用数据转word文件 (GET /sw-pm/engineering/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/engineering/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/engineering/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/engineering/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/engineering/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/engineering/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/engineering/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/engineering/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/engineering/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/engineering/v1/workflow/start", { body }, options),
    },
    hello: {
      /** 探活并回显当前登录用户 (GET /sw-pm/hello/) */
      get: (options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("get", "/api/v1/ext/pm/hello/", undefined, options),
    },
    planNode: {
      /** 通用新增数据 (POST /sw-pm/planNode/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/planNode/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/planNode/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/planNode/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNodeVo"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/planNode/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/planNode/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/planNode/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/planNode/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/planNode/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/planNode/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/planNode/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/planNode/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/planNode/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/planNode/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/planNode/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/planNode/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/planNode/list", { body: createRuoYiPageQuery(body) }, options),
      /** savePackage (POST /sw-pm/planNode/package) */
      package: (body: NonNullable<paths["/api/v1/ext/pm/planNode/package"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/package", { body }, options),
      /** 通用分页查询接口 (POST /sw-pm/planNode/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/planNode/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmPlanNodeVo"]['rows']>[number]>("post", "/api/v1/ext/pm/planNode/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/planNode/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/planNode/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/planNode/v1/pdf/download", { params: { query } }, options),
      /** saveTask (POST /sw-pm/planNode/task) */
      task: (body: NonNullable<paths["/api/v1/ext/pm/planNode/task"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/task", { body }, options),
      /** assignees (POST /sw-pm/planNode/task/assignees) */
      taskAssignees: (body: NonNullable<paths["/api/v1/ext/pm/planNode/task/assignees"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskHandleVo"]['data']>>("post", "/api/v1/ext/pm/planNode/task/assignees", { body }, options),
      /** handle (POST /sw-pm/planNode/task/handle) */
      taskHandle: (body: NonNullable<paths["/api/v1/ext/pm/planNode/task/handle"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskHandleVo"]['data']>>("post", "/api/v1/ext/pm/planNode/task/handle", { body }, options),
      /** tree (POST /sw-pm/planNode/tree) */
      tree: (body: NonNullable<paths["/api/v1/ext/pm/planNode/tree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/planNode/tree", { body }, options),
      /** 通用修改数据 (POST /sw-pm/planNode/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/planNode/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/planNode/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/planNode/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/planNode/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/planNode/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/planNode/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/planNode/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/workflow/start", { body }, options),
    },
    project: {
      /** 在工程下建立项目 (POST /sw-pm/project/v1/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/add", body !== undefined ? { body } : undefined, options),
      /** 删除项目（本期不支持） (POST /sw-pm/project/v1/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/project/v1/delete", body !== undefined ? { body } : undefined, options),
      /** 查看项目详情 (POST /sw-pm/project/v1/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/details", body !== undefined ? { body } : undefined, options),
      /** 通用导出数据 (POST /sw-pm/project/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/project/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/project/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/project/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/project/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/project/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/project/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/project/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/project/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/project/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/project/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/project/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/project/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/project/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/project/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectVo"]['data']>[number]>("post", "/api/v1/ext/pm/project/list", { body: createRuoYiPageQuery(body) }, options),
      /** 分页查询某工程下的项目列表 (POST /sw-pm/project/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/project/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmProjectVo"]['rows']>[number]>("post", "/api/v1/ext/pm/project/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/project/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/project/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/project/v1/pdf/download", { params: { query } }, options),
      /** 修改项目 (POST /sw-pm/project/v1/update) */
      update: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/update", body !== undefined ? { body } : undefined, options),
      /** 通用数据转word文件 (GET /sw-pm/project/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/project/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/project/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/project/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/project/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/project/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/start", { body }, options),
    },
    projectSpecialty: {
      /** 通用新增数据 (POST /sw-pm/projectSpecialty/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectSpecialty"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/add", { body }, options),
      /** current (POST /sw-pm/projectSpecialty/current) */
      current: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/current"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectTeamVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/current", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/projectSpecialty/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/projectSpecialty/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/projectSpecialty/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectSpecialtyVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/projectSpecialty/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/projectSpecialty/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/projectSpecialty/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/projectSpecialty/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/projectSpecialty/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectSpecialtyImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/projectSpecialty/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/projectSpecialty/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/projectSpecialty/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/projectSpecialty/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/projectSpecialty/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectSpecialtyVo"]['data']>[number]>("post", "/api/v1/ext/pm/projectSpecialty/list", { body: createRuoYiPageQuery(body) }, options),
      /** 通用分页查询接口 (POST /sw-pm/projectSpecialty/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmProjectSpecialtyVo"]['rows']>[number]>("post", "/api/v1/ext/pm/projectSpecialty/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/projectSpecialty/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/projectSpecialty/v1/pdf/download", { params: { query } }, options),
      /** save_1 (POST /sw-pm/projectSpecialty/save) */
      save: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectTeamVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/save", { body }, options),
      /** 通用修改数据 (POST /sw-pm/projectSpecialty/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectSpecialty"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/projectSpecialty/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/projectSpecialty/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/projectSpecialty/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/projectSpecialty/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/projectSpecialty/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/workflow/start", { body }, options),
    },
    provideTask: {
      /** 通用新增数据 (POST /sw-pm/provideTask/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProvideTask"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/provideTask/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/provideTask/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/provideTask/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProvideTaskVo"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/provideTask/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/provideTask/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/provideTask/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/provideTask/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/provideTask/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/provideTask/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProvideTaskImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/provideTask/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/provideTask/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/provideTask/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/provideTask/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/provideTask/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProvideTaskVo"]['data']>[number]>("post", "/api/v1/ext/pm/provideTask/list", { body: createRuoYiPageQuery(body) }, options),
      /** packages (POST /sw-pm/provideTask/packages) */
      packages: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/packages"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/provideTask/packages", { body }, options),
      /** 通用分页查询接口 (POST /sw-pm/provideTask/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/provideTask/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmProvideTaskVo"]['rows']>[number]>("post", "/api/v1/ext/pm/provideTask/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/provideTask/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/provideTask/v1/pdf/download", { params: { query } }, options),
      /** 通用修改数据 (POST /sw-pm/provideTask/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProvideTask"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/provideTask/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/provideTask/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/provideTask/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/provideTask/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/provideTask/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/provideTask/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/provideTask/v1/workflow/start", { body }, options),
    },
    sourceMaterial: {
      /** 通用新增数据 (POST /sw-pm/sourceMaterial/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterial"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/sourceMaterial/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/sourceMaterial/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/sourceMaterial/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterialVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/sourceMaterial/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/sourceMaterial/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/sourceMaterial/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/sourceMaterial/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/sourceMaterial/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSourceMaterialImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/sourceMaterial/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/sourceMaterial/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/sourceMaterial/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/sourceMaterial/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/sourceMaterial/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSourceMaterialVo"]['data']>[number]>("post", "/api/v1/ext/pm/sourceMaterial/list", { body: createRuoYiPageQuery(body) }, options),
      /** 通用分页查询接口 (POST /sw-pm/sourceMaterial/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmSourceMaterialVo"]['rows']>[number]>("post", "/api/v1/ext/pm/sourceMaterial/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/sourceMaterial/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/sourceMaterial/v1/pdf/download", { params: { query } }, options),
      /** register (POST /sw-pm/sourceMaterial/register) */
      register: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/register"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterialVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/register", { body }, options),
      /** 通用修改数据 (POST /sw-pm/sourceMaterial/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterial"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/update", { body }, options),
      /** version (POST /sw-pm/sourceMaterial/version) */
      version: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/version"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceFileVersionVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/version", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/sourceMaterial/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/sourceMaterial/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/sourceMaterial/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/sourceMaterial/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/sourceMaterial/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/workflow/start", { body }, options),
    },
    specialty: {
      /** list_11 (GET /sw-pm/specialty/list) */
      list: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSpecialtyVo"]['data']>[number]>("get", "/api/v1/ext/pm/specialty/list", undefined, options),
    },
    surveyAssignee: {
      /** 通用新增数据 (POST /sw-pm/surveyAssignee/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyAssignee"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/surveyAssignee/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/surveyAssignee/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/surveyAssignee/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyAssigneeVo"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/surveyAssignee/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/surveyAssignee/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/surveyAssignee/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/surveyAssignee/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/surveyAssignee/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSurveyAssigneeImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/surveyAssignee/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/surveyAssignee/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/surveyAssignee/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyAssignee/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSurveyAssigneeVo"]['data']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/list", { body: createRuoYiPageQuery(body) }, options),
      /** notifyAgain (POST /sw-pm/surveyAssignee/notify) */
      notify: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/notify"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/surveyAssignee/notify", { body }, options),
      /** 通用分页查询接口 (POST /sw-pm/surveyAssignee/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmSurveyAssigneeVo"]['rows']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/surveyAssignee/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/surveyAssignee/v1/pdf/download", { params: { query } }, options),
      /** save (POST /sw-pm/surveyAssignee/save) */
      save: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListLong"]['data']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/save", { body }, options),
      /** 通用修改数据 (POST /sw-pm/surveyAssignee/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyAssignee"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/surveyAssignee/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/surveyAssignee/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/surveyAssignee/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/surveyAssignee/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/surveyAssignee/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/v1/workflow/start", { body }, options),
    },
    surveyRecord: {
      /** 通用新增数据 (POST /sw-pm/surveyRecord/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyRecord"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/surveyRecord/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/surveyRecord/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/surveyRecord/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyRecordVo"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/surveyRecord/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/surveyRecord/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/surveyRecord/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/surveyRecord/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/surveyRecord/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSurveyRecordImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/surveyRecord/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/surveyRecord/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/surveyRecord/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/surveyRecord/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyRecord/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSurveyRecordVo"]['data']>[number]>("post", "/api/v1/ext/pm/surveyRecord/list", { body: createRuoYiPageQuery(body) }, options),
      /** 通用分页查询接口 (POST /sw-pm/surveyRecord/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmSurveyRecordVo"]['rows']>[number]>("post", "/api/v1/ext/pm/surveyRecord/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/surveyRecord/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/surveyRecord/v1/pdf/download", { params: { query } }, options),
      /** 通用修改数据 (POST /sw-pm/surveyRecord/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyRecord"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/surveyRecord/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/surveyRecord/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/surveyRecord/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/surveyRecord/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/surveyRecord/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/workflow/start", { body }, options),
    },
    taskReview: {
      /** 通用新增数据 (POST /sw-pm/taskReview/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskReview"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/add", { body }, options),
      /** 通用根据ID删除数据 (POST /sw-pm/taskReview/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/taskReview/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/taskReview/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskReviewVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/taskReview/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/taskReview/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/taskReview/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 通用导入数据 (POST /sw-pm/taskReview/v1/importData) */
      importData: (input: { query: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/importData"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/importData", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 导入数据保存（基于预览数据集合，而非文件上传） (POST /sw-pm/taskReview/v1/importDataSave) */
      importDataSave: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/importDataSave"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/importDataSave", { body }, options),
      /** 导入预览 - 解析Excel文件返回数据集合，不执行实际入库操作 (POST /sw-pm/taskReview/v1/importPreview) */
      importPreview: (body: FormData, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmTaskReviewImportVo"]['data']>[number]>("post", "/api/v1/ext/pm/taskReview/v1/importPreview", { body }, options),
      /** 通用导出导入模板 (POST /sw-pm/taskReview/v1/importTemplate) */
      importTemplate: (options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/taskReview/v1/importTemplate", undefined, options),
      /** 查询列表 (POST /sw-pm/taskReview/list) */
      list: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/taskReview/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmTaskReviewVo"]['data']>[number]>("post", "/api/v1/ext/pm/taskReview/list", { body: createRuoYiPageQuery(body) }, options),
      /** 通用分页查询接口 (POST /sw-pm/taskReview/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/taskReview/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmTaskReviewVo"]['rows']>[number]>("post", "/api/v1/ext/pm/taskReview/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/taskReview/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/taskReview/v1/pdf/download", { params: { query } }, options),
      /** reply (POST /sw-pm/taskReview/reply) */
      reply: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/reply"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskReviewVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/reply", { body }, options),
      /** 通用修改数据 (POST /sw-pm/taskReview/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskReview"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/update", { body }, options),
      /** 通用数据转word文件 (GET /sw-pm/taskReview/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/taskReview/v1/word/download", { params: { query } }, options),
      /** 同意工作流接口 (POST /sw-pm/taskReview/v1/workflow/agree) */
      workflowAgree: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/workflow/agree", { body }, options),
      /** 拒绝工作流接口 (POST /sw-pm/taskReview/v1/workflow/refuse) */
      workflowRefuse: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/workflow/refuse", { body }, options),
      /** 发起工作流接口 (POST /sw-pm/taskReview/v1/workflow/start) */
      workflowStart: (body: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/workflow/start", { body }, options),
    },
    v1: {
      /** 获取配置文件内容 (GET /sw-pm/v1/config/{configName}) */
      configByConfigName: (params: NonNullable<paths["/api/v1/ext/pm/v1/config/{configName}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RJsonNode"]['data']>>("get", "/api/v1/ext/pm/v1/config/{configName}", { params: { path: params } }, options),
    },
  };
}

export type EnterprisePmSdk = ReturnType<typeof createEnterprisePmSdk>;
