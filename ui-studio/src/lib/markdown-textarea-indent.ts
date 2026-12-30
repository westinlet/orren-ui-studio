export const MARKDOWN_INDENT_SPACES = 4;

export interface TextareaIndentInput {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  unindent: boolean;
  spaces?: number;
}

export interface TextareaIndentResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  changed: boolean;
}

export interface MarkdownTextareaLike {
  value: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection?: "forward" | "backward" | "none" | null;
  readOnly?: boolean;
  disabled?: boolean;
  setSelectionRange?: (
    start: number,
    end: number,
    direction?: "forward" | "backward" | "none"
  ) => void;
}

export interface MarkdownTextareaKeyEventLike {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  nativeEvent?: { isComposing?: boolean };
  currentTarget: MarkdownTextareaLike | null;
  preventDefault: () => void;
}

function clampOffset(offset: number, max: number): number {
  if (!Number.isFinite(offset)) return 0;
  return Math.max(0, Math.min(max, Math.trunc(offset)));
}

function isBlankLine(line: string): boolean {
  return line.length === 0 || line === "\r";
}

function countLeadingIndentToRemove(line: string, maxSpaces: number): number {
  if (line.startsWith("\t")) return 1;
  let count = 0;
  while (count < maxSpaces && count < line.length && line[count] === " ") {
    count += 1;
  }
  return count;
}

function computeTouchedBlockBounds(
  value: string,
  start: number,
  end: number
): { blockStart: number; blockEnd: number; excludesTrailingLine: boolean } {
  const blockStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
  const excludesTrailingLine = end > start && value[end - 1] === "\n";
  const effectiveEnd = excludesTrailingLine ? end - 1 : end;
  const nextNewline = value.indexOf("\n", effectiveEnd);
  const blockEnd = nextNewline === -1 ? value.length : nextNewline;
  return { blockStart, blockEnd, excludesTrailingLine };
}

function indentSelectedBlock(
  value: string,
  start: number,
  end: number,
  step: number
): TextareaIndentResult {
  const indent = " ".repeat(step);
  const { blockStart, blockEnd } = computeTouchedBlockBounds(value, start, end);
  const lines = value.slice(blockStart, blockEnd).split("\n");

  let totalAdded = 0;
  let firstLineAdded = 0;
  const nextLines = lines.map((line, index) => {
    if (isBlankLine(line)) return line;
    totalAdded += step;
    if (index === 0) firstLineAdded = step;
    return `${indent}${line}`;
  });

  if (totalAdded === 0) {
    return { value, selectionStart: start, selectionEnd: end, changed: false };
  }

  const nextValue =
    value.slice(0, blockStart) + nextLines.join("\n") + value.slice(blockEnd);
  const nextStart = start === blockStart ? blockStart : start + firstLineAdded;
  const nextEnd = end + totalAdded;
  return {
    value: nextValue,
    selectionStart: nextStart,
    selectionEnd: nextEnd,
    changed: true,
  };
}

function unindentTouchedBlock(
  value: string,
  start: number,
  end: number,
  step: number
): TextareaIndentResult {
  const { blockStart, blockEnd, excludesTrailingLine } =
    computeTouchedBlockBounds(value, start, end);
  const lines = value.slice(blockStart, blockEnd).split("\n");

  let totalRemoved = 0;
  let firstLineRemoved = 0;
  let lastLineRemoved = 0;
  let lastLineOrigStart = blockStart;
  let runningOrigPos = blockStart;

  const nextLines = lines.map((line, index) => {
    lastLineOrigStart = runningOrigPos;
    runningOrigPos += line.length + 1;
    const removed = countLeadingIndentToRemove(line, step);
    totalRemoved += removed;
    if (index === 0) firstLineRemoved = removed;
    if (index === lines.length - 1) lastLineRemoved = removed;
    return removed > 0 ? line.slice(removed) : line;
  });

  if (totalRemoved === 0) {
    return { value, selectionStart: start, selectionEnd: end, changed: false };
  }

  const nextValue =
    value.slice(0, blockStart) + nextLines.join("\n") + value.slice(blockEnd);
  const startCol = start - blockStart;
  const nextStart = start - Math.min(startCol, firstLineRemoved);

  let nextEnd: number;
  if (excludesTrailingLine) {
    nextEnd = end - totalRemoved;
  } else {
    const removedBeforeLast = totalRemoved - lastLineRemoved;
    const endCol = Math.max(0, end - lastLineOrigStart);
    nextEnd = end - removedBeforeLast - Math.min(endCol, lastLineRemoved);
  }

  return {
    value: nextValue,
    selectionStart: nextStart,
    selectionEnd: Math.max(nextStart, nextEnd),
    changed: true,
  };
}

/**
 * Pure text transform for `Tab` / `Shift+Tab` indentation inside a raw Markdown textarea.
 * - `Tab` with collapsed caret inserts `spaces` spaces (default 4) at the caret.
 * - `Tab` with selection indents all non-empty touched lines by `spaces` spaces
 *   (excluding a trailing line when the selection ends at column 0).
 * - `Shift+Tab` unindents the current line or all touched lines by up to `spaces`
 *   leading spaces (or 1 leading tab character).
 */
export function applyMarkdownTextareaIndent(
  input: TextareaIndentInput
): TextareaIndentResult {
  const { value, unindent } = input;
  const step = Math.max(1, Math.trunc(input.spaces ?? MARKDOWN_INDENT_SPACES));
  const start = clampOffset(input.selectionStart, value.length);
  const end = Math.max(start, clampOffset(input.selectionEnd, value.length));

  if (unindent) {
    return unindentTouchedBlock(value, start, end, step);
  }

  if (start === end) {
    const indent = " ".repeat(step);
    return {
      value: value.slice(0, start) + indent + value.slice(end),
      selectionStart: start + step,
      selectionEnd: end + step,
      changed: true,
    };
  }

  return indentSelectedBlock(value, start, end, step);
}

/**
 * KeyDown handler for raw Markdown `<textarea>` elements supporting `Tab` / `Shift+Tab`
 * indentation while preserving selection bounds across controlled React updates.
 * Returns `true` when the key event was handled.
 */
export function handleMarkdownTextareaTabKeyDown(
  event: MarkdownTextareaKeyEventLike,
  onChange: (nextValue: string) => void,
  options?: { spaces?: number }
): boolean {
  if (event.key !== "Tab") return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.isComposing || event.nativeEvent?.isComposing) return false;

  const target = event.currentTarget;
  if (!target || target.readOnly || target.disabled) return false;

  event.preventDefault();

  const result = applyMarkdownTextareaIndent({
    value: target.value,
    selectionStart: target.selectionStart ?? 0,
    selectionEnd: target.selectionEnd ?? 0,
    unindent: Boolean(event.shiftKey),
    spaces: options?.spaces,
  });

  if (!result.changed) return true;

  const direction = target.selectionDirection ?? undefined;
  target.value = result.value;
  target.setSelectionRange?.(
    result.selectionStart,
    result.selectionEnd,
    direction
  );
  onChange(result.value);

  if (typeof queueMicrotask === "function") {
    queueMicrotask(() => {
      const stillFocused =
        typeof document === "undefined" ||
        (document.activeElement as unknown) === target;
      if (stillFocused && target.value === result.value) {
        target.setSelectionRange?.(
          result.selectionStart,
          result.selectionEnd,
          direction
        );
      }
    });
  }

  return true;
}
