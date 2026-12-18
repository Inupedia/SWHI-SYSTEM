import {
  FILES_PICK_MAX_ITEMS,
  FILES_PICK_TIMEOUT_MS,
  FileRefSchema,
  FilesIntentCancelPayloadSchema,
  FilesIntentResolvePayloadSchema,
  FilesPickInputSchema,
  FilesPickResultSchema,
  FilesPickSubmissionResultSchema,
  PinnedFileRefSchema,
  ProjectFileCategorySchema,
  SafeRelativeRouteSchema,
  type FileRef,
  type FilesIntentCancelPayload,
  type FilesIntentResolvePayload,
  type FilesPickInput,
  type FilesPickPurpose,
  type FilesPickResult,
  type ProjectFileCategory,
  type RpcErrorCode,
} from '@swhi/system-contracts';

/** Unique first-party broker app permitted to settle or cancel host-brokered file intents. */
export const FILES_WORKSPACE_APP_ID = 'files.workspace' as const;

export type FilesReferenceActionMode = 'open' | 'preview' | 'reveal';

export class FilesIntentError extends Error {
  readonly code: RpcErrorCode;

  constructor(code: RpcErrorCode, message: string) {
    super(message);
    this.name = 'FilesIntentError';
    this.code = code;
  }
}

export interface FilesIntentHostAdapter {
  /** Verifies that `files.workspace` exists in the current authorized catalog and is enabled. */
  isFilesWorkspaceEnabled(): boolean;
  /** Launches or focuses `files.workspace` and delivers the controlled relative route. */
  launchFilesWorkspace(route: string): { ok: boolean; code?: string; message?: string };
  /** Delivers a cancellation route to `files.workspace` ONLY if a live window is currently open. */
  notifyFilesWorkspaceIfOpen(route: string): void;
}

export interface FilesIntentRouterOptions {
  host: FilesIntentHostAdapter;
  timeoutMs?: number;
  now?: () => number;
  createSessionId?: () => string;
}

interface ActivePickSession {
  intentSessionId: string;
  callerAppId: string;
  callerInstanceId: string;
  purpose: FilesPickPurpose;
  multiple: boolean;
  maxItems: number;
  createdAt: number;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
  resolve: (result: FilesPickResult) => void;
}

function defaultCreateSessionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new FilesIntentError('INTERNAL', 'Secure random generator is unavailable');
}

function assertSafeRelativeRoute(route: string, contextLabel: string): string {
  const checked = SafeRelativeRouteSchema.safeParse(route);
  if (!checked.success) {
    throw new FilesIntentError(
      'INVALID_ARGUMENT',
      `${contextLabel} route is invalid or exceeds maximum allowed length`
    );
  }
  return checked.data;
}

/**
 * Builds a controlled, validated relative route for launching `files.workspace` in Picker mode.
 * Never carries credentials or absolute filesystem paths.
 */
export function buildFilesPickerRoute(input: {
  intentSessionId: string;
  purpose: FilesPickPurpose;
  multiple: boolean;
  accept?: readonly string[];
  projectId?: string;
  category?: ProjectFileCategory;
}): string {
  const params = new URLSearchParams();
  params.set('mode', 'picker');
  params.set('intentSessionId', input.intentSessionId);
  params.set('purpose', input.purpose);
  params.set('multiple', input.multiple ? '1' : '0');

  if (input.accept && input.accept.length > 0) {
    const cleaned = input.accept
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (cleaned.some((entry) => /[\r\n\0,]/.test(entry))) {
      throw new FilesIntentError('INVALID_ARGUMENT', 'Invalid accept filter entry');
    }
    if (cleaned.length > 0) {
      params.set('accept', cleaned.join(','));
    }
  }

  if (input.projectId) {
    const trimmedProjectId = input.projectId.trim();
    if (trimmedProjectId.length > 0) {
      params.set('projectId', trimmedProjectId);
    }
  }

  if (input.category && ProjectFileCategorySchema.safeParse(input.category).success) {
    params.set('category', input.category);
  }

  return assertSafeRelativeRoute(`/?${params.toString()}`, 'Files picker');
}

/**
 * Builds a controlled relative route telling an open `files.workspace` window that a pending
 * pick session has been cancelled (caller closed, disconnected, timed out, locked, or logged out).
 */
export function buildFilesIntentCancelRoute(intentSessionId: string, reason?: string): string {
  const params = new URLSearchParams();
  params.set('mode', 'picker-cancel');
  params.set('intentSessionId', intentSessionId);
  if (reason && reason.trim().length > 0) {
    params.set('reason', reason.trim().slice(0, 64));
  }
  return assertSafeRelativeRoute(`/?${params.toString()}`, 'Files picker cancel');
}

/**
 * Builds a controlled relative route for `files.open`, `files.preview`, or `files.reveal`.
 * Only serializes `resourceId`, `revisionMode`, and (when pinned) `versionId`.
 */
