import React from "react";
import { cn } from "../../../lib/utils";
import { isLikelyInlineMath, renderLatexNodes } from "./markdown-latex";

type TableAlign = "left" | "center" | "right" | undefined;

const HR_REGEX = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const HEADING_REGEX = /^(#{1,6})\s+(.*)$/;
const FENCE_OPEN_REGEX = /^\s*(`{3,}|~{3,})(.*)$/;
const UL_ITEM_REGEX = /^(\s*)([-*+])\s+(.*)$/;
const OL_ITEM_REGEX = /^(\s*)(\d+)\.\s+(.*)$/;
const TASK_PREFIX_REGEX = /^\[([ xX])\]\s+(.*)$/;
const QUOTE_REGEX = /^\s*>\s?(.*)$/;
const TABLE_SEP_CELL_REGEX = /^:?-{1,}:?$/;
const TABLE_SEP_PARTIAL_REGEX = /^[\s|:-]+$/;
const MATH_BLOCK_DOLLAR_OPEN = /^\s*\$\$(.*)$/;
const MATH_BLOCK_BRACKET_OPEN = /^\s*\\\[(.*)$/;

export type RenderCodeBlock = (
  code: string,
  lang: string,
  key: number
) => React.ReactNode;

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) {
    trimmed = trimmed.slice(0, -1);
  }
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let idx = 0; idx < trimmed.length; idx++) {
    const ch = trimmed[idx]!;
    if (ch === "\\" && idx + 1 < trimmed.length && trimmed[idx + 1] === "|") {
      current += "|";
      idx++;
      continue;
    }
    if (ch === "`") {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableSeparator(
  line: string,
  streaming?: boolean,
  isLastLine?: boolean
): TableAlign[] | null {
  const trimmed = line.trim();
  // Require at least one pipe so a plain `---` horizontal rule below a paragraph
  // containing `|` is never misparsed as a table.
  if (!trimmed.includes("|")) return null;
  if (!TABLE_SEP_PARTIAL_REGEX.test(trimmed)) return null;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;

  const toAlign = (cell: string): TableAlign => {
    if (cell.length >= 2 && cell.startsWith(":") && cell.endsWith(":")) return "center";
    if (cell.endsWith(":")) return "right";
    if (cell.startsWith(":")) return "left";
    return undefined;
  };

  // While streaming the separator line itself, allow partially typed cells
  if (streaming && isLastLine) {
    const hasDash = cells.some((c) => /^-+$|^:?-+:?$/.test(c));
    if (!hasDash) return null;
    return cells.map(toAlign);
  }

  if (!cells.every((c) => TABLE_SEP_CELL_REGEX.test(c))) return null;
  return cells.map(toAlign);
}

function isTableStart(
  lines: string[],
  index: number,
  streaming?: boolean
): boolean {
  if (index + 1 >= lines.length) return false;
  const headerLine = lines[index]!;
  const sepLine = lines[index + 1]!;
  if (!headerLine.includes("|")) return false;
  const headerCells = splitTableRow(headerLine);
  if (headerCells.length < 2 && !headerLine.trim().startsWith("|")) return false;
  const isLast = index + 1 === lines.length - 1;
  return parseTableSeparator(sepLine, streaming, isLast) !== null;
}

function renderInline(text: string, depth = 0): React.ReactNode[] {
  if (!text || depth > 4) return [text];
  const tokens: React.ReactNode[] = [];
  const regex =
    /(`[^`\n]+`|\\\$|\\\(([^\n]+?)\\\)|(?<!\\)\$(?!\s)([^\n$]+?)(?<!\s)\$(?!\d)|!\[([^\]\n]*)\]\(((?:https?:\/\/|\/(?![/\\]))[^\s)\\]+)\)|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:|\/(?![/\\]))[^\s)\\]+)\)|\*\*\*((?:[^*\n]|\*(?!\*\*))+?)\*\*\*|___((?:[^_\n]|_(?!__))+?)___|\*\*((?:[^*\n]|\*(?!\*))+?)\*\*|__((?:[^_\n]|_(?!_))+?)__|~~((?:[^~\n]|~(?!~))+?)~~|\*(?!\s)([^*\n]+?)(?<!\s)\*|(?<![\w])_(?!\s)([^_\n]+?)(?<!\s)_(?![\w])|(https?:\/\/[^\s<>()\\]+))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0]!;
    if (raw.startsWith("`")) {
      tokens.push(
        <code key={key++} className="orren-inline-code">
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw === "\\$") {
      tokens.push("$");
    } else if (match[2] !== undefined) {
      tokens.push(
        <span key={key++} className="orren-math-inline">
          {renderLatexNodes(match[2])}
        </span>
      );
    } else if (match[3] !== undefined) {
      if (isLikelyInlineMath(match[3])) {
        tokens.push(
          <span key={key++} className="orren-math-inline">
            {renderLatexNodes(match[3])}
          </span>
        );
      } else {
        tokens.push(raw);
      }
    } else if (match[4] !== undefined && match[5] && !match[5].includes("\\")) {
      tokens.push(
        <img
          key={key++}
          src={match[5]}
          alt={match[4]}
          className="orren-md-img"
          loading="lazy"
        />
      );
    } else if (match[6] && match[7] && !match[7].includes("\\")) {
      tokens.push(
        <a
          key={key++}
          href={match[7]}
          target="_blank"
          rel="noopener noreferrer"
          className="orren-link"
        >
          {renderInline(match[6], depth + 1)}
        </a>
      );
    } else if (match[8] || match[9]) {
      tokens.push(
        <strong key={key++}>
          <em>{renderInline(match[8] ?? match[9]!, depth + 1)}</em>
        </strong>
      );
    } else if (match[10] || match[11]) {
      tokens.push(
        <strong key={key++}>{renderInline(match[10] ?? match[11]!, depth + 1)}</strong>
      );
    } else if (match[12]) {
      tokens.push(
        <del key={key++} className="orren-md-del">
          {renderInline(match[12], depth + 1)}
        </del>
      );
    } else if (match[13] || match[14]) {
      tokens.push(
        <em key={key++}>{renderInline(match[13] ?? match[14]!, depth + 1)}</em>
      );
    } else if (match[15]) {
      // Strip trailing punctuation from bare autolinks
      let url = match[15];
      let trailing = "";
      while (/[.,;:!?]$/.test(url)) {
        trailing = url.slice(-1) + trailing;
        url = url.slice(0, -1);
      }
      tokens.push(
        <a
          key={key++}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="orren-link"
        >
          {url}
        </a>
      );
      if (trailing) tokens.push(trailing);
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

// Stabilize unfinished syntax on the active streaming tail without flickering.
export function streamingTail(lines: string[]) {
  const last = lines.length - 1;
  if (last < 0) return;

  // Check if we're currently inside an unclosed fenced code block or display math block
  let openFenceChar: string | null = null;
  let openFenceLen = 0;
  let inMathBlock: "$$" | "\\[" | null = null;
  for (const l of lines) {
    if (!inMathBlock) {
      const m = l.match(FENCE_OPEN_REGEX);
      if (m) {
        const fence = m[1]!;
        if (!openFenceChar) {
          openFenceChar = fence[0]!;
          openFenceLen = fence.length;
        } else if (
          fence[0] === openFenceChar &&
          fence.length >= openFenceLen &&
          !m[2]!.trim()
        ) {
          openFenceChar = null;
          openFenceLen = 0;
        }
        continue;
      }
    }
    if (!openFenceChar) {
      const trimmed = l.trim();
      if (!inMathBlock) {
        if (trimmed.startsWith("$$")) {
          if (!(trimmed.length > 2 && trimmed.endsWith("$$"))) {
            inMathBlock = "$$";
          }
        } else if (trimmed.startsWith("\\[")) {
          if (!trimmed.endsWith("\\]")) {
            inMathBlock = "\\[";
          }
        }
      } else if (inMathBlock === "$$" && trimmed.endsWith("$$")) {
        inMathBlock = null;
      } else if (inMathBlock === "\\[" && trimmed.endsWith("\\]")) {
        inMathBlock = null;
      }
    }
  }
  if (openFenceChar || inMathBlock) return;

  const line = lines[last] ?? "";
  // Avoid flickering incomplete fence, heading, bullet, or horizontal-rule markers mid-token
  if (/^\s*(?:`{1,2}|~{1,2}|-{1,2}|_{1,2}|\*{1,2}|#{1,6})\s*$/.test(line)) {
    lines[last] = "";
    return;
  }

  // Separate any leading block prefix (list marker, blockquote, heading) so
  // e.g. `* bullet item` isn't mistaken for an unclosed `*italic*` span.
  const prefixMatch = line.match(
    /^(\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+|>\s*|#{1,6}\s+))(.*)$/
  );
  const prefix = prefixMatch ? prefixMatch[1]! : "";
  let tail = (prefixMatch ? prefixMatch[2]! : line)
    .replace(/!\[([^\]\n]*)\]\([^)\s]*$/, "$1")
    .replace(/\[([^\]\n]+)\]\([^)\s]*$/, "$1");

  // Auto-close unmatched inline code, bold, strikethrough, and italic tokens
  if ((tail.match(/`/g)?.length ?? 0) % 2) tail += "`";
  // Only close formatting markers outside inline code spans
  const outsideCode = tail.replace(/`[^`]*`/g, "");
  if ((outsideCode.match(/\*\*/g)?.length ?? 0) % 2) {
    tail += "**";
  } else {
    const withoutBold = outsideCode.replace(/\*\*/g, "");
    const openItalics = withoutBold.match(/(^|[^\w*])\*(?=\S)/g)?.length ?? 0;
    const allStars = withoutBold.match(/\*/g)?.length ?? 0;
    if (allStars % 2 === 1 && openItalics > 0) tail += "*";
  }
  if ((outsideCode.match(/~~/g)?.length ?? 0) % 2) tail += "~~";

  // Auto-close unfinished inline LaTeX spans while streaming (e.g. "$\rightarrow" or "\(x+1")
  const outsideCodeNoEsc = outsideCode.replace(/\\\$/g, "");
  if (outsideCodeNoEsc.includes("\\(") && !outsideCodeNoEsc.endsWith("\\)")) {
    const opens = outsideCodeNoEsc.match(/\\\(/g)?.length ?? 0;
    const closes = outsideCodeNoEsc.match(/\\\)/g)?.length ?? 0;
    if (opens > closes) tail += "\\)";
  } else if (/(?<!\\)\$\\[a-zA-Z0-9^{}_+\-*/=\s]+$/.test(tail)) {
    const dollarCount = (outsideCodeNoEsc.match(/\$/g)?.length ?? 0);
    if (dollarCount % 2 === 1) tail += "$";
  }

  lines[last] = prefix + tail;
}

function isBlockStarter(
  lines: string[],
  index: number,
  streaming?: boolean
): boolean {
  const line = lines[index]!;
  if (!line.trim()) return true;
  if (FENCE_OPEN_REGEX.test(line)) return true;
  if (MATH_BLOCK_DOLLAR_OPEN.test(line) || MATH_BLOCK_BRACKET_OPEN.test(line)) return true;
  if (HR_REGEX.test(line)) return true;
  if (HEADING_REGEX.test(line)) return true;
  if (UL_ITEM_REGEX.test(line)) return true;
  if (OL_ITEM_REGEX.test(line)) return true;
  if (QUOTE_REGEX.test(line)) return true;
  if (isTableStart(lines, index, streaming)) return true;
  return false;
}

function consumeFencedCodeBlock(
  lines: string[],
  startIndex: number,
  fenceMatch: RegExpMatchArray,
  key: number,
  renderCodeBlock: RenderCodeBlock
): { node: React.ReactNode; nextIndex: number } {
  const fenceChar = fenceMatch[1]![0]!;
  const fenceLen = fenceMatch[1]!.length;
  const lang = fenceMatch[2]!.trim().split(/\s+/)[0] || "";
  const codeLines: string[] = [];
  let i = startIndex + 1;
  while (i < lines.length) {
    const cur = lines[i]!;
    const closeMatch = cur.match(FENCE_OPEN_REGEX);
    if (
      closeMatch &&
      closeMatch[1]![0] === fenceChar &&
      closeMatch[1]!.length >= fenceLen &&
      !closeMatch[2]!.trim()
    ) {
      i++; // consume closing fence
      break;
    }
    codeLines.push(cur);
    i++;
  }
  return {
    node: renderCodeBlock(codeLines.join("\n"), lang, key),
    nextIndex: i,
  };
}

function consumeDisplayMathBlock(
  lines: string[],
  startIndex: number,
  closeDelim: "$$" | "\\]",
  afterOpen: string,
  key: number
): { node: React.ReactNode; nextIndex: number } {
  const mathLines: string[] = [];
  let i = startIndex;
  const sameLineClose = afterOpen.indexOf(closeDelim);
  if (sameLineClose !== -1) {
    const inner = afterOpen.slice(0, sameLineClose).trim();
    if (inner) mathLines.push(inner);
    i++;
  } else {
    if (afterOpen.trim()) mathLines.push(afterOpen);
    i++;
    while (i < lines.length) {
      const cur = lines[i]!;
      const closeIdx = cur.indexOf(closeDelim);
      if (closeIdx !== -1) {
        const beforeClose = cur.slice(0, closeIdx);
        if (beforeClose.trim()) mathLines.push(beforeClose);
        i++;
        break;
      }
      mathLines.push(cur);
      i++;
    }
  }
  return {
    node: (
      <div key={key} className="orren-math-block">
        {renderLatexNodes(mathLines.join("\n").trim())}
      </div>
    ),
    nextIndex: i,
  };
}

function consumeTableBlock(
  lines: string[],
  startIndex: number,
  streaming: boolean | undefined,
  key: number
): { node: React.ReactNode; nextIndex: number } {
  const headerCells = splitTableRow(lines[startIndex]!);
  const alignments =
    parseTableSeparator(
      lines[startIndex + 1]!,
      streaming,
      startIndex + 1 === lines.length - 1
    ) ?? [];
  const colCount = Math.max(headerCells.length, alignments.length);
  let i = startIndex + 2;

  const bodyRows: string[][] = [];
  while (
    i < lines.length &&
    lines[i]!.trim() !== "" &&
    lines[i]!.includes("|") &&
    !FENCE_OPEN_REGEX.test(lines[i]!) &&
    !HR_REGEX.test(lines[i]!) &&
    !HEADING_REGEX.test(lines[i]!)
  ) {
    bodyRows.push(splitTableRow(lines[i]!));
    i++;
  }

  return {
    node: (
      <div key={key} className="orren-md-table-wrap">
        <table className="orren-md-table">
          <thead>
            <tr>
              {Array.from({ length: colCount }, (_, colIdx) => (
                <th
                  key={colIdx}
                  style={
                    alignments[colIdx]
                      ? { textAlign: alignments[colIdx] }
                      : undefined
                  }
                >
                  {renderInline(headerCells[colIdx] ?? "")}
                </th>
              ))}
            </tr>
          </thead>
          {bodyRows.length > 0 && (
            <tbody>
              {bodyRows.map((row, rowIdx) => (
                <tr key={rowIdx}>
                  {Array.from({ length: colCount }, (_, colIdx) => (
                    <td
                      key={colIdx}
                      style={
                        alignments[colIdx]
                          ? { textAlign: alignments[colIdx] }
                          : undefined
                      }
                    >
                      {renderInline(row[colIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
    ),
    nextIndex: i,
  };
}

function consumeUnorderedListBlock(
  lines: string[],
  startIndex: number,
  key: number
): { node: React.ReactNode; nextIndex: number } {
  const items: React.ReactNode[] = [];
  let hasTasks = false;
  let i = startIndex;
  while (i < lines.length) {
    const m = lines[i]!.match(UL_ITEM_REGEX);
    if (!m) break;
    const indent = Math.floor((m[1]?.length ?? 0) / 2);
    const body = m[3] ?? "";
    const taskMatch = body.match(TASK_PREFIX_REGEX);
    if (taskMatch) {
      hasTasks = true;
      const checked = taskMatch[1]!.toLowerCase() === "x";
      items.push(
        <li
          key={items.length}
          className="orren-md-task-item"
          style={indent > 0 ? { marginLeft: `${Math.min(indent, 4) * 16}px` } : undefined}
        >
          <input
            type="checkbox"
            checked={checked}
            readOnly
            tabIndex={-1}
            aria-label={checked ? "Completed task" : "Incomplete task"}
            className="orren-md-task-box"
          />
          <span className={checked ? "orren-md-task-done" : undefined}>
            {renderInline(taskMatch[2] ?? "")}
          </span>
        </li>
      );
    } else {
      items.push(
        <li
          key={items.length}
          style={indent > 0 ? { marginLeft: `${Math.min(indent, 4) * 16}px` } : undefined}
        >
          {renderInline(body)}
        </li>
      );
    }
    i++;
  }
  return {
    node: (
      <ul key={key} className={cn("orren-md-ul", hasTasks && "orren-md-task-list")}>
        {items}
      </ul>
    ),
    nextIndex: i,
  };
}

function consumeOrderedListBlock(
  lines: string[],
  startIndex: number,
  key: number
): { node: React.ReactNode; nextIndex: number } {
  const firstMatch = lines[startIndex]!.match(OL_ITEM_REGEX);
  const startNum = Number(firstMatch?.[2] ?? 1);
  const items: React.ReactNode[] = [];
  let i = startIndex;
  while (i < lines.length) {
    const m = lines[i]!.match(OL_ITEM_REGEX);
    if (!m) break;
    const indent = Math.floor((m[1]?.length ?? 0) / 2);
    items.push(
      <li
        key={items.length}
        style={indent > 0 ? { marginLeft: `${Math.min(indent, 4) * 16}px` } : undefined}
      >
        {renderInline(m[3] ?? "")}
      </li>
    );
    i++;
  }
  return {
    node: (
      <ol
        key={key}
        start={Number.isFinite(startNum) && startNum > 1 ? startNum : undefined}
        className="orren-md-ol"
      >
        {items}
      </ol>
    ),
    nextIndex: i,
  };
}

export function renderBlocks(
  lines: string[],
  streaming: boolean | undefined,
  renderCodeBlock: RenderCodeBlock
): React.ReactNode[] {
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i]!;

    // 1. Fenced code block (``` or ~~~)
    const fenceMatch = line.match(FENCE_OPEN_REGEX);
    if (fenceMatch) {
      const res = consumeFencedCodeBlock(lines, i, fenceMatch, key++, renderCodeBlock);
      blocks.push(res.node);
      i = res.nextIndex;
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    // 1b. Display Math block ($$ ... $$ or \[ ... \])
    const dollarMathOpen = line.match(MATH_BLOCK_DOLLAR_OPEN);
    const bracketMathOpen = !dollarMathOpen
      ? line.match(MATH_BLOCK_BRACKET_OPEN)
      : null;
    if (dollarMathOpen || bracketMathOpen) {
      const closeDelim = dollarMathOpen ? "$$" : "\\]";
      const afterOpen = (dollarMathOpen ? dollarMathOpen[1] : bracketMathOpen![1]) ?? "";
      const res = consumeDisplayMathBlock(lines, i, closeDelim, afterOpen, key++);
      blocks.push(res.node);
      i = res.nextIndex;
      continue;
    }

    // 2. Horizontal rule (---, ***, ___)
    if (HR_REGEX.test(line)) {
      blocks.push(<hr key={key++} className="orren-md-hr" />);
      i++;
      continue;
    }

    // 3. Headings (# through ######)
    const headingMatch = line.match(HEADING_REGEX);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const text = headingMatch[2]!;
      blocks.push(
        <div
          key={key++}
          className={cn(
            "orren-md-heading",
            level === 1 && "orren-md-h1",
            level === 2 && "orren-md-h2",
            level === 3 && "orren-md-h3",
            level >= 4 && "orren-md-h4"
          )}
        >
          {renderInline(text)}
        </div>
      );
      i++;
      continue;
    }

    // 4. GFM Table (including streaming partial rows)
    if (isTableStart(lines, i, streaming)) {
      const res = consumeTableBlock(lines, i, streaming, key++);
      blocks.push(res.node);
      i = res.nextIndex;
      continue;
    }

    // 5. Unordered & task lists (with indentation support)
    if (UL_ITEM_REGEX.test(line)) {
      const res = consumeUnorderedListBlock(lines, i, key++);
      blocks.push(res.node);
      i = res.nextIndex;
      continue;
    }

    // 6. Ordered list (with indentation support)
    if (OL_ITEM_REGEX.test(line)) {
      const res = consumeOrderedListBlock(lines, i, key++);
      blocks.push(res.node);
      i = res.nextIndex;
      continue;
    }

    // 7. Blockquote (supports rich nested blocks inside)
    if (QUOTE_REGEX.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const m = lines[i]!.match(QUOTE_REGEX);
        if (!m) break;
        quoteLines.push(m[1] ?? "");
        i++;
      }
      blocks.push(
        <blockquote key={key++} className="orren-md-quote">
          {renderBlocks(
            quoteLines,
            Boolean(streaming && i === lines.length),
            renderCodeBlock
          )}
        </blockquote>
      );
      continue;
    }

    // 8. Paragraph
    const paraLines: string[] = [];
    while (i < lines.length && !isBlockStarter(lines, i, streaming)) {
      paraLines.push(lines[i]!);
      i++;
    }
    if (paraLines.length === 0) {
      // Defensive advance if a line didn't match any handler above
      paraLines.push(lines[i]!);
      i++;
    }
    blocks.push(
      <p key={key++} className="orren-md-p">
        {renderInline(paraLines.join("\n"))}
      </p>
    );
  }

  return blocks;
}
