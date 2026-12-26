import type React from "react";
import type { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import LinkExt from "@tiptap/extension-link";
import ImageExt from "@tiptap/extension-image";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table as TableIcon,
} from "lucide-react";
import { isSafeExternalUrl } from "@westinlet/orren-core";
import type { OrrenArtifactComment } from "../../../types";

export interface SlashCommandItem {
  id:
    | "h1"
    | "h2"
    | "h3"
    | "bullet"
    | "ordered"
    | "todo"
    | "code"
    | "quote"
    | "table"
    | "divider";
  label: string;
  description: string;
  keywords: string;
  icon: React.ComponentType<{ size?: number }>;
}

export interface DocumentBubbleAnchor {
  top: number;
  left: number;
  selectedText: string;
  prefixContext?: string;
  suffixContext?: string;
}

export interface SlashTriggerMatch {
  query: string;
  range: { from: number; to: number };
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  { id: "h1", label: "Heading 1", description: "Large section heading", keywords: "h1 title heading", icon: Heading1 },
  { id: "h2", label: "Heading 2", description: "Medium section heading", keywords: "h2 subtitle heading", icon: Heading2 },
  { id: "h3", label: "Heading 3", description: "Small subsection heading", keywords: "h3 heading", icon: Heading3 },
  { id: "bullet", label: "Bullet List", description: "Bulleted list", keywords: "bullet ul list", icon: List },
  { id: "ordered", label: "Numbered List", description: "Numbered list", keywords: "number ordered ol list", icon: ListOrdered },
  { id: "todo", label: "Checklist", description: "To-do items with checkboxes", keywords: "todo task checklist", icon: CheckSquare },
  { id: "code", label: "Code Block", description: "Fenced code snippet", keywords: "code snippet pre", icon: Code2 },
  { id: "quote", label: "Quote", description: "Callout or blockquote", keywords: "quote blockquote callout", icon: Quote },
  { id: "table", label: "Table", description: "Insert a 3×3 table", keywords: "table grid", icon: TableIcon },
  { id: "divider", label: "Divider", description: "Horizontal rule", keywords: "hr divider line", icon: Minus },
];

export function createDocumentEditorExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
    }),
    Placeholder.configure({
      placeholder: "Start writing, or type '/' for commands…",
    }),
    LinkExt.configure({
      openOnClick: false,
      autolink: true,
      isAllowedUri: (url) => isSafeExternalUrl(url),
      shouldAutoLink: (url) => isSafeExternalUrl(url),
    }),
    ImageExt.configure({
      allowBase64: false,
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
  ];
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function injectReviewHighlights(
  html: string,
  comments: OrrenArtifactComment[],
  activeCommentId?: string | null
): string {
  const roots = comments.filter(
    (c) =>
      !c.parentCommentId &&
      (c.status !== "resolved" || c._id === activeCommentId) &&
      c.anchor &&
      c.anchor.quotedText.trim().length >= 2
  );
  if (roots.length === 0) return html;

  let result = html;
  for (const c of roots) {
    const quote = c.anchor!.quotedText.trim();
    const escaped = escapeHtml(quote);
    const idx = result.indexOf(escaped);
    if (idx === -1) continue;
    // Avoid injecting inside an HTML tag attribute
    const lastOpen = result.lastIndexOf("<", idx);
    const lastClose = result.lastIndexOf(">", idx);
    if (lastOpen > lastClose) continue;
    const isActive = activeCommentId === c._id;
    const statusClass =
      c.status === "addressed"
        ? "orren-review-mark-addressed"
        : "orren-review-mark-open";
    const mark = `<mark class="orren-review-mark ${statusClass}${isActive ? " orren-review-mark-active" : ""}" data-orren-comment-id="${escapeHtml(c._id)}">${escaped}</mark>`;
    result =
      result.slice(0, idx) + mark + result.slice(idx + escaped.length);
  }
  return result;
}

export function detectSlashTrigger(ed: Editor): SlashTriggerMatch | null {
  const { from, empty } = ed.state.selection;
  if (!empty) return null;
  const $from = ed.state.selection.$from;
  const textBefore = $from.parent.textBetween(
    0,
    $from.parentOffset,
    undefined,
    "\ufffc"
  );
  const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9-]*)$/);
  if (!match) return null;
  const query = match[1] ?? "";
  return {
    query,
    range: { from: from - query.length - 1, to: from },
  };
}

export function computeEditorBubbleAnchor(
  ed: Editor,
  container: HTMLDivElement | null
): DocumentBubbleAnchor | null {
  const { from, to, empty } = ed.state.selection;
  if (empty || to - from < 1) return null;
  const selectedText = ed.state.doc.textBetween(from, to, " ").trim();
  if (!selectedText) return null;
  const domSel = window.getSelection();
  if (!domSel || domSel.rangeCount === 0 || !container) return null;
  const rect = domSel.getRangeAt(0).getBoundingClientRect();
  const parentRect = container.getBoundingClientRect();
  const prefixContext = ed.state.doc
    .textBetween(Math.max(0, from - 40), from, " ")
    .trim();
  const suffixContext = ed.state.doc
    .textBetween(to, Math.min(ed.state.doc.content.size, to + 40), " ")
    .trim();
  return {
    top: Math.max(8, rect.top - parentRect.top - 42),
    left: Math.max(
      8,
      Math.min(
        parentRect.width - 260,
        rect.left - parentRect.left + rect.width / 2 - 110
      )
    ),
    selectedText,
    prefixContext,
    suffixContext,
  };
}

export function computeReviewBubbleAnchor(
  reviewEl: HTMLDivElement | null,
  containerEl: HTMLDivElement | null
): DocumentBubbleAnchor | null {
  if (!reviewEl || !containerEl) return null;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const text = sel.toString().trim();
  if (!text) return null;
  const range = sel.getRangeAt(0);
  if (!reviewEl.contains(range.commonAncestorContainer)) return null;
  const rect = range.getBoundingClientRect();
  const parentRect = containerEl.getBoundingClientRect();
  return {
    top: Math.max(8, rect.top - parentRect.top - 40),
    left: Math.max(
      8,
      Math.min(
        parentRect.width - 170,
        rect.left - parentRect.left + rect.width / 2 - 75
      )
    ),
    selectedText: text,
  };
}

export function executeSlashCommand(
  editor: Editor,
  cmd: SlashCommandItem,
  slashRange: { from: number; to: number } | null
): void {
  if (slashRange) {
    editor.chain().focus().deleteRange(slashRange).run();
  }
  const chain = editor.chain().focus();
  switch (cmd.id) {
    case "h1":
      chain.toggleHeading({ level: 1 }).run();
      break;
    case "h2":
      chain.toggleHeading({ level: 2 }).run();
      break;
    case "h3":
      chain.toggleHeading({ level: 3 }).run();
      break;
    case "bullet":
      chain.toggleBulletList().run();
      break;
    case "ordered":
      chain.toggleOrderedList().run();
      break;
    case "todo":
      chain.toggleTaskList().run();
      break;
    case "code":
      chain.toggleCodeBlock().run();
      break;
    case "quote":
      chain.toggleBlockquote().run();
      break;
    case "table":
      chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      break;
    case "divider":
      chain.setHorizontalRule().run();
      break;
  }
}
