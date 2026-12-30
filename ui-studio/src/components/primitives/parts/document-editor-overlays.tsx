"use client";

import React from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  MessageSquarePlus,
  Quote,
  Strikethrough,
} from "lucide-react";
import { isSafeExternalUrl } from "@westinlet/orren-core";
import { sanitizeMarkdownHtml } from "../../../lib/artifact-markdown";
import { handleMarkdownTextareaTabKeyDown } from "../../../lib/markdown-textarea-indent";
import { cn } from "../../../lib/utils";
import type { OrrenArtifactCommentAnchor } from "../../../types";
import type {
  DocumentBubbleAnchor,
  SlashCommandItem,
} from "./document-editor-helpers";

interface DocumentEditorToolbarProps {
  editor: Editor | null;
  editorView: "rich" | "raw";
  onToggleView: (next: "rich" | "raw") => void;
}

export function DocumentEditorToolbar({
  editor,
  editorView,
  onToggleView,
}: DocumentEditorToolbarProps) {
  return (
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
          onClick={() => onToggleView("rich")}
        >
          Rich
        </button>
        <button
          type="button"
          className={cn("orren-doc-view-btn", editorView === "raw" && "is-active")}
          onClick={() => onToggleView("raw")}
        >
          Markdown
        </button>
      </div>
    </div>
  );
}

interface DocumentEditorBubbleProps {
  bubbleAnchor: DocumentBubbleAnchor;
  mode: "edit" | "review";
  canEdit: boolean;
  canComment: boolean;
  editorView: "rich" | "raw";
  editor: Editor | null;
  onRequestAddComment?: (anchor: OrrenArtifactCommentAnchor) => void;
  onClearBubble: () => void;
}

export function DocumentEditorBubble({
  bubbleAnchor,
  mode,
  canEdit,
  canComment,
  editorView,
  editor,
  onRequestAddComment,
  onClearBubble,
}: DocumentEditorBubbleProps) {
  return (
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
              const trimmed = url.trim();
              if (!trimmed) {
                editor.chain().focus().unsetLink().run();
              } else if (isSafeExternalUrl(trimmed)) {
                editor.chain().focus().setLink({ href: trimmed }).run();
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
            onClearBubble();
          }}
        >
          <MessageSquarePlus size={13} />
          <span>Comment</span>
        </button>
      )}
    </div>
  );
}

interface DocumentEditorSlashMenuProps {
  commands: SlashCommandItem[];
  activeIndex: number;
  onSelect: (cmd: SlashCommandItem) => void;
}

export function DocumentEditorSlashMenu({
  commands,
  activeIndex,
  onSelect,
}: DocumentEditorSlashMenuProps) {
  return (
    <div className="orren-doc-slash-menu" role="listbox">
      {commands.map((cmd, idx) => {
        const Icon = cmd.icon;
        return (
          <button
            key={cmd.id}
            type="button"
            role="option"
            aria-selected={idx === activeIndex}
            className={cn(
              "orren-doc-slash-item",
              idx === activeIndex && "is-active"
            )}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(cmd);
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
  );
}

export interface DocumentEditorSurfaceProps {
  mode: "edit" | "review";
  editorView: "rich" | "raw";
  isEditable: boolean;
  rawText: string;
  reviewHtml: string;
  reviewRef: React.RefObject<HTMLDivElement | null>;
  editor: Editor | null;
  onReviewMouseUp: () => void;
  onSelectComment?: (commentId: string) => void;
  onRawTextChange: (next: string) => void;
}

export function DocumentEditorSurface({
  mode,
  editorView,
  isEditable,
  rawText,
  reviewHtml,
  reviewRef,
  editor,
  onReviewMouseUp,
  onSelectComment,
  onRawTextChange,
  EditorContentComponent,
}: DocumentEditorSurfaceProps & {
  EditorContentComponent: React.ComponentType<{
    editor: Editor | null;
    className?: string;
  }>;
}) {
  if (mode === "review") {
    return (
      <div
        ref={reviewRef}
        className="orren-doc-review-surface orren-doc-prose"
        onMouseUp={onReviewMouseUp}
        onClick={(e) => {
          const mark = (e.target as HTMLElement).closest("[data-orren-comment-id]");
          const cid = mark?.getAttribute("data-orren-comment-id");
          if (cid) onSelectComment?.(cid);
        }}
        dangerouslySetInnerHTML={{ __html: sanitizeMarkdownHtml(reviewHtml) }}
      />
    );
  }
  if (editorView === "raw") {
    return (
      <textarea
        className="orren-doc-raw-textarea"
        value={rawText}
        readOnly={!isEditable}
        spellCheck={false}
        onKeyDown={(e) => {
          handleMarkdownTextareaTabKeyDown(e, onRawTextChange);
        }}
        onChange={(e) => onRawTextChange(e.target.value)}
      />
    );
  }
  return <EditorContentComponent editor={editor} className="orren-doc-prose" />;
}
