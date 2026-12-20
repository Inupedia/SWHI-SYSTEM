import React from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type FileRef,
  type MessageItem,
} from '@swhi/system-contracts';
import { Badge, Button, ResourceMentionChip, ScrollArea } from '@swhi/system-ui';
import { CheckSquare, FileText } from '@swhi/system-ui/icons';

export interface MessageTimelineProps {
  messages: MessageItem[];
  hasMore: boolean;
  onLoadOlder: () => void;
  onConvertToTask: (msg: MessageItem) => void;
  onPreviewFile: (ref: FileRef) => void;
}

export function MessageTimeline({
  messages,
  hasMore,
  onLoadOlder,
  onConvertToTask,
  onPreviewFile,
}: MessageTimelineProps) {
  return (
    <ScrollArea className="flex-1 px-5 py-4">
      <div className="space-y-4">
        {hasMore ? (
          <div className="text-center">
            <Button size="sm" variant="ghost" onClick={onLoadOlder}>
              加载更早消息
            </Button>
          </div>
        ) : null}
        {messages.map((msg) => (
          <div key={msg.id} className="rounded-xl border border-border bg-card p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{msg.senderDisplayName}</span>
                <span className="text-xs text-muted-foreground">
                  {new Date(msg.createdAt).toLocaleString('zh-CN')}
                </span>
              </div>
              {msg.linkedTaskId ? (
                <Badge variant="secondary" className="text-xs">
                  <CheckSquare className="size-3 mr-1" />
                  已转任务
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => onConvertToTask(msg)}
                >
                  <CheckSquare className="size-3.5 mr-1" />
                  转为任务
                </Button>
              )}
            </div>

            {msg.body ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.body}</p>
            ) : null}

            {msg.mentions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {msg.mentions.map((ref: BusinessResourceRef) => (
                  <ResourceMentionChip
                    key={buildBusinessResourceKey(ref)}
                    resource={ref}
                    onClick={(r) => {
                      if (r.type === 'file') {
                        const fileRef: FileRef = r.versionId
                          ? { v: 1, resourceId: r.id, revision: { mode: 'pinned', versionId: r.versionId } }
                          : { v: 1, resourceId: r.id, revision: { mode: 'latest' } };
                        onPreviewFile(fileRef);
                      }
                    }}
                  />
                ))}
              </div>
            ) : null}

            {msg.attachments.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {msg.attachments.map((att) => (
                  <Button
                    key={`${att.resourceId}:${att.revision.mode}`}
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => onPreviewFile(att)}
                  >
                    <FileText className="size-3.5 mr-1" />
                    预览附件 {att.resourceId.slice(0, 8)}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