export function buildFilesActionRoute(mode: FilesReferenceActionMode, ref: FileRef): string {
  const checked = FileRefSchema.safeParse(ref);
  if (!checked.success) {
    throw new FilesIntentError('INVALID_ARGUMENT', 'Invalid FileRef payload');
  }
  const params = new URLSearchParams();
  params.set('mode', mode);
  params.set('resourceId', checked.data.resourceId);
  params.set('revisionMode', checked.data.revision.mode);
  if (checked.data.revision.mode === 'pinned') {
    params.set('versionId', checked.data.revision.versionId);
  }
  return assertSafeRelativeRoute(`/?${params.toString()}`, `Files ${mode}`);
}

/**
 * Host-side broker for cross-app `files.*` intents.
 * - Routes exclusively to the first-party `files.workspace` app
 * - Isolates concurrent pick sessions by independent UUID `intentSessionId`
 * - Enforces dedicated 10-minute session timeouts, max 20 items, and submission pinned-ref rules
 * - Automatically cancels sessions on caller close/disconnect, session lock, logout, or timeout
 */
export class FilesIntentRouter {
  private readonly host: FilesIntentHostAdapter;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly createSessionId: () => string;
  private readonly sessions = new Map<string, ActivePickSession>();

  constructor(options: FilesIntentRouterOptions) {
    this.host = options.host;
    this.timeoutMs = options.timeoutMs ?? FILES_PICK_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
    this.createSessionId = options.createSessionId ?? defaultCreateSessionId;
  }

  getActiveSessionCount(): number {
    return this.sessions.size;
  }

  hasSession(intentSessionId: string): boolean {
    return this.sessions.has(intentSessionId);
  }

  private assertFilesWorkspaceAvailable(): void {
    if (!this.host.isFilesWorkspaceEnabled()) {
      throw new FilesIntentError(
        'NOT_SUPPORTED',
        `应用「${FILES_WORKSPACE_APP_ID}」当前未启用或未授权`
      );
    }
  }

  private launchFilesWorkspaceOrThrow(route: string): void {
    const launched = this.host.launchFilesWorkspace(route);
    if (!launched.ok) {
      const code: RpcErrorCode =
        launched.code === 'INVALID_ROUTE' ? 'INVALID_ARGUMENT' : 'NOT_SUPPORTED';
      throw new FilesIntentError(
        code,
        launched.message ?? `无法打开应用「${FILES_WORKSPACE_APP_ID}」`
      );
    }
  }

  private settleSessionCancelled(
    session: ActivePickSession,
    reason: string,
    notifyBroker: boolean
  ): void {
    if (!this.sessions.delete(session.intentSessionId)) return;
    clearTimeout(session.timer);
    if (notifyBroker) {
      try {
        this.host.notifyFilesWorkspaceIfOpen(
          buildFilesIntentCancelRoute(session.intentSessionId, reason)
        );
      } catch {
        // Best-effort broker notification; never block caller cancellation
      }
    }
    session.resolve({ status: 'cancelled' });
  }

