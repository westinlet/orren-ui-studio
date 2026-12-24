"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { cn } from "../../lib/utils";
import {
  artifactHtmlToMarkdown,
  artifactMarkdownToHtml,
} from "../../lib/artifact-markdown";
import type {
  OrrenArtifactComment,
  OrrenArtifactCommentAnchor,
} from "../../types";
import {
  computeEditorBubbleAnchor,
  computeReviewBubbleAnchor,
  createDocumentEditorExtensions,
  detectSlashTrigger,
  executeSlashCommand,
  injectReviewHighlights,
  SLASH_COMMANDS,
  type DocumentBubbleAnchor,
  type SlashCommandItem,
} from "./parts/document-editor-helpers";
import {
  DocumentEditorBubble,
  DocumentEditorSlashMenu,
  DocumentEditorSurface,
  DocumentEditorToolbar,
} from "./parts/document-editor-overlays";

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
  const [bubbleAnchor, setBubbleAnchor] = useState<DocumentBubbleAnchor | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(markdown);
  const lastSyncedRevisionRef = useRef<number>(revision);
  const syncingExternalRef = useRef(false);
  const isEditable = mode === "edit" && canEdit;

  const editor = useEditor({
    immediatelyRender: false,
    editable: isEditable,
    extensions: createDocumentEditorExtensions(),
    content: artifactMarkdownToHtml(markdown, resolveArtifactImageUrl),
    onUpdate: ({ editor: ed }) => {
      if (syncingExternalRef.current) return;
      const md = artifactHtmlToMarkdown(ed.getHTML());
      lastEmittedRef.current = md;
      setRawText(md);
      onChange?.(md);
      const trigger = detectSlashTrigger(ed);
      if (trigger) {
        setSlashQuery(trigger.query);
        setSlashIndex(0);
        setSlashRange(trigger.range);
        setSlashOpen(true);
      } else {
        setSlashOpen(false);
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      setBubbleAnchor(computeEditorBubbleAnchor(ed, containerRef.current));
    },
  });

  useEffect(() => {
    if (editor) editor.setEditable(isEditable);
  }, [editor, isEditable]);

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
      editor.commands.setContent(
        artifactMarkdownToHtml(markdown, resolveArtifactImageUrl),
        { emitUpdate: false }
      );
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
      executeSlashCommand(editor, cmd, slashRange);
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
          (i) => (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length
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

  const handleReviewMouseUp = useCallback(() => {
    if (mode !== "review" || !canComment) return;
    setBubbleAnchor(computeReviewBubbleAnchor(reviewRef.current, containerRef.current));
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
        <DocumentEditorToolbar editor={editor} editorView={editorView} onToggleView={handleToggleView} />
      )}
      {bubbleAnchor && (
        <DocumentEditorBubble
          bubbleAnchor={bubbleAnchor}
          mode={mode}
          canEdit={canEdit}
          canComment={canComment}
          editorView={editorView}
          editor={editor}
          onRequestAddComment={onRequestAddComment}
          onClearBubble={() => setBubbleAnchor(null)}
        />
      )}
      {slashOpen && isEditable && editorView === "rich" && filteredSlashCommands.length > 0 && (
        <DocumentEditorSlashMenu commands={filteredSlashCommands} activeIndex={slashIndex} onSelect={runSlashCommand} />
      )}
      <DocumentEditorSurface
        mode={mode}
        editorView={editorView}
        isEditable={isEditable}
        rawText={rawText}
        reviewHtml={reviewHtml}
        reviewRef={reviewRef}
        editor={editor}
        onReviewMouseUp={handleReviewMouseUp}
        onSelectComment={onSelectComment}
        onRawTextChange={(next) => {
          setRawText(next);
          lastEmittedRef.current = next;
          onChange?.(next);
        }}
        EditorContentComponent={EditorContent}
      />
    </div>
  );
}
