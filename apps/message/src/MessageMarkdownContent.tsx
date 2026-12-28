import React, { useState } from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type MessageSegment,
} from '@swhi/system-contracts';
import { Button, copyTextToClipboard } from '@swhi/system-ui';
import {
  CORE_EMOJI_SPLIT_RE,
  normalizeCoreEmoji,
  renderTextWithThemedEmojis,
} from '@swhi/system-ui/themed-emoji';
import { Check, Copy } from '@swhi/system-ui/icons';
import { InlineResourceToken } from './InlineResourceToken';
import type { UserProfileLookupItem } from './user-profile-meta';

export function CodeBlockCard({
  code,
  language,
}: {
  code: string;
  language?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void copyTextToClipboard(code).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div
      data-testid="message-code-block"
      className="my-1.5 w-full overflow-hidden rounded-lg border border-border/85 bg-background/90 text-left shadow-soft"
    >
      <div className="flex items-center justify-between border-b border-border/75 bg-muted/50 px-3 py-1 text-caption text-muted-foreground">
        <span className="font-mono font-medium uppercase tracking-wide">
          {language?.trim() || 'code'}
        </span>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={handleCopy}
          className="gap-1 text-caption text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
          <span>{copied ? '已复制' : '复制'}</span>
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-supporting leading-relaxed text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  );
}

type InlineToken =
  | { kind: 'plain'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'bold'; value: string };

function tokenizeInlineMarkdown(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: 'plain', value: text.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: 'code', value: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'bold', value: match[2] });
    }
    lastIdx = pattern.lastIndex;
  }
  if (lastIdx < text.length) {
    tokens.push({ kind: 'plain', value: text.slice(lastIdx) });
  }
  return tokens;
}

function isPureCoreEmojiText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const parts = trimmed.split(CORE_EMOJI_SPLIT_RE).filter((p) => p.trim().length > 0);
  if (parts.length === 0 || parts.length > 3) return false;
  return parts.every((p) => Boolean(normalizeCoreEmoji(p)));
}

function renderInlineNodes(text: string, keyPrefix: string, emojiSize = 22): React.ReactNode {
  const tokens = tokenizeInlineMarkdown(text);
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.kind === 'code') {
      return (
        <code
          key={key}
          className="rounded-md border border-border/70 bg-background/80 px-1.5 py-0.5 font-mono text-supporting text-foreground"
        >
          {tok.value}
        </code>
      );
    }
    if (tok.kind === 'bold') {
      return (
        <strong key={key} className="font-semibold">
          {renderTextWithThemedEmojis(tok.value, { keyPrefix: `${key}-b`, size: emojiSize })}
        </strong>
      );
    }
    return (
      <React.Fragment key={key}>
        {renderTextWithThemedEmojis(tok.value, { keyPrefix: `${key}-p`, size: emojiSize })}
      </React.Fragment>
    );
  });
}

type BlockNode =
  | { kind: 'code'; language?: string; code: string }
  | { kind: 'text'; text: string };

function splitFencedCodeBlocks(raw: string): BlockNode[] {
  const blocks: BlockNode[] = [];
  const fenceRe = /```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRe.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      blocks.push({ kind: 'text', text: raw.slice(lastIdx, match.index) });
    }
    blocks.push({
      kind: 'code',
      language: match[1] || undefined,
      code: match[2]!.replace(/\r?\n$/, ''),
    });
    lastIdx = fenceRe.lastIndex;
  }
  if (lastIdx < raw.length) {
    blocks.push({ kind: 'text', text: raw.slice(lastIdx) });
  }
  return blocks;
}

export function SafeMarkdownText({
  text,
  keyPrefix = 'md',
  emojiSize = 22,
}: {
  text: string;
  keyPrefix?: string;
  emojiSize?: number;
}) {
  if (!text) return null;
  const blocks = splitFencedCodeBlocks(text);

  return (
    <>
      {blocks.map((block, bIdx) => {
        if (block.kind === 'code') {
          return (
            <CodeBlockCard
              key={`${keyPrefix}-code-${bIdx}`}
              code={block.code}
              language={block.language}
            />
          );
        }
        const lines = block.text.split('\n');
        return (
          <React.Fragment key={`${keyPrefix}-txt-${bIdx}`}>
            {lines.map((line, lIdx) => {
              const lineKey = `${keyPrefix}-${bIdx}-${lIdx}`;
              const isLast = lIdx === lines.length - 1;
              if (line.startsWith('> ')) {
                return (
                  <span
                    key={lineKey}
                    className="my-0.5 block border-l-2 border-primary/50 pl-2.5 text-supporting text-muted-foreground"
                  >
                    {renderInlineNodes(line.slice(2), lineKey, emojiSize)}
                  </span>
                );
              }
              return (
                <React.Fragment key={lineKey}>
                  {renderInlineNodes(line, lineKey, emojiSize)}
                  {!isLast ? '\n' : null}
                </React.Fragment>
              );
            })}
          </React.Fragment>
        );
      })}
    </>
  );
}

export function MessageSegmentsRenderer({
  segments,
  body,
  mentions,
  currentUserId,
  isSelf,
  membersById,
  onDirectMessageUser,
  onMentionUser,
  onResourceClick,
}: {
  segments?: MessageSegment[];
  body: string;
  mentions: BusinessResourceRef[];
  currentUserId: string | null;
  isSelf: boolean;
  membersById?: Record<string, UserProfileLookupItem>;
  onDirectMessageUser?: (user: { id: string; label: string }) => void;
  onMentionUser?: (user: { id: string; label: string }) => void;
  onResourceClick: (resource: BusinessResourceRef, anchorEl: HTMLElement) => void;
}) {
  if (Array.isArray(segments) && segments.length > 0) {
    const isSinglePureEmoji =
      segments.length === 1 &&
      segments[0]?.kind === 'text' &&
      isPureCoreEmojiText(segments[0].text);
    return (
      <span>
        {segments.map((seg, segIdx) => {
          if (seg.kind === 'text') {
            return (
              <SafeMarkdownText
                key={`seg-${segIdx}`}
                text={seg.text}
                keyPrefix={`seg-${segIdx}`}
                emojiSize={isSinglePureEmoji ? 36 : 22}
              />
            );
          }
          if (seg.kind === 'code') {
            return (
              <CodeBlockCard
                key={`seg-code-${segIdx}`}
                code={seg.code}
                language={seg.language}
              />
            );
          }
          return (
            <InlineResourceToken
              key={`${segIdx}:${buildBusinessResourceKey(seg.resource)}`}
              resource={seg.resource}
              currentUserId={currentUserId}
              inOwnBubble={isSelf}
              userMeta={seg.resource.type === 'user' ? membersById?.[seg.resource.id] : undefined}
              onDirectMessageUser={onDirectMessageUser}
              onMentionUser={onMentionUser}
              onClick={onResourceClick}
            />
          );
        })}
      </span>
    );
  }

  const isBodyPureEmoji = mentions.length === 0 && isPureCoreEmojiText(body);

  return (
    <>
      {body ? (
        <SafeMarkdownText
          text={body}
          keyPrefix="body"
          emojiSize={isBodyPureEmoji ? 36 : 22}
        />
      ) : null}
      {mentions.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {mentions.map((r) => (
            <InlineResourceToken
              key={buildBusinessResourceKey(r)}
              resource={r}
              currentUserId={currentUserId}
              inOwnBubble={isSelf}
              userMeta={r.type === 'user' ? membersById?.[r.id] : undefined}
              onDirectMessageUser={onDirectMessageUser}
              onMentionUser={onMentionUser}
              onClick={onResourceClick}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}
