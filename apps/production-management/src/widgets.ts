import { defineAppWidgets, defineWidget } from '@swhi/system-sdk/widgets';

export const PM_PROJECT_PROGRESS_WIDGET = defineWidget({
  id: 'production.management.project-progress',
  title: '项目进度',
  description: '实时跟踪单个或多个在建项目的完成率、专业进度与里程碑',
  rendererKind: 'progress',
  supportedSizes: ['sm', 'md', 'lg'],
  defaultSize: 'md',
  provider: 'production.management.project-progress',
  allowMultiple: true,
  configFields: [
    {
      key: 'projectId',
      label: '目标项目 ID 或编号',
      type: 'text',
      placeholder: '留空汇总全部已授权在建项目',
      description: '可添加多个项目进度组件，分别填写不同项目编号以同时监控',
    },
    {
      key: 'label',
      label: '卡片名称',
      type: 'text',
      placeholder: '例如 引大济岷项目进度',
    },
  ],
  views: {
    sm: {
      renderer: 'progress',
    },
    md: {
      renderer: 'progress',
      showBreakdown: false,
      showMilestones: false,
    },
    lg: {
      renderer: 'progress',
      showBreakdown: true,
      showMilestones: true,
    },
  },
  refreshInterval: 60_000,
});

export const PM_SUMMARY_WIDGET = defineWidget({
  id: 'production.management.summary',
  title: '在建生产项目',
  description: '统计当前账号已授权的在建项目、待办与逾期情况',
  rendererKind: 'metric',
  supportedSizes: ['sm', 'md'],
  defaultSize: 'sm',
  provider: 'production.management.summary',
  refreshInterval: 60_000,
});

export const PRODUCTION_MANAGEMENT_WIDGETS = defineAppWidgets('production.management', [
  PM_PROJECT_PROGRESS_WIDGET,
  PM_SUMMARY_WIDGET,
]);
