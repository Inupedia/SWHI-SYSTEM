/* eslint-disable */
/**
 * Auto-generated callable SDK from contracts/openapi/legacy/enterprise-pm.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
import type { components, operations, paths } from "./enterprise-pm.js";
import { createRuoYiPageQuery, type RuoYiPageQueryInput } from "../../legacy/ruoyi.js";
import { createRuoYiTransport, type RuoYiCallOptions, type RuoYiTransport, type RuoYiTransportOptions } from "../../legacy/transport.js";

export type { components, operations, paths };

export type AttachmentBo = components['schemas']["AttachmentBo"];
export type CommentBo = components['schemas']["CommentBo"];
export type ConditionBo = components['schemas']["ConditionBo"];
export type ExternSetting = components['schemas']["ExternSetting"];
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
export type InstanceDetailVo = components['schemas']["InstanceDetailVo"];
export type InstanceProgress = components['schemas']["InstanceProgress"];
export type JSONObject = components['schemas']["JSONObject"];
export type JsonNode = components['schemas']["JsonNode"];
export type MapInteger = components['schemas']["MapInteger"];
export type MapListUserInfoBo = components['schemas']["MapListUserInfoBo"];
export type MapObject = components['schemas']["MapObject"];
export type NotifyType = components['schemas']["NotifyType"];
export type Operation = components['schemas']["Operation"];
export type OperationPerm = components['schemas']["OperationPerm"];
export type PageDataVoPmCollectTaskVo = components['schemas']["PageDataVoPmCollectTaskVo"];
export type PageDataVoPmDeliverableVo = components['schemas']["PageDataVoPmDeliverableVo"];
export type PageDataVoPmDocumentOverviewVo = components['schemas']["PageDataVoPmDocumentOverviewVo"];
export type PageDataVoPmEngineeringVo = components['schemas']["PageDataVoPmEngineeringVo"];
export type PageDataVoPmExchangeHandoverVo = components['schemas']["PageDataVoPmExchangeHandoverVo"];
export type PageDataVoPmMeetingVo = components['schemas']["PageDataVoPmMeetingVo"];
export type PageDataVoPmPlanNodeVo = components['schemas']["PageDataVoPmPlanNodeVo"];
export type PageDataVoPmProjectSpecialtyVo = components['schemas']["PageDataVoPmProjectSpecialtyVo"];
export type PageDataVoPmProjectVo = components['schemas']["PageDataVoPmProjectVo"];
export type PageDataVoPmProvideTaskVo = components['schemas']["PageDataVoPmProvideTaskVo"];
export type PageDataVoPmSourceMaterialVo = components['schemas']["PageDataVoPmSourceMaterialVo"];
export type PageDataVoPmSurveyAssigneeVo = components['schemas']["PageDataVoPmSurveyAssigneeVo"];
export type PageDataVoPmSurveyRecordVo = components['schemas']["PageDataVoPmSurveyRecordVo"];
export type PageDataVoPmTaskReviewVo = components['schemas']["PageDataVoPmTaskReviewVo"];
export type PageDataVoPmTimeAdjustmentVo = components['schemas']["PageDataVoPmTimeAdjustmentVo"];
export type PageDataVoPmWorkbenchItemVo = components['schemas']["PageDataVoPmWorkbenchItemVo"];
export type PageQueryBo = components['schemas']["PageQueryBo"];
export type PmApproverCandidateVo = components['schemas']["PmApproverCandidateVo"];
export type PmAttachmentVo = components['schemas']["PmAttachmentVo"];
export type PmBasemapConfigBo = components['schemas']["PmBasemapConfigBo"];
export type PmBasemapConfigVo = components['schemas']["PmBasemapConfigVo"];
export type PmCalendarItemVo = components['schemas']["PmCalendarItemVo"];
export type PmCalendarQueryBo = components['schemas']["PmCalendarQueryBo"];
export type PmCollectTask = components['schemas']["PmCollectTask"];
export type PmCollectTaskBo = components['schemas']["PmCollectTaskBo"];
export type PmCollectTaskImportVo = components['schemas']["PmCollectTaskImportVo"];
export type PmCollectTaskVo = components['schemas']["PmCollectTaskVo"];
export type PmDeliverable = components['schemas']["PmDeliverable"];
export type PmDeliverableBatchBo = components['schemas']["PmDeliverableBatchBo"];
export type PmDeliverableBatchVo = components['schemas']["PmDeliverableBatchVo"];
export type PmDeliverableBo = components['schemas']["PmDeliverableBo"];
export type PmDeliverableImportVo = components['schemas']["PmDeliverableImportVo"];
export type PmDeliverableVersionVo = components['schemas']["PmDeliverableVersionVo"];
export type PmDeliverableVo = components['schemas']["PmDeliverableVo"];
export type PmDocumentOverviewVo = components['schemas']["PmDocumentOverviewVo"];
export type PmEngineeringBo = components['schemas']["PmEngineeringBo"];
export type PmEngineeringImportVo = components['schemas']["PmEngineeringImportVo"];
export type PmEngineeringVo = components['schemas']["PmEngineeringVo"];
export type PmExchangeHandoverVo = components['schemas']["PmExchangeHandoverVo"];
export type PmExchangeProvideBo = components['schemas']["PmExchangeProvideBo"];
export type PmExchangeSignBo = components['schemas']["PmExchangeSignBo"];
export type PmExchangeSignLogVo = components['schemas']["PmExchangeSignLogVo"];
export type PmExchangeVersionVo = components['schemas']["PmExchangeVersionVo"];
export type PmMapImportBo = components['schemas']["PmMapImportBo"];
export type PmMapImportVo = components['schemas']["PmMapImportVo"];
export type PmMapLayerBo = components['schemas']["PmMapLayerBo"];
export type PmMapLayerVo = components['schemas']["PmMapLayerVo"];
export type PmMapLinkBo = components['schemas']["PmMapLinkBo"];
export type PmMapLinkNodeVo = components['schemas']["PmMapLinkNodeVo"];
export type PmMapLinkTreeVo = components['schemas']["PmMapLinkTreeVo"];
export type PmMapLinkVersionVo = components['schemas']["PmMapLinkVersionVo"];
export type PmMapObjectBo = components['schemas']["PmMapObjectBo"];
export type PmMapObjectLink = components['schemas']["PmMapObjectLink"];
export type PmMapObjectVo = components['schemas']["PmMapObjectVo"];
export type PmMapOverviewVo = components['schemas']["PmMapOverviewVo"];
export type PmMapPermissionVo = components['schemas']["PmMapPermissionVo"];
export type PmMapProjectDetailVo = components['schemas']["PmMapProjectDetailVo"];
export type PmMapProjectItemVo = components['schemas']["PmMapProjectItemVo"];
export type PmMapProjectQueryBo = components['schemas']["PmMapProjectQueryBo"];
export type PmMapSourceLinkItemVo = components['schemas']["PmMapSourceLinkItemVo"];
export type PmMapSourceLinksVo = components['schemas']["PmMapSourceLinksVo"];
export type PmMapSpaceVo = components['schemas']["PmMapSpaceVo"];
export type PmMeetingBo = components['schemas']["PmMeetingBo"];
export type PmMeetingVo = components['schemas']["PmMeetingVo"];
export type PmPlanNode = components['schemas']["PmPlanNode"];
export type PmPlanNodeBo = components['schemas']["PmPlanNodeBo"];
export type PmPlanNodeImportVo = components['schemas']["PmPlanNodeImportVo"];
export type PmPlanNodePackageBo = components['schemas']["PmPlanNodePackageBo"];
export type PmPlanNodeTaskBo = components['schemas']["PmPlanNodeTaskBo"];
export type PmPlanNodeVo = components['schemas']["PmPlanNodeVo"];
export type PmProjectBo = components['schemas']["PmProjectBo"];
export type PmProjectImportVo = components['schemas']["PmProjectImportVo"];
export type PmProjectRoleCandidateBo = components['schemas']["PmProjectRoleCandidateBo"];
export type PmProjectRoleCandidateVo = components['schemas']["PmProjectRoleCandidateVo"];
export type PmProjectSpecialty = components['schemas']["PmProjectSpecialty"];
export type PmProjectSpecialtyBo = components['schemas']["PmProjectSpecialtyBo"];
export type PmProjectSpecialtyImportVo = components['schemas']["PmProjectSpecialtyImportVo"];
export type PmProjectSpecialtyItem = components['schemas']["PmProjectSpecialtyItem"];
export type PmProjectSpecialtySaveBo = components['schemas']["PmProjectSpecialtySaveBo"];
export type PmProjectSpecialtyVo = components['schemas']["PmProjectSpecialtyVo"];
export type PmProjectStageBo = components['schemas']["PmProjectStageBo"];
export type PmProjectStageVo = components['schemas']["PmProjectStageVo"];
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
export type PmSourceFolder = components['schemas']["PmSourceFolder"];
export type PmSourceFolderBo = components['schemas']["PmSourceFolderBo"];
export type PmSourceFolderVo = components['schemas']["PmSourceFolderVo"];
export type PmSourceMaterial = components['schemas']["PmSourceMaterial"];
export type PmSourceMaterialBo = components['schemas']["PmSourceMaterialBo"];
export type PmSourceMaterialImportVo = components['schemas']["PmSourceMaterialImportVo"];
export type PmSourceMaterialRegisterBo = components['schemas']["PmSourceMaterialRegisterBo"];
export type PmSourceMaterialVo = components['schemas']["PmSourceMaterialVo"];
export type PmSpatialLinkBo = components['schemas']["PmSpatialLinkBo"];
export type PmSpecialtyVo = components['schemas']["PmSpecialtyVo"];
export type PmSurveyAssignee = components['schemas']["PmSurveyAssignee"];
export type PmSurveyAssigneeBo = components['schemas']["PmSurveyAssigneeBo"];
export type PmSurveyAssigneeImportVo = components['schemas']["PmSurveyAssigneeImportVo"];
export type PmSurveyAssigneeVo = components['schemas']["PmSurveyAssigneeVo"];
export type PmSurveyNotifyLogVo = components['schemas']["PmSurveyNotifyLogVo"];
export type PmSurveyRecord = components['schemas']["PmSurveyRecord"];
export type PmSurveyRecordBo = components['schemas']["PmSurveyRecordBo"];
export type PmSurveyRecordImportVo = components['schemas']["PmSurveyRecordImportVo"];
export type PmSurveyRecordVo = components['schemas']["PmSurveyRecordVo"];
export type PmTaskAssigneeBo = components['schemas']["PmTaskAssigneeBo"];
export type PmTaskGanttRowVo = components['schemas']["PmTaskGanttRowVo"];
export type PmTaskHandleBo = components['schemas']["PmTaskHandleBo"];
export type PmTaskHandleVo = components['schemas']["PmTaskHandleVo"];
export type PmTaskReplyBo = components['schemas']["PmTaskReplyBo"];
export type PmTaskReview = components['schemas']["PmTaskReview"];
export type PmTaskReviewBo = components['schemas']["PmTaskReviewBo"];
export type PmTaskReviewImportVo = components['schemas']["PmTaskReviewImportVo"];
export type PmTaskReviewVo = components['schemas']["PmTaskReviewVo"];
export type PmTaskStagePlanBo = components['schemas']["PmTaskStagePlanBo"];
export type PmTaskStagePlanVo = components['schemas']["PmTaskStagePlanVo"];
export type PmTimeAdjustmentBo = components['schemas']["PmTimeAdjustmentBo"];
export type PmTimeAdjustmentHandleBo = components['schemas']["PmTimeAdjustmentHandleBo"];
export type PmTimeAdjustmentVo = components['schemas']["PmTimeAdjustmentVo"];
export type PmWorkbenchItemVo = components['schemas']["PmWorkbenchItemVo"];
export type PmWorkbenchQueryBo = components['schemas']["PmWorkbenchQueryBo"];
export type PmWorkbenchSummaryVo = components['schemas']["PmWorkbenchSummaryVo"];
export type PmWorkflowCallbackBo = components['schemas']["PmWorkflowCallbackBo"];
export type PmWorkflowInstanceBo = components['schemas']["PmWorkflowInstanceBo"];
export type QueryBo = components['schemas']["QueryBo"];
export type RInstanceDetailVo = components['schemas']["RInstanceDetailVo"];
export type RJsonNode = components['schemas']["RJsonNode"];
export type RListLong = components['schemas']["RListLong"];
export type RListPmApproverCandidateVo = components['schemas']["RListPmApproverCandidateVo"];
export type RListPmBasemapConfigVo = components['schemas']["RListPmBasemapConfigVo"];
export type RListPmCalendarItemVo = components['schemas']["RListPmCalendarItemVo"];
export type RListPmCollectTaskImportVo = components['schemas']["RListPmCollectTaskImportVo"];
export type RListPmCollectTaskVo = components['schemas']["RListPmCollectTaskVo"];
export type RListPmDeliverableBatchVo = components['schemas']["RListPmDeliverableBatchVo"];
export type RListPmDeliverableImportVo = components['schemas']["RListPmDeliverableImportVo"];
export type RListPmDeliverableVersionVo = components['schemas']["RListPmDeliverableVersionVo"];
export type RListPmDeliverableVo = components['schemas']["RListPmDeliverableVo"];
export type RListPmEngineeringImportVo = components['schemas']["RListPmEngineeringImportVo"];
export type RListPmEngineeringVo = components['schemas']["RListPmEngineeringVo"];
export type RListPmMapLayerVo = components['schemas']["RListPmMapLayerVo"];
export type RListPmMapObjectVo = components['schemas']["RListPmMapObjectVo"];
export type RListPmPlanNodeImportVo = components['schemas']["RListPmPlanNodeImportVo"];
export type RListPmPlanNodeVo = components['schemas']["RListPmPlanNodeVo"];
export type RListPmProjectImportVo = components['schemas']["RListPmProjectImportVo"];
export type RListPmProjectRoleCandidateVo = components['schemas']["RListPmProjectRoleCandidateVo"];
export type RListPmProjectSpecialtyImportVo = components['schemas']["RListPmProjectSpecialtyImportVo"];
export type RListPmProjectSpecialtyVo = components['schemas']["RListPmProjectSpecialtyVo"];
export type RListPmProjectStageVo = components['schemas']["RListPmProjectStageVo"];
export type RListPmProjectVo = components['schemas']["RListPmProjectVo"];
export type RListPmProvideTaskImportVo = components['schemas']["RListPmProvideTaskImportVo"];
export type RListPmProvideTaskVo = components['schemas']["RListPmProvideTaskVo"];
export type RListPmSourceFolderVo = components['schemas']["RListPmSourceFolderVo"];
export type RListPmSourceMaterialImportVo = components['schemas']["RListPmSourceMaterialImportVo"];
export type RListPmSourceMaterialVo = components['schemas']["RListPmSourceMaterialVo"];
export type RListPmSpecialtyVo = components['schemas']["RListPmSpecialtyVo"];
export type RListPmSurveyAssigneeImportVo = components['schemas']["RListPmSurveyAssigneeImportVo"];
export type RListPmSurveyAssigneeVo = components['schemas']["RListPmSurveyAssigneeVo"];
export type RListPmSurveyNotifyLogVo = components['schemas']["RListPmSurveyNotifyLogVo"];
export type RListPmSurveyRecordImportVo = components['schemas']["RListPmSurveyRecordImportVo"];
export type RListPmSurveyRecordVo = components['schemas']["RListPmSurveyRecordVo"];
export type RListPmTaskGanttRowVo = components['schemas']["RListPmTaskGanttRowVo"];
export type RListPmTaskReviewImportVo = components['schemas']["RListPmTaskReviewImportVo"];
export type RListPmTaskReviewVo = components['schemas']["RListPmTaskReviewVo"];
export type RListPmTaskStagePlanVo = components['schemas']["RListPmTaskStagePlanVo"];
export type RListPmWorkbenchItemVo = components['schemas']["RListPmWorkbenchItemVo"];
export type RListString = components['schemas']["RListString"];
export type RPmBasemapConfigVo = components['schemas']["RPmBasemapConfigVo"];
export type RPmCollectTask = components['schemas']["RPmCollectTask"];
export type RPmCollectTaskVo = components['schemas']["RPmCollectTaskVo"];
export type RPmDeliverable = components['schemas']["RPmDeliverable"];
export type RPmDeliverableVersionVo = components['schemas']["RPmDeliverableVersionVo"];
export type RPmDeliverableVo = components['schemas']["RPmDeliverableVo"];
export type RPmEngineeringVo = components['schemas']["RPmEngineeringVo"];
export type RPmExchangeHandoverVo = components['schemas']["RPmExchangeHandoverVo"];
export type RPmMapImportVo = components['schemas']["RPmMapImportVo"];
export type RPmMapLayerVo = components['schemas']["RPmMapLayerVo"];
export type RPmMapLinkNodeVo = components['schemas']["RPmMapLinkNodeVo"];
export type RPmMapLinkTreeVo = components['schemas']["RPmMapLinkTreeVo"];
export type RPmMapObjectLink = components['schemas']["RPmMapObjectLink"];
export type RPmMapObjectVo = components['schemas']["RPmMapObjectVo"];
export type RPmMapOverviewVo = components['schemas']["RPmMapOverviewVo"];
export type RPmMapProjectDetailVo = components['schemas']["RPmMapProjectDetailVo"];
export type RPmMapSourceLinksVo = components['schemas']["RPmMapSourceLinksVo"];
export type RPmMapSpaceVo = components['schemas']["RPmMapSpaceVo"];
export type RPmMeetingVo = components['schemas']["RPmMeetingVo"];
export type RPmPlanNode = components['schemas']["RPmPlanNode"];
export type RPmPlanNodeVo = components['schemas']["RPmPlanNodeVo"];
export type RPmProjectRoleCandidateVo = components['schemas']["RPmProjectRoleCandidateVo"];
export type RPmProjectSpecialty = components['schemas']["RPmProjectSpecialty"];
export type RPmProjectSpecialtyVo = components['schemas']["RPmProjectSpecialtyVo"];
export type RPmProjectStageVo = components['schemas']["RPmProjectStageVo"];
export type RPmProjectTeamVo = components['schemas']["RPmProjectTeamVo"];
export type RPmProjectVo = components['schemas']["RPmProjectVo"];
export type RPmProvideTask = components['schemas']["RPmProvideTask"];
export type RPmProvideTaskVo = components['schemas']["RPmProvideTaskVo"];
export type RPmSourceFileVersionVo = components['schemas']["RPmSourceFileVersionVo"];
export type RPmSourceFolder = components['schemas']["RPmSourceFolder"];
export type RPmSourceMaterial = components['schemas']["RPmSourceMaterial"];
export type RPmSourceMaterialVo = components['schemas']["RPmSourceMaterialVo"];
export type RPmSurveyAssignee = components['schemas']["RPmSurveyAssignee"];
export type RPmSurveyAssigneeVo = components['schemas']["RPmSurveyAssigneeVo"];
export type RPmSurveyNotifyLogVo = components['schemas']["RPmSurveyNotifyLogVo"];
export type RPmSurveyRecord = components['schemas']["RPmSurveyRecord"];
export type RPmSurveyRecordVo = components['schemas']["RPmSurveyRecordVo"];
export type RPmTaskHandleVo = components['schemas']["RPmTaskHandleVo"];
export type RPmTaskReview = components['schemas']["RPmTaskReview"];
export type RPmTaskReviewVo = components['schemas']["RPmTaskReviewVo"];
export type RPmTimeAdjustmentVo = components['schemas']["RPmTimeAdjustmentVo"];
export type RPmWorkbenchSummaryVo = components['schemas']["RPmWorkbenchSummaryVo"];
export type RStartProcessInstanceVo = components['schemas']["RStartProcessInstanceVo"];
export type RString = components['schemas']["RString"];
export type RVoid = components['schemas']["RVoid"];
export type StageItem = components['schemas']["StageItem"];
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
export type TaskItem = components['schemas']["TaskItem"];
export type TemplateNotify = components['schemas']["TemplateNotify"];
export type UserInfo = components['schemas']["UserInfo"];
export type UserInfoBo = components['schemas']["UserInfoBo"];
export type WorkflowUserInfoVO = components['schemas']["WorkflowUserInfoVO"];
export type key = components['schemas']["key"];
export type key3 = components['schemas']["key3"];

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
      /** 分页查询项目成果交付归档列表 (POST /sw-pm/deliverable/archive) */
      archive: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/deliverable/archive"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmDeliverableVo"]['rows']>[number]>("post", "/api/v1/ext/pm/deliverable/archive", { body: createRuoYiPageQuery(body) }, options),
      /** 按指定版本执行归档操作并生成归档记录 (POST /sw-pm/deliverable/archiveAction) */
      archiveAction: (body?: NonNullable<paths["/api/v1/ext/pm/deliverable/archiveAction"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableBatchVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/archiveAction", body !== undefined ? { body } : undefined, options),
      /** 查询交付/归档批次明细（供标准表单带入明细、数量及锁定版本） (POST /sw-pm/deliverable/batchDetails) */
      batchDetails: (body?: NonNullable<paths["/api/v1/ext/pm/deliverable/batchDetails"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableBatchVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/batchDetails", body !== undefined ? { body } : undefined, options),
      /** 通用根据ID删除数据 (POST /sw-pm/deliverable/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/deliverable/v1/delete", { body }, options),
      /** 按指定版本执行交付操作并生成交付批次 (POST /sw-pm/deliverable/deliver) */
      deliver: (body?: NonNullable<paths["/api/v1/ext/pm/deliverable/deliver"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableBatchVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/deliver", body !== undefined ? { body } : undefined, options),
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
      /** 分页查询待处理成果列表 (POST /sw-pm/deliverable/pending) */
      pending: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/deliverable/pending"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmDeliverableVo"]['rows']>[number]>("post", "/api/v1/ext/pm/deliverable/pending", { body: createRuoYiPageQuery(body) }, options),
      /** 只读打印指定成果版本 (POST /sw-pm/deliverable/print) */
      print: (body?: NonNullable<paths["/api/v1/ext/pm/deliverable/print"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverableVersionVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/print", body !== undefined ? { body } : undefined, options),
      /** 通用修改数据 (POST /sw-pm/deliverable/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/deliverable/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverable"]['data']>>("post", "/api/v1/ext/pm/deliverable/v1/update", { body }, options),
      /** 专业负责人上传或修订成果新版本 (POST /sw-pm/deliverable/version) */
      version: (body?: NonNullable<paths["/api/v1/ext/pm/deliverable/version"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmDeliverableVo"]['data']>>("post", "/api/v1/ext/pm/deliverable/version", body !== undefined ? { body } : undefined, options),
      /** 查看成果全部历史版本（新版本在前） (POST /sw-pm/deliverable/versions) */
      versions: (body?: NonNullable<paths["/api/v1/ext/pm/deliverable/versions"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmDeliverableVersionVo"]['data']>[number]>("post", "/api/v1/ext/pm/deliverable/versions", body !== undefined ? { body } : undefined, options),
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
    documentOverview: {
      /** 资料总览只读聚合查询 (POST /sw-pm/documentOverview/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/documentOverview/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmDocumentOverviewVo"]['rows']>[number]>("post", "/api/v1/ext/pm/documentOverview/page", { body: createRuoYiPageQuery(body) }, options),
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
    exchange: {
      /** 查看本专业负责的收资工作包 (POST /sw-pm/exchange/collect/packages) */
      collectPackages: (body?: NonNullable<paths["/api/v1/ext/pm/exchange/collect/packages"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/exchange/collect/packages", body !== undefined ? { body } : undefined, options),
      /** 分页查询本专业接收的收资交接列表（与提资侧共享同一记录） (POST /sw-pm/exchange/collect/page) */
      collectPage: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/exchange/collect/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmExchangeHandoverVo"]['rows']>[number]>("post", "/api/v1/ext/pm/exchange/collect/page", { body: createRuoYiPageQuery(body) }, options),
      /** 收资侧按具体版本号签收或退回 (POST /sw-pm/exchange/collect/sign) */
      collectSign: (body?: NonNullable<paths["/api/v1/ext/pm/exchange/collect/sign"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmExchangeHandoverVo"]['data']>>("post", "/api/v1/ext/pm/exchange/collect/sign", body !== undefined ? { body } : undefined, options),
      /** 查看跨专业交接详情（含全部版本与签收退回历史） (POST /sw-pm/exchange/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/exchange/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmExchangeHandoverVo"]['data']>>("post", "/api/v1/ext/pm/exchange/details", body !== undefined ? { body } : undefined, options),
      /** 查看本专业负责的提资工作包 (POST /sw-pm/exchange/provide/packages) */
      providePackages: (body?: NonNullable<paths["/api/v1/ext/pm/exchange/provide/packages"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/exchange/provide/packages", body !== undefined ? { body } : undefined, options),
      /** 分页查询本专业提供的提资交接列表 (POST /sw-pm/exchange/provide/page) */
      providePage: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/exchange/provide/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmExchangeHandoverVo"]['rows']>[number]>("post", "/api/v1/ext/pm/exchange/provide/page", { body: createRuoYiPageQuery(body) }, options),
      /** 保存提资草稿 (POST /sw-pm/exchange/provide/saveDraft) */
      provideSaveDraft: (body?: NonNullable<paths["/api/v1/ext/pm/exchange/provide/saveDraft"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmExchangeHandoverVo"]['data']>>("post", "/api/v1/ext/pm/exchange/provide/saveDraft", body !== undefined ? { body } : undefined, options),
      /** 正式发送提资或修订发送新版本 (POST /sw-pm/exchange/provide/send) */
      provideSend: (body?: NonNullable<paths["/api/v1/ext/pm/exchange/provide/send"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmExchangeHandoverVo"]['data']>>("post", "/api/v1/ext/pm/exchange/provide/send", body !== undefined ? { body } : undefined, options),
    },
    hello: {
      /** 探活并回显当前登录用户 (GET /sw-pm/hello/) */
      get: (options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RString"]['data']>>("get", "/api/v1/ext/pm/hello/", undefined, options),
    },
    map: {
      /** 查询底图服务配置列表（授权参数已掩码脱敏） (POST /sw-pm/map/basemap/list) */
      basemapList: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmBasemapConfigVo"]['data']>[number]>("post", "/api/v1/ext/pm/map/basemap/list", undefined, options),
      /** 恢复默认底图设置 (POST /sw-pm/map/basemap/resetDefault) */
      basemapResetDefault: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmBasemapConfigVo"]['data']>[number]>("post", "/api/v1/ext/pm/map/basemap/resetDefault", undefined, options),
      /** 保存底图服务配置（天地图等授权参数支持脱敏回显） (POST /sw-pm/map/basemap/save) */
      basemapSave: (body?: NonNullable<paths["/api/v1/ext/pm/map/basemap/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmBasemapConfigVo"]['data']>>("post", "/api/v1/ext/pm/map/basemap/save", body !== undefined ? { body } : undefined, options),
      /** 检测底图服务连通性 (POST /sw-pm/map/basemap/test) */
      basemapTest: (body?: NonNullable<paths["/api/v1/ext/pm/map/basemap/test"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmBasemapConfigVo"]['data']>>("post", "/api/v1/ext/pm/map/basemap/test", body !== undefined ? { body } : undefined, options),
      /** 新建图层或子图层 (POST /sw-pm/map/layer/add) */
      layerAdd: (body?: NonNullable<paths["/api/v1/ext/pm/map/layer/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapLayerVo"]['data']>>("post", "/api/v1/ext/pm/map/layer/add", body !== undefined ? { body } : undefined, options),
      /** 删除空图层 (POST /sw-pm/map/layer/delete) */
      layerDelete: (body?: NonNullable<paths["/api/v1/ext/pm/map/layer/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/map/layer/delete", body !== undefined ? { body } : undefined, options),
      /** 向图层导入 GeoJSON 或图片 (POST /sw-pm/map/layer/import) */
      layerImport: (body?: NonNullable<paths["/api/v1/ext/pm/map/layer/import"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapImportVo"]['data']>>("post", "/api/v1/ext/pm/map/layer/import", body !== undefined ? { body } : undefined, options),
      /** 调整同级图层叠加顺序 (POST /sw-pm/map/layer/reorder) */
      layerReorder: (body?: NonNullable<paths["/api/v1/ext/pm/map/layer/reorder"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmMapLayerVo"]['data']>[number]>("post", "/api/v1/ext/pm/map/layer/reorder", body !== undefined ? { body } : undefined, options),
      /** 查询图层树 (POST /sw-pm/map/layer/tree) */
      layerTree: (body?: NonNullable<paths["/api/v1/ext/pm/map/layer/tree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmMapLayerVo"]['data']>[number]>("post", "/api/v1/ext/pm/map/layer/tree", body !== undefined ? { body } : undefined, options),
      /** 修改图层名称、显隐、透明度和可写状态 (POST /sw-pm/map/layer/update) */
      layerUpdate: (body?: NonNullable<paths["/api/v1/ext/pm/map/layer/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapLayerVo"]['data']>>("post", "/api/v1/ext/pm/map/layer/update", body !== undefined ? { body } : undefined, options),
      /** 添加空间对象关联 (POST /sw-pm/map/link/add) */
      linkAdd: (body?: NonNullable<paths["/api/v1/ext/pm/map/link/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapObjectLink"]['data']>>("post", "/api/v1/ext/pm/map/link/add", body !== undefined ? { body } : undefined, options),
      /** 查询业务记录已关联的空间对象 (POST /sw-pm/map/link/bySource) */
      linkBySource: (body?: NonNullable<paths["/api/v1/ext/pm/map/link/bySource"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapSourceLinksVo"]['data']>>("post", "/api/v1/ext/pm/map/link/bySource", body !== undefined ? { body } : undefined, options),
      /** 查询可关联的业务目录 (POST /sw-pm/map/link/catalog) */
      linkCatalog: (body?: NonNullable<paths["/api/v1/ext/pm/map/link/catalog"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapLinkNodeVo"]['data']>>("post", "/api/v1/ext/pm/map/link/catalog", body !== undefined ? { body } : undefined, options),
      /** 解除空间对象关联 (POST /sw-pm/map/link/remove) */
      linkRemove: (body?: NonNullable<paths["/api/v1/ext/pm/map/link/remove"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/map/link/remove", body !== undefined ? { body } : undefined, options),
      /** 新增空间对象 (POST /sw-pm/map/object/add) */
      objectAdd: (body?: NonNullable<paths["/api/v1/ext/pm/map/object/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapObjectVo"]['data']>>("post", "/api/v1/ext/pm/map/object/add", body !== undefined ? { body } : undefined, options),
      /** 删除空间对象及其关联 (POST /sw-pm/map/object/delete) */
      objectDelete: (body?: NonNullable<paths["/api/v1/ext/pm/map/object/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/map/object/delete", body !== undefined ? { body } : undefined, options),
      /** 查询空间对象详情 (POST /sw-pm/map/object/detail) */
      objectDetail: (body?: NonNullable<paths["/api/v1/ext/pm/map/object/detail"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapObjectVo"]['data']>>("post", "/api/v1/ext/pm/map/object/detail", body !== undefined ? { body } : undefined, options),
      /** 查询空间对象的三棵关联树 (POST /sw-pm/map/object/links) */
      objectLinks: (body?: NonNullable<paths["/api/v1/ext/pm/map/object/links"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapLinkTreeVo"]['data']>>("post", "/api/v1/ext/pm/map/object/links", body !== undefined ? { body } : undefined, options),
      /** 查询项目阶段的空间对象 (POST /sw-pm/map/object/list) */
      objectList: (body?: NonNullable<paths["/api/v1/ext/pm/map/object/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmMapObjectVo"]['data']>[number]>("post", "/api/v1/ext/pm/map/object/list", body !== undefined ? { body } : undefined, options),
      /** 修改空间对象属性或几何 (POST /sw-pm/map/object/update) */
      objectUpdate: (body?: NonNullable<paths["/api/v1/ext/pm/map/object/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapObjectVo"]['data']>>("post", "/api/v1/ext/pm/map/object/update", body !== undefined ? { body } : undefined, options),
      /** 查询单项目地图详情（含建设阶段与踏勘点位） (POST /sw-pm/map/project/detail) */
      projectDetail: (body?: NonNullable<paths["/api/v1/ext/pm/map/project/detail"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapProjectDetailVo"]['data']>>("post", "/api/v1/ext/pm/map/project/detail", body !== undefined ? { body } : undefined, options),
      /** 查询全局一张图项目点位清单及数量统计 (POST /sw-pm/map/projects) */
      projects: (body?: NonNullable<paths["/api/v1/ext/pm/map/projects"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapOverviewVo"]['data']>>("post", "/api/v1/ext/pm/map/projects", body !== undefined ? { body } : undefined, options),
      /** 查询项目阶段空间地图 (POST /sw-pm/map/space/detail) */
      spaceDetail: (body?: NonNullable<paths["/api/v1/ext/pm/map/space/detail"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMapSpaceVo"]['data']>>("post", "/api/v1/ext/pm/map/space/detail", body !== undefined ? { body } : undefined, options),
    },
    meeting: {
      /** 新增会议事项 (POST /sw-pm/meeting/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/meeting/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMeetingVo"]['data']>>("post", "/api/v1/ext/pm/meeting/add", body !== undefined ? { body } : undefined, options),
      /** 取消会议事项 (POST /sw-pm/meeting/cancel) */
      cancel: (body?: NonNullable<paths["/api/v1/ext/pm/meeting/cancel"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMeetingVo"]['data']>>("post", "/api/v1/ext/pm/meeting/cancel", body !== undefined ? { body } : undefined, options),
      /** 查看会议详情 (POST /sw-pm/meeting/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/meeting/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMeetingVo"]['data']>>("post", "/api/v1/ext/pm/meeting/details", body !== undefined ? { body } : undefined, options),
      /** 分页查询会议列表 (POST /sw-pm/meeting/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/meeting/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmMeetingVo"]['rows']>[number]>("post", "/api/v1/ext/pm/meeting/page", { body: createRuoYiPageQuery(body) }, options),
      /** 编辑会议事项 (POST /sw-pm/meeting/update) */
      update: (body?: NonNullable<paths["/api/v1/ext/pm/meeting/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmMeetingVo"]['data']>>("post", "/api/v1/ext/pm/meeting/update", body !== undefined ? { body } : undefined, options),
    },
    planNode: {
      /** 新增分组/时间控制节点/里程碑 (POST /sw-pm/planNode/v1/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/add", body !== undefined ? { body } : undefined, options),
      /** 删除空分组 (POST /sw-pm/planNode/v1/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/planNode/v1/delete", body !== undefined ? { body } : undefined, options),
      /** 查看策划节点详情 (POST /sw-pm/planNode/v1/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNodeVo"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/details", body !== undefined ? { body } : undefined, options),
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
      /** 保存专业工作包 (POST /sw-pm/planNode/package) */
      package: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/package"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/package", body !== undefined ? { body } : undefined, options),
      /** 分页查询策划节点 (POST /sw-pm/planNode/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/planNode/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmPlanNodeVo"]['rows']>[number]>("post", "/api/v1/ext/pm/planNode/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/planNode/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/planNode/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/planNode/v1/pdf/download", { params: { query } }, options),
      /** 保存设计子任务 (POST /sw-pm/planNode/task) */
      task: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/task"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/task", body !== undefined ? { body } : undefined, options),
      /** 指定设计人、校核人、审查人 (POST /sw-pm/planNode/task/assignees) */
      taskAssignees: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/task/assignees"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskHandleVo"]['data']>>("post", "/api/v1/ext/pm/planNode/task/assignees", body !== undefined ? { body } : undefined, options),
      /** 查询项目分阶段甘特视图 (POST /sw-pm/planNode/task/gantt) */
      taskGantt: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/task/gantt"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmTaskGanttRowVo"]['data']>[number]>("post", "/api/v1/ext/pm/planNode/task/gantt", body !== undefined ? { body } : undefined, options),
      /** 设计任务办理（提交或退回） (POST /sw-pm/planNode/task/handle) */
      taskHandle: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/task/handle"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskHandleVo"]['data']>>("post", "/api/v1/ext/pm/planNode/task/handle", body !== undefined ? { body } : undefined, options),
      /** 保存设计/校核/审查分阶段甘特计划 (POST /sw-pm/planNode/task/stagePlans/save) */
      taskStagePlansSave: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/task/stagePlans/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmTaskStagePlanVo"]['data']>[number]>("post", "/api/v1/ext/pm/planNode/task/stagePlans/save", body !== undefined ? { body } : undefined, options),
      /** 查看项目整棵策划树 (POST /sw-pm/planNode/tree) */
      tree: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/tree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmPlanNodeVo"]['data']>[number]>("post", "/api/v1/ext/pm/planNode/tree", body !== undefined ? { body } : undefined, options),
      /** 修改分组/时间控制节点/里程碑 (POST /sw-pm/planNode/v1/update) */
      update: (body?: NonNullable<paths["/api/v1/ext/pm/planNode/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmPlanNode"]['data']>>("post", "/api/v1/ext/pm/planNode/v1/update", body !== undefined ? { body } : undefined, options),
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
      /** 在工程下建立项目（保存立项草稿） (POST /sw-pm/project/v1/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/add", body !== undefined ? { body } : undefined, options),
      /** 分页查询全部项目 (POST /sw-pm/project/v1/allPage) */
      allPage: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/project/v1/allPage"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmProjectVo"]['rows']>[number]>("post", "/api/v1/ext/pm/project/v1/allPage", { body: createRuoYiPageQuery(body) }, options),
      /** 查询自定义负责审批候选人 (POST /sw-pm/project/v1/approverCandidates) */
      approverCandidates: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/approverCandidates"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmApproverCandidateVo"]['data']>[number]>("post", "/api/v1/ext/pm/project/v1/approverCandidates", body !== undefined ? { body } : undefined, options),
      /** 删除项目（本期不支持） (POST /sw-pm/project/v1/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/project/v1/delete", body !== undefined ? { body } : undefined, options),
      /** 查询任务单设计阶段选项 (POST /sw-pm/project/v1/designStageOptions) */
      designStageOptions: (options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListString"]['data']>[number]>("post", "/api/v1/ext/pm/project/v1/designStageOptions", undefined, options),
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
      /** 分页查询全部项目 (POST /sw-pm/project/v1/list) */
      v1List: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/project/v1/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmProjectVo"]['rows']>[number]>("post", "/api/v1/ext/pm/project/v1/list", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转word文件 (GET /sw-pm/project/v1/word/download) */
      wordDownload: (query: NonNullable<paths["/api/v1/ext/pm/project/v1/word/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/project/v1/word/download", { params: { query } }, options),
      /** 同意立项审批 (POST /sw-pm/project/v1/workflow/agree) */
      workflowAgree: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/agree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/project/v1/workflow/agree", body !== undefined ? { body } : undefined, options),
      /** 流程引擎 HTTP 触发器回调 (POST /sw-pm/project/v1/workflow/callback) */
      workflowCallback: (input?: { header?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/callback"]["post"]['parameters']['header']>; body?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/callback"]["post"]['requestBody']>['content']["application/json"] }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/callback", { params: { ...(input?.header !== undefined ? { header: input.header } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
      /** 查询立项流程实例详情 (POST /sw-pm/project/v1/workflow/detail) */
      workflowDetail: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/detail"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RInstanceDetailVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/detail", body !== undefined ? { body } : undefined, options),
      /** 拒绝或驳回立项审批 (POST /sw-pm/project/v1/workflow/refuse) */
      workflowRefuse: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/refuse"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/project/v1/workflow/refuse", body !== undefined ? { body } : undefined, options),
      /** 发起立项审批流程 (POST /sw-pm/project/v1/workflow/start) */
      workflowStart: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/start"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RStartProcessInstanceVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/start", body !== undefined ? { body } : undefined, options),
      /** 同步立项流程状态 (POST /sw-pm/project/v1/workflow/sync) */
      workflowSync: (body?: NonNullable<paths["/api/v1/ext/pm/project/v1/workflow/sync"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectVo"]['data']>>("post", "/api/v1/ext/pm/project/v1/workflow/sync", body !== undefined ? { body } : undefined, options),
    },
    projectRoleCandidate: {
      /** 移除岗位候选人 (POST /sw-pm/projectRoleCandidate/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/projectRoleCandidate/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/projectRoleCandidate/delete", body !== undefined ? { body } : undefined, options),
      /** 查询项目岗位候选人列表 (POST /sw-pm/projectRoleCandidate/list) */
      list: (body?: NonNullable<paths["/api/v1/ext/pm/projectRoleCandidate/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectRoleCandidateVo"]['data']>[number]>("post", "/api/v1/ext/pm/projectRoleCandidate/list", body !== undefined ? { body } : undefined, options),
      /** 配置本专业设计/校核/审查岗位候选人 (POST /sw-pm/projectRoleCandidate/save) */
      save: (body?: NonNullable<paths["/api/v1/ext/pm/projectRoleCandidate/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectRoleCandidateVo"]['data']>>("post", "/api/v1/ext/pm/projectRoleCandidate/save", body !== undefined ? { body } : undefined, options),
    },
    projectSpecialty: {
      /** 通用新增数据 (POST /sw-pm/projectSpecialty/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectSpecialty"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/add", { body }, options),
      /** 查看当前在用项目团队 (POST /sw-pm/projectSpecialty/current) */
      current: (body?: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/current"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectTeamVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/current", body !== undefined ? { body } : undefined, options),
      /** 通用根据ID删除数据 (POST /sw-pm/projectSpecialty/v1/delete) */
      delete: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/projectSpecialty/v1/delete", { body }, options),
      /** 通用根据ID查询详情 (POST /sw-pm/projectSpecialty/v1/details) */
      details: (body: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectSpecialtyVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/v1/details", { body }, options),
      /** 通用导出数据 (POST /sw-pm/projectSpecialty/v1/export) */
      export: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/projectSpecialty/v1/export"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.blob("post", "/api/v1/ext/pm/projectSpecialty/v1/export", { body: createRuoYiPageQuery(body) }, options),
      /** 查看专业负责人历史任命与交接记录 (POST /sw-pm/projectSpecialty/history) */
      history: (body?: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/history"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectSpecialtyVo"]['data']>[number]>("post", "/api/v1/ext/pm/projectSpecialty/history", body !== undefined ? { body } : undefined, options),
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
      /** 保存项目参与专业及唯一有效负责人 (POST /sw-pm/projectSpecialty/save) */
      save: (body?: NonNullable<paths["/api/v1/ext/pm/projectSpecialty/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectTeamVo"]['data']>>("post", "/api/v1/ext/pm/projectSpecialty/save", body !== undefined ? { body } : undefined, options),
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
    projectStage: {
      /** 追加项目建设阶段 (POST /sw-pm/projectStage/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/projectStage/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmProjectStageVo"]['data']>>("post", "/api/v1/ext/pm/projectStage/add", body !== undefined ? { body } : undefined, options),
      /** 查询项目建设阶段 (POST /sw-pm/projectStage/list) */
      list: (body?: NonNullable<paths["/api/v1/ext/pm/projectStage/list"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmProjectStageVo"]['data']>[number]>("post", "/api/v1/ext/pm/projectStage/list", body !== undefined ? { body } : undefined, options),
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
    sourceFolder: {
      /** 新增材料目录 (POST /sw-pm/sourceFolder/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/sourceFolder/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceFolder"]['data']>>("post", "/api/v1/ext/pm/sourceFolder/add", body !== undefined ? { body } : undefined, options),
      /** 删除空材料目录 (POST /sw-pm/sourceFolder/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/sourceFolder/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/sourceFolder/delete", body !== undefined ? { body } : undefined, options),
      /** 移动材料目录 (POST /sw-pm/sourceFolder/move) */
      move: (body?: NonNullable<paths["/api/v1/ext/pm/sourceFolder/move"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceFolder"]['data']>>("post", "/api/v1/ext/pm/sourceFolder/move", body !== undefined ? { body } : undefined, options),
      /** 查询项目来源材料树状目录（商务/设计） (POST /sw-pm/sourceFolder/tree) */
      tree: (body?: NonNullable<paths["/api/v1/ext/pm/sourceFolder/tree"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSourceFolderVo"]['data']>[number]>("post", "/api/v1/ext/pm/sourceFolder/tree", body !== undefined ? { body } : undefined, options),
      /** 修改材料目录 (POST /sw-pm/sourceFolder/update) */
      update: (body?: NonNullable<paths["/api/v1/ext/pm/sourceFolder/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceFolder"]['data']>>("post", "/api/v1/ext/pm/sourceFolder/update", body !== undefined ? { body } : undefined, options),
    },
    sourceMaterial: {
      /** 通用新增数据 (POST /sw-pm/sourceMaterial/v1/add) */
      add: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterial"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/add", { body }, options),
      /** 删除来源材料 (POST /sw-pm/sourceMaterial/v1/delete) */
      delete: (body?: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/delete"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.void("post", "/api/v1/ext/pm/sourceMaterial/v1/delete", body !== undefined ? { body } : undefined, options),
      /** 查看来源材料详情及全部文件版本 (POST /sw-pm/sourceMaterial/v1/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterialVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/details", body !== undefined ? { body } : undefined, options),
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
      /** 分页查询来源材料列表 (POST /sw-pm/sourceMaterial/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmSourceMaterialVo"]['rows']>[number]>("post", "/api/v1/ext/pm/sourceMaterial/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/sourceMaterial/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/sourceMaterial/v1/pdf/download", { params: { query } }, options),
      /** 登记来源材料 (POST /sw-pm/sourceMaterial/register) */
      register: (body?: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/register"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterialVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/register", body !== undefined ? { body } : undefined, options),
      /** 通用修改数据 (POST /sw-pm/sourceMaterial/v1/update) */
      update: (body: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/v1/update"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceMaterial"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/v1/update", { body }, options),
      /** 来源文件换版 (POST /sw-pm/sourceMaterial/version) */
      version: (body?: NonNullable<paths["/api/v1/ext/pm/sourceMaterial/version"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSourceFileVersionVo"]['data']>>("post", "/api/v1/ext/pm/sourceMaterial/version", body !== undefined ? { body } : undefined, options),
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
      /** 查询可选专业字典（pm_specialty） (GET /sw-pm/specialty/list) */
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
      /** 设总一键踏勘再通知（第 2 次通知留痕，不重复建工作包） (POST /sw-pm/surveyAssignee/notify) */
      notify: (body?: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/notify"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyNotifyLogVo"]['data']>>("post", "/api/v1/ext/pm/surveyAssignee/notify", body !== undefined ? { body } : undefined, options),
      /** 查看踏勘工作包的两次通知记录 (POST /sw-pm/surveyAssignee/notifyLogs) */
      notifyLogs: (body?: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/notifyLogs"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmSurveyNotifyLogVo"]['data']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/notifyLogs", body !== undefined ? { body } : undefined, options),
      /** 通用分页查询接口 (POST /sw-pm/surveyAssignee/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmSurveyAssigneeVo"]['rows']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/surveyAssignee/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/surveyAssignee/v1/pdf/download", { params: { query } }, options),
      /** 专业负责人选择踏勘人员并发送第 1 次通知 (POST /sw-pm/surveyAssignee/save) */
      save: (body?: NonNullable<paths["/api/v1/ext/pm/surveyAssignee/save"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListLong"]['data']>[number]>("post", "/api/v1/ext/pm/surveyAssignee/save", body !== undefined ? { body } : undefined, options),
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
      /** 踏勘人员填写独立踏勘记录（支持经纬度与附件） (POST /sw-pm/surveyRecord/v1/add) */
      add: (body?: NonNullable<paths["/api/v1/ext/pm/surveyRecord/v1/add"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmSurveyRecord"]['data']>>("post", "/api/v1/ext/pm/surveyRecord/v1/add", body !== undefined ? { body } : undefined, options),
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
      /** 分页查看踏勘记录列表 (POST /sw-pm/surveyRecord/v1/page) */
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
      /** 查看单条校审记录详情 (POST /sw-pm/taskReview/v1/details) */
      details: (body?: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/details"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskReviewVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/v1/details", body !== undefined ? { body } : undefined, options),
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
      /** 分页查看子任务各轮校审意见与整改回复 (POST /sw-pm/taskReview/v1/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/taskReview/v1/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmTaskReviewVo"]['rows']>[number]>("post", "/api/v1/ext/pm/taskReview/v1/page", { body: createRuoYiPageQuery(body) }, options),
      /** 通用数据转pdf文件 (GET /sw-pm/taskReview/v1/pdf/download) */
      pdfDownload: (query: NonNullable<paths["/api/v1/ext/pm/taskReview/v1/pdf/download"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/pm/taskReview/v1/pdf/download", { params: { query } }, options),
      /** 设计人填写校审整改回复 (POST /sw-pm/taskReview/reply) */
      reply: (body?: NonNullable<paths["/api/v1/ext/pm/taskReview/reply"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTaskReviewVo"]['data']>>("post", "/api/v1/ext/pm/taskReview/reply", body !== undefined ? { body } : undefined, options),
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
    timeAdjustment: {
      /** 受影响人员确认已采纳的时间调整 (POST /sw-pm/timeAdjustment/confirm) */
      confirm: (body?: NonNullable<paths["/api/v1/ext/pm/timeAdjustment/confirm"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTimeAdjustmentVo"]['data']>>("post", "/api/v1/ext/pm/timeAdjustment/confirm", body !== undefined ? { body } : undefined, options),
      /** 处理时间调整建议（采纳、退回、转计划变更、生效） (POST /sw-pm/timeAdjustment/handle) */
      handle: (body?: NonNullable<paths["/api/v1/ext/pm/timeAdjustment/handle"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTimeAdjustmentVo"]['data']>>("post", "/api/v1/ext/pm/timeAdjustment/handle", body !== undefined ? { body } : undefined, options),
      /** 分页查询时间调整建议记录 (POST /sw-pm/timeAdjustment/page) */
      page: (body?: RuoYiPageQueryInput | NonNullable<paths["/api/v1/ext/pm/timeAdjustment/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmTimeAdjustmentVo"]['rows']>[number]>("post", "/api/v1/ext/pm/timeAdjustment/page", { body: createRuoYiPageQuery(body) }, options),
      /** 提出时间调整建议 (POST /sw-pm/timeAdjustment/submit) */
      submit: (body?: NonNullable<paths["/api/v1/ext/pm/timeAdjustment/submit"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmTimeAdjustmentVo"]['data']>>("post", "/api/v1/ext/pm/timeAdjustment/submit", body !== undefined ? { body } : undefined, options),
    },
    v1: {
      /** 获取配置文件内容 (GET /sw-pm/v1/config/{configName}) */
      configByConfigName: (params: NonNullable<paths["/api/v1/ext/pm/v1/config/{configName}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RJsonNode"]['data']>>("get", "/api/v1/ext/pm/v1/config/{configName}", { params: { path: params } }, options),
    },
    workbench: {
      /** 查询工作台日历事项 (POST /sw-pm/workbench/calendar) */
      calendar: (body?: NonNullable<paths["/api/v1/ext/pm/workbench/calendar"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmCalendarItemVo"]['data']>[number]>("post", "/api/v1/ext/pm/workbench/calendar", body !== undefined ? { body } : undefined, options),
      /** 分页查询我的已办事项 (POST /sw-pm/workbench/done/page) */
      donePage: (body?: NonNullable<paths["/api/v1/ext/pm/workbench/done/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmWorkbenchItemVo"]['rows']>[number]>("post", "/api/v1/ext/pm/workbench/done/page", body !== undefined ? { body } : undefined, options),
      /** 查询工作台待办/已办事项列表 (POST /sw-pm/workbench/items) */
      items: (body?: NonNullable<paths["/api/v1/ext/pm/workbench/items"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListPmWorkbenchItemVo"]['data']>[number]>("post", "/api/v1/ext/pm/workbench/items", body !== undefined ? { body } : undefined, options),
      /** 查询工作台概览统计 (POST /sw-pm/workbench/summary) */
      summary: (body?: NonNullable<paths["/api/v1/ext/pm/workbench/summary"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RPmWorkbenchSummaryVo"]['data']>>("post", "/api/v1/ext/pm/workbench/summary", body !== undefined ? { body } : undefined, options),
      /** 分页查询我的待办事项 (POST /sw-pm/workbench/todo/page) */
      todoPage: (body?: NonNullable<paths["/api/v1/ext/pm/workbench/todo/page"]["post"]['requestBody']>['content']["application/json"], options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoPmWorkbenchItemVo"]['rows']>[number]>("post", "/api/v1/ext/pm/workbench/todo/page", body !== undefined ? { body } : undefined, options),
    },
  };
}

export type EnterprisePmSdk = ReturnType<typeof createEnterprisePmSdk>;
