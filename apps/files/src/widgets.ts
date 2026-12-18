import { defineAppWidgets, defineWidget } from '@swhi/system-sdk/widgets';

export const FILES_RECENT_WIDGET = defineWidget({
  id: 'files.workspace.recent',
  title: '最近文件',
  description: '最近访问或更新的授权企业文件，点击直接定位到原空间',
  rendererKind: 'file-list',
  supportedSizes: ['sm', 'md', 'lg'],
  defaultSize: 'md',
  provider: 'files.workspace.recent',
  allowMultiple: true,
  configFields: [
    {
      key: 'locationId',
      label: '限定文件空间（可选）',
      type: 'text',
      placeholder: '留空显示全部已授权空间（如 space.personal）',
      description: '填写空间 ID 可仅监控单个项目/部门或个人空间的最近文件',
    },
    {
      key: 'label',
      label: '卡片名称',
      type: 'text',
      placeholder: '例如 项目资料最近更新',
    },
  ],
  views: {
    sm: {
      renderer: 'metric',
    },
    md: {
      renderer: 'list',
      maxItems: 3,
      showLocation: true,
    },
    lg: {
      renderer: 'file-list',
      maxItems: 6,
      showLocation: true,
      showOwner: true,
      showModifiedTime: true,
    },
  },
  refreshInterval: 60_000,
});

export const FILES_SUMMARY_WIDGET = defineWidget({
  id: 'files.workspace.summary',
  title: '企业文件资源',
  description: '展示已授权企业文件总数、占用空间与收藏统计',
  rendererKind: 'metric',
  supportedSizes: ['sm', 'md'],
  defaultSize: 'sm',
  provider: 'files.workspace.summary',
  refreshInterval: 60_000,
});

export const FILES_WORKSPACE_WIDGETS = defineAppWidgets('files.workspace', [
  FILES_RECENT_WIDGET,
  FILES_SUMMARY_WIDGET,
]);
