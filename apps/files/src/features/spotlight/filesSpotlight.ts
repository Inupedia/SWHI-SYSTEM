import type {
  SpotlightCancelCommandEvent,
  SpotlightCommandHandlerResult,
  SpotlightCommandItemInput,
  SpotlightExecuteCommandEvent,
  StorageLocation,
} from '@swhi/system-contracts';
import { smartViewLabels, type Directory, type SmartView } from '../navigator/useFilesNavigation';

export const SPOTLIGHT_CMD_SEARCH = 'files-action-search';
export const SPOTLIGHT_CMD_RECENT = 'files-view-recent';
export const SPOTLIGHT_CMD_SHARED = 'files-view-shared';
export const SPOTLIGHT_CMD_FAVORITES = 'files-view-favorites';
export const SPOTLIGHT_CMD_TRASH = 'files-view-trash';
export const SPOTLIGHT_CMD_TRANSFERS = 'files-action-transfers';
export const SPOTLIGHT_CMD_LOCAL = 'files-local';
export const SPOTLIGHT_SPACE_CMD_PREFIX = 'files-space-';

const MAX_SPOTLIGHT_COMMANDS = 60;
const MAX_TRACKED_CANCELLED = 128;

const CATEGORY_KEYWORDS: Record<StorageLocation['category'], string[]> = {
  personal: ['个人', '我的文件', 'personal'],
  department: ['部门', 'department', '协作'],
  project: ['项目', 'project', '工程', '协作'],
  datahub: ['数据中台', 'datahub', '数据', '中台'],
  knowledge: ['知识库', 'knowledge', '文档'],
  chat: ['群文件', 'chat', '会话'],
  location: ['nas', '外部存储', '共享盘', '只读'],
};

const CATEGORY_SUBTITLE: Record<StorageLocation['category'], string> = {
  personal: '个人文件空间',
  department: '部门协作文件空间',
  project: '工程项目协作文件空间',
  datahub: '数据中台治理与共享资产空间',
  knowledge: '团队知识库文件空间',
  chat: '工作群组关联文件',
  location: '企业外部存储位置',
};

function clampText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function buildSpaceSpotlightCommandId(locationId: string): string {
  const raw = `${SPOTLIGHT_SPACE_CMD_PREFIX}${locationId.trim()}`;
  return raw.slice(0, 64);
}

/**
 * Dynamically builds Spotlight V1 commands strictly scoped to the current authenticated user's
 * authorized storage locations + core file workspace actions.
 */
export function buildFilesSpotlightCommands(
  locations: ReadonlyArray<StorageLocation>
): SpotlightCommandItemInput[] {
  const coreCommands: SpotlightCommandItemInput[] = [
    {
      id: SPOTLIGHT_CMD_SEARCH,
      title: '打开文件搜索',
      subtitle: '在已授权空间中按文件名或条件检索文件',
      group: '文件操作',
      keywords: ['搜索', '查找', 'search', '文件搜索'],
      mode: 'draft',
      route: '/view/search',
      input: {
        placeholder: '输入文件名关键词（留空打开高级搜索）…',
        submitLabel: '搜索文件',
        maxLength: 120,
        required: false,
      },
    },
    {
      id: SPOTLIGHT_CMD_RECENT,
      title: '前往最近使用',
      subtitle: '查看最近访问或修改的文件',
      group: '常用位置',
      keywords: ['最近', 'recent', '最近使用'],
      mode: 'navigate',
      route: '/view/recent',
    },
    {
      id: SPOTLIGHT_CMD_SHARED,
      title: '前往共享',
      subtitle: '查看我共享的与同事共享给我的文件资源',
      group: '常用位置',
      keywords: ['共享', 'shared', '我共享的', '他人共享'],
      mode: 'navigate',
      route: '/view/shared',
    },
    {
      id: SPOTLIGHT_CMD_TRANSFERS,
      title: '打开传输中心',
      subtitle: '查看和管理当前文件上传与下载队列',
      group: '文件操作',
      keywords: ['传输', '上传', '下载', 'transfers', '队列'],
      mode: 'navigate',
      route: '/transfers',
    },
    {
      id: SPOTLIGHT_CMD_FAVORITES,
      title: '前往收藏夹',
      subtitle: '跨空间快捷收藏的文件',
      group: '常用位置',
      keywords: ['收藏', 'star', 'favorites'],
      mode: 'navigate',
      route: '/view/favorites',
    },
    {
      id: SPOTLIGHT_CMD_TRASH,
      title: '前往回收站',
      subtitle: '恢复或清理已删除的文件',
      group: '常用位置',
      keywords: ['回收站', 'trash'],
      mode: 'navigate',
      route: '/view/trash',
    },
    {
      id: SPOTLIGHT_CMD_LOCAL,
      title: '本地电脑目录',
      subtitle: '授权浏览本地只读目录（原件不上传）',
      group: '存储位置',
      keywords: ['本地', 'local', '电脑'],
      mode: 'navigate',
      route: '/local',
    },
  ];

  const seenIds = new Set<string>(coreCommands.map((cmd) => cmd.id));
  const spaceBudget = Math.max(0, MAX_SPOTLIGHT_COMMANDS - coreCommands.length);
  const spaceCommands: SpotlightCommandItemInput[] = [];

  for (const loc of locations) {
    if (spaceCommands.length >= spaceBudget) break;
    const id = buildSpaceSpotlightCommandId(loc.id);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const keywords = [
      ...new Set([
        '文件',
        '空间',
        clampText(loc.name, 40),
        clampText(loc.id, 40),
        ...CATEGORY_KEYWORDS[loc.category],
      ]),
    ].slice(0, 12);

    spaceCommands.push({
      id,
      title: clampText(`前往 ${loc.name}`, 80),
      subtitle: clampText(loc.description || CATEGORY_SUBTITLE[loc.category], 120),
      group: loc.category === 'location' ? '存储位置' : '文件空间',
      keywords,
      mode: 'navigate',
      route: `/location/${encodeURIComponent(loc.id)}`,
    });
  }

  return [...spaceCommands, ...coreCommands];
}

