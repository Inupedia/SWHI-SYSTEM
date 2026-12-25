import React, { memo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../lib/cn';
import { useEffectiveReduceMotion } from '../provider';
import { Button } from '../ui/button';

export interface AiCodeBlockProps {
  code: string;
  language?: string;
  isStreaming?: boolean;
  className?: string;
}

export const AiCodeBlock = memo(function AiCodeBlock({
  code,
  language,
  isStreaming = false,
  className,
}: AiCodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const write = navigator.clipboard?.writeText;
    if (!write) return;
    void write.call(navigator.clipboard, code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };

  return (
    <div
      data-testid="ai-code-block"
      className={cn('my-2 w-full overflow-hidden rounded-lg border border-border/80 bg-muted/35 text-left shadow-soft', className)}
    >
      <div className="flex items-center justify-between border-b border-border/75 bg-muted/55 px-3 py-1.5 text-caption text-muted-foreground">
        <span className="font-mono font-medium uppercase tracking-wide">
          {language?.trim() || 'text'}{isStreaming ? ' · 生成中' : ''}
        </span>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          tooltip={copied ? '已复制' : '复制代码'}
          onClick={handleCopy}
          className="gap-1 text-caption text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="size-3.5 text-primary" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          <span>{copied ? '已复制' : '复制'}</span>
        </Button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-supporting leading-relaxed text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  );
});

export function AiStreamingCursor({ className }: { className?: string }) {
  const reduceMotion = useEffectiveReduceMotion();
  return (
    <span
      aria-hidden="true"
      data-testid="ai-streaming-cursor"
      className={cn(
        'ml-1 inline-block h-3.5 w-1.5 translate-y-0.5 rounded-xs bg-primary',
        !reduceMotion && 'animate-pulse',
        className
      )}
    />
  );
}

type TopBlock =
  | { kind: 'code'; language?: string; code: string; incomplete?: boolean }
  | { kind: 'markdown'; text: string };

/**
 * Splits fenced code blocks including an unclosed trailing streaming code fence
 * so live token-by-token generation never flickers raw triple backticks.
 */
function splitStreamingCodeFences(raw: string): TopBlock[] {
  const blocks: TopBlock[] = [];
  const lines = raw.split(/\r?\n/);
  let fenceTicks = 0;
  let codeLang: string | undefined;
  let buf: string[] = [];

  const flushMarkdown = () => {
    if (buf.length > 0) {
      blocks.push({ kind: 'markdown', text: buf.join('\n') });
      buf = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (fenceTicks === 0) {
      const openMatch = /^(`{3,})([^\s`]*)(?:\s+.*)?$/.exec(trimmed);
      if (openMatch) {
        flushMarkdown();
        fenceTicks = openMatch[1]!.length;
        codeLang = openMatch[2] || undefined;
        continue;
      }
    } else {
      const closeMatch = /^(`{3,})\s*$/.exec(trimmed);
      if (closeMatch && closeMatch[1]!.length >= fenceTicks) {
        blocks.push({ kind: 'code', language: codeLang, code: buf.join('\n') });
        buf = [];
        fenceTicks = 0;
        codeLang = undefined;
        continue;
      }
    }
    buf.push(line);
  }

  if (fenceTicks > 0) {
    blocks.push({
      kind: 'code',
      language: codeLang,
      code: buf.join('\n'),
      incomplete: true,
    });
  } else {
    flushMarkdown();
  }
  return blocks;
}

type InlineAst =
  | { kind: 'plain'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string };

function tokenizeInline(text: string): InlineAst[] {
  const tokens: InlineAst[] = [];
  const pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*(?!\*)/g;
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
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'italic', value: match[3] });
    }
    lastIdx = pattern.lastIndex;
  }
  if (lastIdx < text.length) {
    tokens.push({ kind: 'plain', value: text.slice(lastIdx) });
  }
  return tokens;
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  let inCode = false;
  for (let idx = 0; idx < trimmed.length; idx += 1) {
    const ch = trimmed[idx]!;
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
    } else if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableHeaderAndDivider(headerLine: string, dividerLine: string): boolean {
  const divTrim = dividerLine.trim();
  if (!divTrim.includes('|')) return false;
  const headerCells = parseTableRow(headerLine);
  const divCells = parseTableRow(divTrim);
  const hasOuterPipes = headerLine.trim().startsWith('|') && divTrim.startsWith('|');
  if (headerCells.length !== divCells.length) return false;
  if (headerCells.length < 2 && !hasOuterPipes) return false;
  return divCells.every((c) => /^:?-{1,}:?$/.test(c));
}

export interface AiMarkdownResponseProps {
  content: string;
  isStreaming?: boolean;
  className?: string;
  /** Optional plain-text span decorator (e.g. for themed emojis or @mentions in Message). */
  renderPlainText?: (text: string, keyPrefix: string) => React.ReactNode;
}

/**
 * Pure React AST streaming GFM Markdown renderer (zero dangerouslySetInnerHTML).
 * Supports headings, ordered/unordered lists, blockquotes, GFM tables, dividers,
 * inline code/bold/italic, and live-streaming fenced code blocks.
 */
export const AiMarkdownResponse = memo(function AiMarkdownResponse({
  content,
  isStreaming = false,
  className,
  renderPlainText,
}: AiMarkdownResponseProps) {
  const renderInline = (text: string, keyPrefix: string): React.ReactNode => {
    const tokens = tokenizeInline(text);
    return tokens.map((tok, idx) => {
      const key = `${keyPrefix}-${idx}`;
      if (tok.kind === 'code') {
        return (
          <code
            key={key}
            className="rounded-sm border border-border/75 bg-muted/65 px-1.5 py-0.5 font-mono text-supporting text-foreground"
          >
            {tok.value}
          </code>
        );
      }
      if (tok.kind === 'bold') {
        return (
          <strong key={key} className="font-semibold text-foreground">
            {renderPlainText ? renderPlainText(tok.value, `${key}-b`) : tok.value}
          </strong>
        );
      }
      if (tok.kind === 'italic') {
        return (
          <em key={key} className="italic">
            {renderPlainText ? renderPlainText(tok.value, `${key}-i`) : tok.value}
          </em>
        );
      }
      return (
        <React.Fragment key={key}>
          {renderPlainText ? renderPlainText(tok.value, `${key}-p`) : tok.value}
        </React.Fragment>
      );
    });
  };

  const renderMarkdownLines = (text: string, blockKey: string, appendCursor: boolean) => {
    const lines = text.split('\n');
    const nodes: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i]!;
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Horizontal divider
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        nodes.push(<hr key={`${blockKey}-hr-${i}`} className="my-2.5 border-border/75" />);
        i += 1;
        continue;
      }

      // Headings (# .. ######)
      const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        const level = headingMatch[1]!.length;
        const headingText = headingMatch[2]!;
        const isLast = appendCursor && i === lines.length - 1;
        const cls =
          level === 1
            ? 'mt-3 mb-1.5 text-detail-title font-semibold text-foreground first:mt-0'
            : level === 2
              ? 'mt-2.5 mb-1 text-section-title font-semibold text-foreground first:mt-0'
              : 'mt-2 mb-0.5 text-body font-semibold text-foreground first:mt-0';
        nodes.push(
          <div key={`${blockKey}-h-${i}`} role="heading" aria-level={level} className={cls}>
            {renderInline(headingText, `${blockKey}-hi-${i}`)}
            {isLast ? <AiStreamingCursor /> : null}
          </div>
        );
        i += 1;
        continue;
      }

      // GFM Table
      if (
        trimmed.includes('|') &&
        i + 1 < lines.length &&
        isTableHeaderAndDivider(line, lines[i + 1]!)
      ) {
        const headers = parseTableRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i]!.trim().includes('|')) {
          rows.push(parseTableRow(lines[i]!));
          i += 1;
        }
        nodes.push(
          <div
            key={`${blockKey}-tbl-${i}`}
            className="my-2 overflow-x-auto rounded-lg border border-border/80"
          >
            <table className="w-full border-collapse text-left text-control">
              <thead className="border-b border-border/80 bg-muted/50 text-supporting font-semibold text-muted-foreground">
                <tr>
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="px-3 py-2">
                      {renderInline(h, `${blockKey}-th-${i}-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/65">
                {rows.map((row, rIdx) => (
                  <tr key={rIdx} className="bg-card/50">
                    {headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-foreground">
                        {renderInline(row[cIdx] ?? '', `${blockKey}-td-${i}-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        const startIdx = i;
        while (i < lines.length && lines[i]!.trim().startsWith('>')) {
          quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''));
          i += 1;
        }
        const isLast = appendCursor && i >= lines.length;
        nodes.push(
          <blockquote
            key={`${blockKey}-bq-${startIdx}`}
            className="my-1.5 rounded-r-md border-l-2 border-primary/45 bg-muted/30 py-1.5 pr-3 pl-3.5 text-body text-muted-foreground"
          >
            {quoteLines.map((ql, qIdx) => (
              <React.Fragment key={qIdx}>
                {qIdx > 0 ? <br /> : null}
                {renderInline(ql, `${blockKey}-bql-${startIdx}-${qIdx}`)}
              </React.Fragment>
            ))}
            {isLast ? <AiStreamingCursor /> : null}
          </blockquote>
        );
        continue;
      }

      // Unordered list
      if (/^[-*•]\s+/.test(trimmed)) {
        const items: string[] = [];
        const startIdx = i;
        while (i < lines.length && /^[-*•]\s+/.test(lines[i]!.trim())) {
          items.push(lines[i]!.trim().replace(/^[-*•]\s+/, ''));
          i += 1;
        }
        const isLastList = appendCursor && i >= lines.length;
        nodes.push(
          <ul
            key={`${blockKey}-ul-${startIdx}`}
            className="my-1.5 list-disc space-y-1 pl-5 text-body leading-relaxed text-foreground marker:text-muted-foreground"
          >
            {items.map((it, itIdx) => (
              <li key={itIdx}>
                {renderInline(it, `${blockKey}-uli-${startIdx}-${itIdx}`)}
                {isLastList && itIdx === items.length - 1 ? <AiStreamingCursor /> : null}
              </li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: Array<{ num: string; body: string }> = [];
        const startIdx = i;
        while (i < lines.length && /^\d+\.\s+/.test(lines[i]!.trim())) {
          const m = /^(\d+)\.\s+([\s\S]*)$/.exec(lines[i]!.trim());
          if (!m) break;
          items.push({ num: m[1]!, body: m[2]! });
          i += 1;
        }
        const isLastList = appendCursor && i >= lines.length;
        nodes.push(
          <ol
            key={`${blockKey}-ol-${startIdx}`}
            className="my-1.5 space-y-1 text-body leading-relaxed text-foreground"
          >
            {items.map((it, itIdx) => (
              <li key={itIdx} className="flex items-baseline gap-2">
                <span className="shrink-0 font-medium text-muted-foreground tabular">
                  {it.num}.
                </span>
                <span className="min-w-0 flex-1">
                  {renderInline(it.body, `${blockKey}-oli-${startIdx}-${itIdx}`)}
                  {isLastList && itIdx === items.length - 1 ? <AiStreamingCursor /> : null}
                </span>
              </li>
            ))}
          </ol>
        );
        continue;
      }

      // Paragraph (coalesce consecutive plain lines)
      const paraLines: string[] = [];
      const startIdx = i;
      while (
        i < lines.length &&
        lines[i]!.trim() !== '' &&
        !/^(?:#{1,6}\s+|[-*•]\s+|\d+\.\s+|>\s*|(?:-{3,}|\*{3,}|_{3,})$)/.test(lines[i]!.trim()) &&
        !(
          lines[i]!.trim().includes('|') &&
          i + 1 < lines.length &&
          isTableHeaderAndDivider(lines[i]!, lines[i + 1]!)
        )
      ) {
        paraLines.push(lines[i]!);
        i += 1;
      }
      const isLastPara = appendCursor && i >= lines.length;
      nodes.push(
        <p
          key={`${blockKey}-p-${startIdx}`}
          className="text-body leading-relaxed text-foreground [overflow-wrap:anywhere]"
        >
          {paraLines.map((pl, pIdx) => (
            <React.Fragment key={pIdx}>
              {pIdx > 0 ? <br /> : null}
              {renderInline(pl, `${blockKey}-pl-${startIdx}-${pIdx}`)}
            </React.Fragment>
          ))}
          {isLastPara ? <AiStreamingCursor /> : null}
        </p>
      );
    }

    if (nodes.length === 0 && appendCursor) {
      return <AiStreamingCursor />;
    }
    return nodes;
  };

  const blocks = splitStreamingCodeFences(content);

  if (blocks.length === 0) {
    return isStreaming ? <AiStreamingCursor className={className} /> : null;
  }

  return (
    <div className={cn('space-y-2 [overflow-wrap:anywhere]', className)}>
      {blocks.map((block, idx) => {
        const isLastBlock = idx === blocks.length - 1;
        if (block.kind === 'code') {
          return (
            <AiCodeBlock
              key={`blk-${idx}`}
              code={block.code}
              language={block.language}
              isStreaming={Boolean(isStreaming && block.incomplete && isLastBlock)}
            />
          );
        }
        return (
          <React.Fragment key={`blk-${idx}`}>
            {renderMarkdownLines(block.text, `blk-${idx}`, Boolean(isStreaming && isLastBlock))}
          </React.Fragment>
        );
      })}
    </div>
  );
});
