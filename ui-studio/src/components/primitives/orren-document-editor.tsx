"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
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
  Bold,
  CheckSquare,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquarePlus,
  Minus,
  Quote,
  Strikethrough,
  Table as TableIcon,
} from "lucide-react";
import { cn } from "../../lib/utils";
import {
  artifactHtmlToMarkdown,
  artifactMarkdownToHtml,
} from "../../lib/artifact-markdown";
import type {
  OrrenArtifactComment,
  OrrenArtifactCommentAnchor,
} from "../../types";

interface SlashCommandItem {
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

const SLASH_COMMANDS: SlashCommandItem[] = [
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

export interface OrrenDocumentEditorProps {
  markdown: string;
  /** External monotonic revision used to sync remote human/agent updates without losing focus. */
  revision: number;
  mode: "edit" | "review";
  canEdit?: boolean;
  canComment?: boolean;
  comments?: OrrenArtifactComment[];
  activeCommentId?: string | null;
  resolveArtifactImageUrl?: (artifactId: string) => string;
  onChange?: (nextMarkdown: string) => void;
  onSelectComment?: (commentId: string) => void;
  onRequestAddComment?: (anchor: OrrenArtifactCommentAnchor) => void;
  className?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function injectReviewHighlights(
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

export function OrrenDocumentEditor({
  markdown,
  revision,
  mode,
  canEdit = true,
  canComment = true,
  comments = [],
  activeCommentId,
  resolveArtifactImageUrl,
  onChange,
  onSelectComment,
  onRequestAddComment,
  className,
}: OrrenDocumentEditorProps) {
  const [editorView, setEditorView] = useState<"rich" | "raw">("rich");
  const [rawText, setRawText] = useState(markdown);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashRange, setSlashRange] = useState<{ from: number; to: number } | null>(null);
  const [bubbleAnchor, setBubbleAnchor] = useState<{
    top: number;
    left: number;
    selectedText: string;
    prefixContext?: string;
    suffixContext?: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(markdown);
  const lastSyncedRevisionRef = useRef<number>(revision);
  const syncingExternalRef = useRef(false);

  const isEditable = mode === "edit" && canEdit;

  const editor = useEditor({
    immediatelyRender: false,
    editable: isEditable,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      Placeholder.configure({
        placeholder: "Start writing, or type '/' for commands…",
      }),
      LinkExt.configure({
        openOnClick: false,
        autolink: true,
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
    ],
    content: artifactMarkdownToHtml(markdown, resolveArtifactImageUrl),
    onUpdate: ({ editor: ed }) => {
      if (syncingExternalRef.current) return;
      const md = artifactHtmlToMarkdown(ed.getHTML());
      lastEmittedRef.current = md;
      setRawText(md);
      onChange?.(md);

      // Detect `/` slash command trigger in current paragraph
      const { from, empty } = ed.state.selection;
      if (empty) {
        const $from = ed.state.selection.$from;
        const textBefore = $from.parent.textBetween(
          0,
          $from.parentOffset,
          undefined,
          "\ufffc"
        );
        const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9-]*)$/);
        if (match) {
          const query = match[1] ?? "";
          setSlashQuery(query);
          setSlashIndex(0);
          setSlashRange({ from: from - query.length - 1, to: from });
          setSlashOpen(true);
        } else {
          setSlashOpen(false);
        }
      } else {
        setSlashOpen(false);
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty } = ed.state.selection;
      if (empty || to - from < 1) {
        setBubbleAnchor(null);
        return;
      }
      const selectedText = ed.state.doc.textBetween(from, to, " ").trim();
      if (!selectedText) {
        setBubbleAnchor(null);
        return;
      }
      const domSel = window.getSelection();
      if (!domSel || domSel.rangeCount === 0 || !containerRef.current) return;
      const rect = domSel.getRangeAt(0).getBoundingClientRect();
      const parentRect = containerRef.current.getBoundingClientRect();
      const prefixContext = ed.state.doc
        .textBetween(Math.max(0, from - 40), from, " ")
        .trim();
      const suffixContext = ed.state.doc
        .textBetween(to, Math.min(ed.state.doc.content.size, to + 40), " ")
        .trim();
      setBubbleAnchor({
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
      });
    },
  });

  useEffect(() => {
    if (editor) {
      editor.setEditable(isEditable);
    }
  }, [editor, isEditable]);

  // Sync external updates (remote human/agent edits or switching artifacts)
  useEffect(() => {
    const isExternalChange =
      revision !== lastSyncedRevisionRef.current ||
      markdown !== lastEmittedRef.current;
    if (!isExternalChange) return;
    lastSyncedRevisionRef.current = revision;
    lastEmittedRef.current = markdown;
    setRawText(markdown);

    if (editor && editorView === "rich") {
      syncingExternalRef.current = true;
      const nextHtml = artifactMarkdownToHtml(markdown, resolveArtifactImageUrl);
      editor.commands.setContent(nextHtml, { emitUpdate: false });
      syncingExternalRef.current = false;
    }
  }, [editor, editorView, markdown, resolveArtifactImageUrl, revision]);

  const filteredSlashCommands = useMemo(() => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q)
    );
  }, [slashQuery]);

  const runSlashCommand = useCallback(
    (cmd: SlashCommandItem) => {
      if (!editor) return;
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
      setSlashOpen(false);
    },
    [editor, slashRange]
  );

  const handleEditorKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!slashOpen || filteredSlashCommands.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % filteredSlashCommands.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex(
          (i) =>
            (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = filteredSlashCommands[slashIndex];
        if (chosen) runSlashCommand(chosen);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setSlashOpen(false);
      }
    },
    [filteredSlashCommands, runSlashCommand, slashIndex, slashOpen]
  );

  // Review mode text selection -> floating "Add Comment" button
  const handleReviewMouseUp = useCallback(() => {
    if (mode !== "review" || !canComment || !reviewRef.current || !containerRef.current) {
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setBubbleAnchor(null);
      return;
    }
    const text = sel.toString().trim();
    if (!text) {
      setBubbleAnchor(null);
      return;
    }
    const range = sel.getRangeAt(0);
    if (!reviewRef.current.contains(range.commonAncestorContainer)) {
      setBubbleAnchor(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const parentRect = containerRef.current.getBoundingClientRect();
    setBubbleAnchor({
      top: Math.max(8, rect.top - parentRect.top - 40),
      left: Math.max(
        8,
        Math.min(
          parentRect.width - 170,
          rect.left - parentRect.left + rect.width / 2 - 75
        )
      ),
      selectedText: text,
    });
  }, [canComment, mode]);

  const reviewHtml = useMemo(() => {
    if (mode !== "review") return "";
    const baseHtml = artifactMarkdownToHtml(markdown, resolveArtifactImageUrl);
    return injectReviewHighlights(baseHtml, comments, activeCommentId);
  }, [activeCommentId, comments, markdown, mode, resolveArtifactImageUrl]);

  const handleToggleView = (next: "rich" | "raw") => {
    if (next === editorView) return;
    if (next === "rich" && editor) {
      syncingExternalRef.current = true;
      editor.commands.setContent(
        artifactMarkdownToHtml(rawText, resolveArtifactImageUrl),
        { emitUpdate: false }
      );
      syncingExternalRef.current = false;
    }
    setEditorView(next);
  };

  return (
    <div
      ref={containerRef}
      className={cn("orren-doc-editor", className)}
      onKeyDown={handleEditorKeyDown}
    >
      {mode === "edit" && canEdit && (
        <div className="orren-doc-toolbar">
          <div className="orren-doc-toolbar-group">
            {editorView === "rich" && editor && (
              <>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("heading", { level: 1 }) && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                  title="Heading 1"
                >
                  <Heading1 size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("heading", { level: 2 }) && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  title="Heading 2"
                >
                  <Heading2 size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("bold") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  title="Bold"
                >
                  <Bold size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("italic") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  title="Italic"
                >
                  <Italic size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("strike") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                  title="Strikethrough"
                >
                  <Strikethrough size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("code") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleCode().run()}
                  title="Inline code"
                >
                  <Code size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("bulletList") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                  title="Bullet list"
                >
                  <List size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("taskList") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleTaskList().run()}
                  title="Checklist"
                >
                  <CheckSquare size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("blockquote") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleBlockquote().run()}
                  title="Quote"
                >
                  <Quote size={14} />
                </button>
                <button
                  type="button"
                  className={cn(
                    "orren-doc-tb-btn",
                    editor.isActive("codeBlock") && "is-active"
                  )}
                  onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                  title="Code block"
                >
                  <Code2 size={14} />
                </button>
              </>
            )}
          </div>

          <div className="orren-doc-view-switch">
            <button
              type="button"
              className={cn("orren-doc-view-btn", editorView === "rich" && "is-active")}
              onClick={() => handleToggleView("rich")}
            >
              Rich
            </button>
            <button
              type="button"
              className={cn("orren-doc-view-btn", editorView === "raw" && "is-active")}
              onClick={() => handleToggleView("raw")}
            >
              Markdown
            </button>
          </div>
        </div>
      )}

      {/* Floating Selection Bubble (Edit formatting + Comment, or Review Comment) */}
      {bubbleAnchor && (
        <div
          className="orren-doc-bubble"
          style={{ top: bubbleAnchor.top, left: bubbleAnchor.left }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {mode === "edit" && canEdit && editorView === "rich" && editor && (
            <>
              <button
                type="button"
                className={cn("orren-doc-tb-btn", editor.isActive("bold") && "is-active")}
                onClick={() => editor.chain().focus().toggleBold().run()}
                title="Bold"
              >
                <Bold size={13} />
              </button>
              <button
                type="button"
                className={cn("orren-doc-tb-btn", editor.isActive("italic") && "is-active")}
                onClick={() => editor.chain().focus().toggleItalic().run()}
                title="Italic"
              >
                <Italic size={13} />
              </button>
              <button
                type="button"
                className={cn("orren-doc-tb-btn", editor.isActive("code") && "is-active")}
                onClick={() => editor.chain().focus().toggleCode().run()}
                title="Code"
              >
                <Code size={13} />
              </button>
              <button
                type="button"
                className={cn("orren-doc-tb-btn", editor.isActive("link") && "is-active")}
                onClick={() => {
                  const prev = editor.getAttributes("link").href as string | undefined;
                  const url = window.prompt("Link URL", prev || "https://");
                  if (url === null) return;
                  if (!url.trim()) {
                    editor.chain().focus().unsetLink().run();
                  } else {
                    editor.chain().focus().setLink({ href: url.trim() }).run();
                  }
                }}
                title="Link"
              >
                <Link2 size={13} />
              </button>
            </>
          )}
          {canComment && onRequestAddComment && (
            <button
              type="button"
              className="orren-doc-bubble-comment-btn"
              onClick={() => {
                onRequestAddComment({
                  quotedText: bubbleAnchor.selectedText,
                  prefixContext: bubbleAnchor.prefixContext,
                  suffixContext: bubbleAnchor.suffixContext,
                });
                setBubbleAnchor(null);
              }}
            >
              <MessageSquarePlus size={13} />
              <span>Comment</span>
            </button>
          )}
        </div>
      )}

      {/* Slash Command Menu */}
      {slashOpen && isEditable && editorView === "rich" && filteredSlashCommands.length > 0 && (
        <div className="orren-doc-slash-menu" role="listbox">
          {filteredSlashCommands.map((cmd, idx) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.id}
                type="button"
                role="option"
                aria-selected={idx === slashIndex}
                className={cn(
                  "orren-doc-slash-item",
                  idx === slashIndex && "is-active"
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  runSlashCommand(cmd);
                }}
              >
                <Icon size={15} />
                <div className="orren-doc-slash-copy">
                  <div className="orren-doc-slash-label">{cmd.label}</div>
                  <div className="orren-doc-slash-desc">{cmd.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Editor / Review Surface */}
      {mode === "review" ? (
        <div
          ref={reviewRef}
          className="orren-doc-review-surface orren-doc-prose"
          onMouseUp={handleReviewMouseUp}
          onClick={(e) => {
            const mark = (e.target as HTMLElement).closest("[data-orren-comment-id]");
            if (mark) {
              const cid = mark.getAttribute("data-orren-comment-id");
              if (cid) onSelectComment?.(cid);
            }
          }}
          dangerouslySetInnerHTML={{ __html: reviewHtml }}
        />
      ) : editorView === "raw" ? (
        <textarea
          className="orren-doc-raw-textarea"
          value={rawText}
          readOnly={!isEditable}
          spellCheck={false}
          onChange={(e) => {
            const next = e.target.value;
            setRawText(next);
            lastEmittedRef.current = next;
            onChange?.(next);
          }}
        />
      ) : (
        <EditorContent editor={editor} className="orren-doc-prose" />
      )}
    </div>
  );
}