export interface FilesSpotlightControllerDeps {
  isAuthenticated: () => boolean;
  getLocations: () => ReadonlyArray<StorageLocation>;
  onNavigate: (directory: Directory) => void;
  onSearchQuery: (query: string) => void;
  onOpenSearch: () => void;
  onCloseSearch?: () => void;
  onOpenTransfers: () => void;
  onCloseTransfers?: () => void;
}

export interface FilesSpotlightController {
  executeCommand(invocation: SpotlightExecuteCommandEvent): SpotlightCommandHandlerResult;
  cancelCommand(event: SpotlightCancelCommandEvent): void;
  reset(): void;
}

const SMART_VIEW_COMMAND_MAP: Record<string, SmartView> = {
  [SPOTLIGHT_CMD_RECENT]: 'recent',
  [SPOTLIGHT_CMD_SHARED]: 'shared',
  [SPOTLIGHT_CMD_FAVORITES]: 'favorites',
  [SPOTLIGHT_CMD_TRASH]: 'trash',
};

export function createFilesSpotlightController(
  deps: FilesSpotlightControllerDeps
): FilesSpotlightController {
  const cancelledIds = new Set<string>();
  let lastStaged: { invocationId: string; undo?: () => void } | null = null;

  const rememberCancelled = (invocationId: string) => {
    cancelledIds.add(invocationId);
    if (cancelledIds.size > MAX_TRACKED_CANCELLED) {
      const oldest = cancelledIds.values().next().value;
      if (oldest !== undefined) cancelledIds.delete(oldest);
    }
  };

  return {
    cancelCommand(event: SpotlightCancelCommandEvent) {
      rememberCancelled(event.invocationId);
      if (lastStaged && lastStaged.invocationId === event.invocationId) {
        const undo = lastStaged.undo;
        lastStaged = null;
        undo?.();
      }
    },

    executeCommand(invocation: SpotlightExecuteCommandEvent): SpotlightCommandHandlerResult {
      if (cancelledIds.has(invocation.invocationId)) {
        return {
          status: 'rejected',
          code: 'REJECTED',
          message: '该 Spotlight 命令已取消，未执行',
        };
      }

      if (!deps.isAuthenticated()) {
        return {
          status: 'rejected',
          code: 'UNAUTHORIZED',
          message: '当前未登录或文件会话已失效，无法执行命令',
        };
      }

      const okStatus: 'draft_ready' | 'accepted' =
        invocation.mode === 'draft' ? 'draft_ready' : 'accepted';

      if (invocation.commandId === SPOTLIGHT_CMD_SEARCH) {
        const query = invocation.input?.text?.trim() ?? '';
        if (query) {
          deps.onSearchQuery(query);
          lastStaged = { invocationId: invocation.invocationId };
          return {
            status: okStatus,
            route: `/view/search?q=${encodeURIComponent(query)}`,
            message: `正在搜索「${query}」`,
          };
        }
        deps.onOpenSearch();
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseSearch,
        };
        return {
          status: okStatus,
          route: '/view/search',
          message: '已打开文件搜索',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_TRANSFERS) {
        deps.onOpenTransfers();
        lastStaged = {
          invocationId: invocation.invocationId,
          undo: deps.onCloseTransfers,
        };
        return {
          status: okStatus,
          route: '/transfers',
          message: '已打开传输中心',
        };
      }

      if (invocation.commandId === SPOTLIGHT_CMD_LOCAL) {
        deps.onNavigate({ kind: 'local' });
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: '/local',
        };
      }

      const smartView = SMART_VIEW_COMMAND_MAP[invocation.commandId];
      if (smartView) {
        deps.onNavigate({
          kind: 'smart',
          view: smartView,
          label: smartViewLabels[smartView],
        });
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: `/view/${smartView}`,
        };
      }

      if (invocation.commandId.startsWith(SPOTLIGHT_SPACE_CMD_PREFIX)) {
        const matchedLocation = deps
          .getLocations()
          .find((loc) => buildSpaceSpotlightCommandId(loc.id) === invocation.commandId);
        if (!matchedLocation) {
          return {
            status: 'rejected',
            code: 'TARGET_INVALID',
            message: '目标文件空间不存在或当前账号无权访问',
          };
        }
        deps.onNavigate({ kind: 'location', locationId: matchedLocation.id });
        lastStaged = { invocationId: invocation.invocationId };
        return {
          status: okStatus,
          route: `/location/${encodeURIComponent(matchedLocation.id)}`,
          message: `已切换到「${matchedLocation.name}」`,
        };
      }

      return {
        status: 'rejected',
        code: 'COMMAND_REVOKED',
        message: '未识别或已失效的文件命令',
      };
    },

    reset() {
      cancelledIds.clear();
      lastStaged = null;
    },
  };
}
