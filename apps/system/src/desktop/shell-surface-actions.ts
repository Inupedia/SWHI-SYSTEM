import { AI_WORKSPACE_APP_ID } from '@swhi/system-contracts';
import { selectGrantedApps, type SystemCore } from '@swhi/system-core';
import type { WorkspaceController } from '../services/workspace-controller';
import type { SettingsTab } from '../settings/SettingsBody';
import { defaultSpotlightRegistry } from '../spotlight/command-dispatcher';

const SPOTLIGHT_QUERY_MAX_CHARS = 500;
const AI_PROMPT_MAX_CHARS = 2000;
const AI_DRAFT_READY_TIMEOUT_MS = 8_000;

let pendingSpotlightQuery = '';
const settingsTabListeners = new Set<(tab: SettingsTab) => void>();
let pendingSettingsTab: SettingsTab | null = null;
let aiDraftSeq = 0;

/**
 * Seeds a one-shot initial query into SpotlightOverlay and opens Spotlight (`⌘K`).
 */
export function openSpotlightWithQuery(core: SystemCore, rawQuery?: string): void {
  pendingSpotlightQuery = rawQuery ? rawQuery.trim().slice(0, SPOTLIGHT_QUERY_MAX_CHARS) : '';
  core.setOverlay('spotlight');
}

export function consumePendingSpotlightQuery(): string {
  const next = pendingSpotlightQuery;
  pendingSpotlightQuery = '';
  return next;
}

/**
 * Opens or un-minimizes & focuses the System Settings window, optionally switching to a target tab.
 */
export function openSystemSettings(core: SystemCore, tab?: SettingsTab): void {
  if (tab) {
    pendingSettingsTab = tab;
    for (const fn of settingsTabListeners) {
      fn(tab);
    }
  }
  core.setSettingsOpen(true);
  core.setSettingsMinimized(false);
  core.focusSettings();
}

export function consumePendingSettingsTab(): SettingsTab | null {
  const next = pendingSettingsTab;
  pendingSettingsTab = null;
  return next;
}

export function subscribeSettingsTabRequest(listener: (tab: SettingsTab) => void): () => void {
  settingsTabListeners.add(listener);
  return () => {
    settingsTabListeners.delete(listener);
  };
}

export function isAiWorkspaceGranted(core: SystemCore): boolean {
  return selectGrantedApps(core.getState()).some(
    (app) => app.manifest.id === AI_WORKSPACE_APP_ID
  );
}

/**
 * Opens or focuses `ai.workspace` (`/workbench`) and delivers selected text into its
 * `ai.quick-playground` draft composer via Host Spotlight RPC (never stuffing long text
 * into `SafeRelativeRouteSchema` 512-char URLs; works identically on cold start and warm window).
 */
export async function sendTextToAiWorkbench(
  core: SystemCore,
  workspace: WorkspaceController,
  rawText: string
): Promise<boolean> {
  const prompt = rawText.trim().slice(0, AI_PROMPT_MAX_CHARS);
  if (!prompt || !isAiWorkspaceGranted(core)) return false;

  const capturedEpoch = workspace.getSnapshot().sessionEpoch;
  const openRes = workspace.openDeepLink(AI_WORKSPACE_APP_ID, '/workbench');
  if (!openRes.ok) return false;

  const findReadyAiExecutor = () => {
    const state = core.getState();
    const win = Object.values(state.windows).find(
      (w) => w.appId === AI_WORKSPACE_APP_ID && w.runtimeState !== 'unloaded'
    );
    if (!win) return null;
    const cmds = state.windowCommands[win.id] ?? [];
    const hasQuickPlayground = cmds.some((c) => c.id === 'ai.quick-playground');
    if (!hasQuickPlayground) return null;
    const entry = defaultSpotlightRegistry.getEntry(win.id, win.instanceId);
    if (!entry || entry.getConnectionState() !== 'READY') return null;
    return entry;
  };

  let executor = findReadyAiExecutor();
  if (!executor) {
    executor = await new Promise<ReturnType<typeof findReadyAiExecutor>>((resolve) => {
      let settled = false;
      const finish = (val: ReturnType<typeof findReadyAiExecutor>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsubCore();
        unsubRegistry();
        resolve(val);
      };

      const check = () => {
        if (workspace.getSnapshot().sessionEpoch !== capturedEpoch) {
          finish(null);
          return;
        }
        const found = findReadyAiExecutor();
        if (found) finish(found);
      };

      const unsubCore = core.store.subscribe(check);
      const unsubRegistry = defaultSpotlightRegistry.subscribe(check);
      const timer = globalThis.setTimeout(() => finish(null), AI_DRAFT_READY_TIMEOUT_MS);
    });
  }

  if (!executor || workspace.getSnapshot().sessionEpoch !== capturedEpoch) {
    return false;
  }

  aiDraftSeq += 1;
  try {
    const res = await executor.invoke({
      invocationId: `ctx-ai-${Date.now().toString(36)}-${aiDraftSeq}`,
      commandId: 'ai.quick-playground',
      mode: 'draft',
      input: { text: prompt },
      params: { prompt },
    });
    return res.status === 'draft_ready' || res.status === 'accepted';
  } catch {
    return false;
  }
}
