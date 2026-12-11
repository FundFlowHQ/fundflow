'use client';

import React from 'react';

/**
 * Minimal, safe markdown preview for grant proposals.
 *
 * Security: the input is rendered as React text nodes only — raw HTML
 * in the proposal is never injected (no dangerouslySetInnerHTML), and
 * links are only rendered for http(s) URLs. Supported: headings,
 * bold, italic, inline code, links, bullet/numbered lists, paragraphs.
 */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={key} className="font-mono text-[0.85em] bg-gray-100 dark:bg-gray-800 px-1 rounded">
          {token.slice(1, -1)}
        </code>
      );
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline break-all"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export default function MarkdownPreview({ source }: { source: string }) {
  const lines = source.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  // Single monotonic key counter: mixing line indexes and block
  // counts produced duplicate React keys.
  let blockKey = 0;

  function flushList() {
    if (listItems.length === 0) return;
    const listKey = blockKey++;
    const items = listItems.map((item, idx) => (
      <li key={idx}>{renderInline(item, `li-${listKey}-${idx}`)}</li>
    ));
    blocks.push(
      listOrdered ? (
        <ol key={listKey} className="list-decimal pl-5 flex flex-col gap-1">
          {items}
        </ol>
      ) : (
        <ul key={listKey} className="list-disc pl-5 flex flex-col gap-1">
          {items}
        </ul>
      )
    );
    listItems = [];
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trimEnd();
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      const className =
        level === 1
          ? 'text-base font-semibold'
          : level === 2
            ? 'text-sm font-semibold'
            : 'text-sm font-medium';
      blocks.push(
        <p key={blockKey++} className={className}>
          {renderInline(heading[2], `h-${idx}`)}
        </p>
      );
    } else if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (listItems.length > 0 && ordered !== listOrdered) flushList();
      listOrdered = ordered;
      listItems.push((bullet ?? numbered)![1]);
    } else if (line.trim() === '') {
      flushList();
    } else {
      flushList();
      blocks.push(<p key={blockKey++}>{renderInline(line, `p-${idx}`)}</p>);
    }
  });
  flushList();

  if (blocks.length === 0) {
    return <p className="text-sm text-gray-400">Nothing to preview yet.</p>;
  }
  return (
    <div className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed flex flex-col gap-2 break-words">
      {blocks}
    </div>
  );
}
