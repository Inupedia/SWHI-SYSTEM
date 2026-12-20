import React, { useEffect, useRef } from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type FileRef,
  type MessageItem,
} from '@swhi/system-contracts';
import {
  Avatar,
  AvatarFallback,
  Button,
  cn,
  ResourceMentionChip,
  ScrollArea,
} from '@swhi/system-ui';
import { CheckSquare, FileText, History } from '@swhi/system-ui/icons';
import {
  formatDateDivider,
  formatMessageClock,
  getMonogram,
  isSameCalendarDay,
} from './chat-format';

export interface MessageTimelineProps {
  conversationId: string;
  currentUserId: string | null;
  messages: MessageItem[];
  hasMore: boolean;
  onLoadOlder: () => void;
  onConvertToTask: (msg: MessageItem) => void;
  onPreviewFile: (ref: FileRef) => void;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;

export function MessageTimeline({
  conversationId,
  currentUserId,
  messages,
  hasMore,
  onLoadOlder,
  onConvertToTask,
  onPreviewFile,
}: MessageTimelineProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastConvIdRef = useRef<string | null>(null);
  const lastSeqRef = useRef<number>(0);

  useEffect(() => {
    const newestSeq = messages.length > 0 ? messages[messages.length - 1]!.seq : 0;
    const convSwitched = lastConvIdRef.current !== conversationId;
    const appendedNewer = newestSeq > lastSeqRef.current;
    if (convSwitched || appendedNewer) {
      bottomRef.current?.scrollIntoView({ behavior: convSwitched ? 'auto' : 'smooth' });
    }
    lastConvIdRef.current = conversationId;
    lastSeqRef.current = newestSeq;
  }, [conversationId, messages]);

  return (
    <ScrollArea className="flex-1 bg-background">
      <div className="mx-auto flex w-full max-w-4xl flex-col px-6 py-5">
        {hasMore ? (
          <div className="mb-4 flex justify-center">
            <Button size="xs" variant="ghost" onClick={onLoadOlder} className="text-muted-foreground">
              <History className="mr-1.5 size-3.5" />
              加载更早消息
            </Button>
          </div>
        ) : null}

        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
            <p className="text-control font-medium text-foreground">暂无消息记录</p>
            <p className="mt-1 text-supporting text-muted-foreground">
              发送第一条消息，或输入 @ 引用人员、任务与文件
            </p>
          </div>
        ) : null}

        {messages.map((msg, idx) => {
          const prev = idx > 0 ? messages[idx - 1] : null;
          const showDateDivider = !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
          const isSelf = Boolean(currentUserId && msg.senderUserId === currentUserId);
          const groupedWithPrev = Boolean(
            !showDateDivider &&
              prev &&
              prev.senderUserId === msg.senderUserId &&
              new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_WINDOW_MS
          );

          return (
            <React.Fragment key={msg.id}>
              {showDateDivider ? (
                <div className="my-5 flex items-center justify-center">
                  <span className="rounded-full bg-muted/80 px-3 py-0.5 text-caption text-muted-foreground tabular">
                    {formatDateDivider(msg.createdAt)}
                  </span>
                </div>
              ) : null}

              <div
                data-message-item={msg.id}
                className={cn(
                  'group flex items-start gap-3',
                  isSelf ? 'flex-row-reverse' : 'flex-row',
                  groupedWithPrev ? 'mt-1.5' : 'mt-4'
                )}
              >
                {groupedWithPrev ? (
                  <div className="w-8 shrink-0" />
                ) : (
                  <Avatar className="mt-0.5 size-8 shrink-0">
                    <AvatarFallback
                      className={cn(
                        'text-caption font-semibold',
                        isSelf
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-foreground/80'
                      )}
                    >
                      {getMonogram(msg.senderDisplayName)}
                    </AvatarFallback>
                  </Avatar>
                )}

                <div
                  className={cn(
                    'flex max-w-[72%] flex-col',
                    isSelf ? 'items-end' : 'items-start'
                  )}
                >
                  {!groupedWithPrev ? (
                    <div
                      className={cn(
                        'mb-1 flex items-baseline gap-2 px-1',
                        isSelf ? 'flex-row-reverse' : 'flex-row'
                      )}
                    >
                      <span className="text-supporting font-medium text-foreground">
                        {msg.senderDisplayName}
                      </span>
                      <span className="text-caption text-muted-foreground tabular">
                        {formatMessageClock(msg.createdAt)}
                      </span>
                    </div>
                  ) : null}

                  <div
                    className={cn(
                      'flex items-center gap-2',
                      isSelf ? 'flex-row-reverse' : 'flex-row'
                    )}
                  >
                    <div
                      className={cn(
                        'rounded-2xl px-3.5 py-2.5 text-body leading-relaxed',
                        isSelf
                          ? 'rounded-tr-sm bg-primary text-primary-foreground'
                          : 'rounded-tl-sm bg-muted/75 text-foreground'
                      )}
                    >
                      {msg.body ? (
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                      ) : null}

                      {msg.mentions.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {msg.mentions.map((ref: BusinessResourceRef) => (
                            <ResourceMentionChip
                              key={buildBusinessResourceKey(ref)}
                              resource={ref}
                              onClick={(r) => {
                                if (r.type === 'file') {
                                  const fileRef: FileRef = r.versionId
                                    ? {
                                        v: 1,
                                        resourceId: r.id,
                                        revision: { mode: 'pinned', versionId: r.versionId },
                                      }
                                    : {
                                        v: 1,
                                        resourceId: r.id,
                                        revision: { mode: 'latest' },
                                      };
                                  onPreviewFile(fileRef);
                                }
                              }}
                            />
                          ))}
                        </div>
                      ) : null}

                      {msg.attachments.length > 0 ? (
                        <div className="mt-2 flex flex-col gap-1.5">
                          {msg.attachments.map((att) => (
                            <button
                              key={`${att.resourceId}:${att.revision.mode}`}
                              type="button"
                              onClick={() => onPreviewFile(att)}
                              className={cn(
                                'flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-supporting transition-colors',
                                isSelf
                                  ? 'bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25'
                                  : 'bg-card text-foreground border border-border/70 hover:bg-accent/50'
                              )}
                            >
                              <FileText className="size-4 shrink-0" />
                              <span className="truncate font-medium">
                                附件 {att.resourceId.slice(0, 8)}
                              </span>
                              <span className="shrink-0 text-caption opacity-80">预览</span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {!msg.linkedTaskId ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => onConvertToTask(msg)}
                        className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-foreground shrink-0"
                      >
                        <CheckSquare className="mr-1 size-3.5" />
                        转为任务
                      </Button>
                    ) : null}
                  </div>

                  {msg.linkedTaskId ? (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-muted/80 px-2.5 py-0.5 text-caption font-medium text-muted-foreground">
                      <CheckSquare className="size-3 text-primary" />
                      <span>已转任务</span>
                    </div>
                  ) : null}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        <div ref={bottomRef} className="h-2 shrink-0" />
      </div>
    </ScrollArea>
  );
}