  startPick(
    caller: { callerAppId: string; callerInstanceId: string },
    rawInput: FilesPickInput
  ): Promise<FilesPickResult> {
    const parsed = FilesPickInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return Promise.reject(
        new FilesIntentError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid files.pick payload'
        )
      );
    }

    try {
      this.assertFilesWorkspaceAvailable();
    } catch (err) {
      return Promise.reject(err);
    }

    const input = parsed.data;
    const multiple = input.multiple ?? false;
    const intentSessionId = this.createSessionId();

    let route: string;
    try {
      route = buildFilesPickerRoute({
        intentSessionId,
        purpose: input.purpose,
        multiple,
        accept: input.accept,
        projectId: input.projectId,
        category: input.category,
      });
    } catch (err) {
      return Promise.reject(err);
    }

    return new Promise<FilesPickResult>((resolve, reject) => {
      const createdAt = this.now();
      const expiresAt = createdAt + this.timeoutMs;
      const timer = setTimeout(() => {
        const active = this.sessions.get(intentSessionId);
        if (!active) return;
        this.settleSessionCancelled(active, 'timeout', true);
      }, this.timeoutMs);

      const session: ActivePickSession = {
        intentSessionId,
        callerAppId: caller.callerAppId,
        callerInstanceId: caller.callerInstanceId,
        purpose: input.purpose,
        multiple,
        maxItems: FILES_PICK_MAX_ITEMS,
        createdAt,
        expiresAt,
        timer,
        resolve,
      };
      this.sessions.set(intentSessionId, session);

      try {
        this.launchFilesWorkspaceOrThrow(route);
      } catch (err) {
        clearTimeout(timer);
        this.sessions.delete(intentSessionId);
        reject(err);
      }
    });
  }

  resolvePickIntent(callerAppId: string, rawPayload: FilesIntentResolvePayload): void {
    if (callerAppId !== FILES_WORKSPACE_APP_ID) {
      throw new FilesIntentError(
        'UNAUTHORIZED',
        `Only "${FILES_WORKSPACE_APP_ID}" may resolve file pick intents`
      );
    }

    const parsed = FilesIntentResolvePayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        parsed.error.issues[0]?.message ?? 'Invalid files.intent.resolve payload'
      );
    }

    const { intentSessionId, refs, holds } = parsed.data;
    const session = this.sessions.get(intentSessionId);
    if (!session) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        'Unknown or expired file pick intent session'
      );
    }

    if (this.now() > session.expiresAt) {
      this.settleSessionCancelled(session, 'timeout', false);
      throw new FilesIntentError('TIMEOUT', 'File pick intent session has expired');
    }

    if (!session.multiple && refs.length > 1) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        'Single-selection pick session accepts at most 1 file reference'
      );
    }

    if (refs.length < 1 || refs.length > session.maxItems) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        `Pick session requires between 1 and ${session.maxItems} file references`
      );
    }

    if (session.purpose === 'submission') {
      const selectedKeys = new Set<string>();
      for (const ref of refs) {
        const pinned = PinnedFileRefSchema.safeParse(ref);
        if (!pinned.success) {
          throw new FilesIntentError(
            'INVALID_ARGUMENT',
            'Submission pick requires every selected file to be a pinned version reference'
          );
        }
        selectedKeys.add(`${pinned.data.resourceId}:${pinned.data.revision.versionId}`);
      }
      if (holds && holds.length > 0) {
        for (const hold of holds) {
          const key = `${hold.ref.resourceId}:${hold.ref.revision.versionId}`;
          if (!selectedKeys.has(key)) {
            throw new FilesIntentError(
              'INVALID_ARGUMENT',
              'Submission hold credential must correspond to a selected pinned file reference'
            );
          }
        }
      }
    }

    const resultPayload =
      session.purpose === 'submission' && holds && holds.length > 0
        ? { status: 'selected' as const, refs, holds }
        : { status: 'selected' as const, refs };
    const validated =
      session.purpose === 'submission'
        ? FilesPickSubmissionResultSchema.safeParse(resultPayload)
        : FilesPickResultSchema.safeParse(resultPayload);

    if (!validated.success) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        validated.error.issues[0]?.message ?? 'Invalid file pick selection result'
      );
    }

    clearTimeout(session.timer);
    this.sessions.delete(intentSessionId);
    session.resolve(validated.data);
  }

  cancelPickIntent(callerAppId: string, rawPayload: FilesIntentCancelPayload): void {
    if (callerAppId !== FILES_WORKSPACE_APP_ID) {
      throw new FilesIntentError(
        'UNAUTHORIZED',
        `Only "${FILES_WORKSPACE_APP_ID}" may cancel file pick intents`
      );
    }

    const parsed = FilesIntentCancelPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        parsed.error.issues[0]?.message ?? 'Invalid files.intent.cancel payload'
      );
    }

    const session = this.sessions.get(parsed.data.intentSessionId);
    if (!session) {
      throw new FilesIntentError(
        'INVALID_ARGUMENT',
        'Unknown or expired file pick intent session'
      );
    }

    clearTimeout(session.timer);
    this.sessions.delete(session.intentSessionId);
    session.resolve({ status: 'cancelled' });
  }

  openReference(mode: FilesReferenceActionMode, rawRef: FileRef): void {
    this.assertFilesWorkspaceAvailable();
    const route = buildFilesActionRoute(mode, rawRef);
    this.launchFilesWorkspaceOrThrow(route);
  }

  /**
   * Cancels all pending pick sessions initiated by a specific caller window instance
   * (e.g. window closed, unloaded, or iframe disconnected) and notifies `files.workspace`.
   */
  cancelByCallerInstance(callerInstanceId: string, reason = 'caller_closed'): number {
    let cancelled = 0;
    for (const session of Array.from(this.sessions.values())) {
      if (session.callerInstanceId === callerInstanceId) {
        this.settleSessionCancelled(session, reason, true);
        cancelled += 1;
      }
    }
    return cancelled;
  }

  /**
   * Cancels every pending pick session across the entire host
   * (e.g. session lock, logout, user switch, or `files.workspace` window closed).
   */
  cancelAll(reason = 'session_cleared', options: { notifyBroker?: boolean } = {}): number {
    const notifyBroker = options.notifyBroker ?? true;
    let cancelled = 0;
    for (const session of Array.from(this.sessions.values())) {
      this.settleSessionCancelled(session, reason, notifyBroker);
      cancelled += 1;
    }
    return cancelled;
  }
}
