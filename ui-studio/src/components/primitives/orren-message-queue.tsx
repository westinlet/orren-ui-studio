"use client";

import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
  ListOrdered,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { resolveOrrenMidRunConfig, type OrrenQueuedMessage } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenMessageQueueProps {
  className?: string;
}

function formatPauseLabel(reason: string | null): string {
  switch (reason) {
    case "cancelled":
      return "Paused (stopped)";
    case "error":
      return "Paused (error)";
    case "edit":
      return "Paused (editing)";
    default:
      return "Paused";
  }
}

interface QueueItemRowProps {
  item: OrrenQueuedMessage;
  index: number;
  totalCount: number;
  isLocked: boolean;
  isRunning: boolean;
  queueBusy: boolean;
  canSendNowGlobal: boolean;
  isEditingThis: boolean;
  draggingId: string | null;
  dragOverId: string | null;
  onDragStartItem: (id: string) => void;
  onDragOverItem: (id: string) => void;
  onDragLeaveItem: (id: string) => void;
  onDropOnItem: (id: string) => void;
  onDragEndItem: () => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onSendNow: (id: string) => void;
  onEdit: (item: OrrenQueuedMessage) => void;
  onDelete: (id: string) => void;
}

function QueueItemRow({
  item,
  index,
  totalCount,
  isLocked,
  isRunning,
  queueBusy,
  canSendNowGlobal,
  isEditingThis,
  draggingId,
  dragOverId,
  onDragStartItem,
  onDragOverItem,
  onDragLeaveItem,
  onDropOnItem,
  onDragEndItem,
  onMove,
  onSendNow,
  onEdit,
  onDelete,
}: QueueItemRowProps) {
  const hasAttachments = item.attachments.length > 0;
  const sendNowBlockedByFiles = isRunning && hasAttachments;
  const sendNowTitle = sendNowBlockedByFiles
    ? "Messages with file attachments cannot be sent via steering"
    : isRunning
      ? "Send immediately via steering"
      : "Send this prompt immediately";

  return (
    <div
      role="listitem"
      draggable={!isLocked && totalCount > 1}
      onDragStart={(e) => {
        if (isLocked) return;
        onDragStartItem(item._id);
        try {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", item._id);
        } catch {
          // ignore
        }
      }}
      onDragOver={(e) => {
        if (!draggingId || draggingId === item._id) return;
        e.preventDefault();
        onDragOverItem(item._id);
      }}
      onDragLeave={() => onDragLeaveItem(item._id)}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnItem(item._id);
      }}
      onDragEnd={onDragEndItem}
      className={cn(
        "orren-queue-item",
        isEditingThis && "orren-queue-item-editing",
        draggingId === item._id && "orren-queue-item-dragging",
        dragOverId === item._id && "orren-queue-item-dragover"
      )}
    >
      {!isLocked && totalCount > 1 && (
        <span
          className="orren-queue-drag-handle"
          title="Drag to reorder"
          aria-hidden="true"
        >
          <GripVertical size={13} />
        </span>
      )}

      <span className="orren-queue-index">{index + 1}</span>

      <div className="orren-queue-item-body">
        <div className="orren-queue-item-text">
          {item.content || "(File attachments only)"}
        </div>
        {(hasAttachments || isEditingThis) && (
          <div className="orren-queue-item-meta">
            {isEditingThis && (
              <span className="orren-queue-editing-pill">Editing</span>
            )}
            {item.attachments.map((att) => (
              <span key={att.fileId} className="orren-queue-file-pill">
                <Paperclip size={10} />
                <span className="orren-truncate">{att.filename}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {!isLocked && (
        <div className="orren-queue-item-actions">
          {totalCount > 1 && (
            <>
              <button
                type="button"
                className="orren-queue-icon-btn"
                disabled={index === 0 || queueBusy}
                onClick={() => onMove(index, -1)}
                title="Move up"
                aria-label={`Move queued message ${index + 1} up`}
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button"
                className="orren-queue-icon-btn"
                disabled={index === totalCount - 1 || queueBusy}
                onClick={() => onMove(index, 1)}
                title="Move down"
                aria-label={`Move queued message ${index + 1} down`}
              >
                <ArrowDown size={12} />
              </button>
            </>
          )}

          {canSendNowGlobal && (
            <button
              type="button"
              className="orren-queue-icon-btn orren-queue-send-now-btn"
              disabled={queueBusy || sendNowBlockedByFiles}
              onClick={() => onSendNow(item._id)}
              title={sendNowTitle}
              aria-label={`${sendNowTitle} (${index + 1})`}
            >
              <Zap size={12} />
            </button>
          )}

          <button
            type="button"
            className={cn(
              "orren-queue-icon-btn",
              isEditingThis && "orren-queue-icon-btn-active"
            )}
            disabled={queueBusy}
            onClick={() => onEdit(item)}
            title="Edit queued message"
            aria-label={`Edit queued message ${index + 1}`}
          >
            <Pencil size={12} />
          </button>

          <button
            type="button"
            className="orren-queue-icon-btn orren-queue-delete-btn"
            disabled={queueBusy}
            onClick={() => onDelete(item._id)}
            title="Remove from queue"
            aria-label={`Remove queued message ${index + 1}`}
          >
            <X size={12} />
          </button>
        </div>
      )}
    </div>
  );
}

interface QueueHeaderProps {
  expanded: boolean;
  itemCount: number;
  paused: boolean;
  pauseReason: string | null;
  nextItem: OrrenQueuedMessage;
  isLocked: boolean;
  queueBusy: boolean;
  onToggleExpand: () => void;
  onTogglePause: () => void;
  onClear: () => void;
}

function QueueHeader({
  expanded,
  itemCount,
  paused,
  pauseReason,
  nextItem,
  isLocked,
  queueBusy,
  onToggleExpand,
  onTogglePause,
  onClear,
}: QueueHeaderProps) {
  return (
    <div className="orren-queue-header">
      <button
        type="button"
        className="orren-queue-toggle-btn"
        onClick={onToggleExpand}
        aria-expanded={expanded}
        aria-label={expanded ? "Collapse message queue" : "Expand message queue"}
      >
        <ListOrdered size={13} className="orren-queue-header-icon" />
        <span className="orren-queue-count">Queue ({itemCount})</span>
        {paused && (
          <span className="orren-queue-paused-badge">
            {formatPauseLabel(pauseReason)}
          </span>
        )}
        {!expanded && (
          <span className="orren-queue-preview">
            {nextItem.content || `${nextItem.attachments.length} attachment(s)`}
          </span>
        )}
        {expanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
      </button>

      <div className="orren-queue-header-actions">
        {!isLocked && (
          <button
            type="button"
            className={cn(
              "orren-queue-ctrl-btn",
              paused && "orren-queue-ctrl-btn-resume"
            )}
            disabled={queueBusy}
            onClick={onTogglePause}
            title={
              paused
                ? "Resume queue (sends next message when ready)"
                : "Pause queue auto-send"
            }
            aria-label={paused ? "Resume queue" : "Pause queue"}
          >
            {paused ? <Play size={11} /> : <Pause size={11} />}
            <span>{paused ? "Resume" : "Pause"}</span>
          </button>
        )}

        {!isLocked && (
          <button
            type="button"
            className="orren-queue-icon-btn orren-queue-delete-btn"
            disabled={queueBusy}
            onClick={onClear}
            title="Clear all queued messages"
            aria-label="Clear queue"
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

export function OrrenMessageQueue({ className }: OrrenMessageQueueProps) {
  const {
    mode,
    config,
    readOnly,
    activeSession,
    isRunning,
    pendingApprovals,
    pendingQuestions,
    messageQueue,
    queueBusy,
    editingQueuedMessage,
    startEditingQueuedMessage,
    deleteQueuedMessage,
    clearMessageQueue,
    reorderMessageQueue,
    pauseMessageQueue,
    resumeMessageQueue,
    sendQueuedMessageNow,
  } = useOrren();

  const [expanded, setExpanded] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const midRun = resolveOrrenMidRunConfig(config.behavior);
  const items = messageQueue.items;

  // Hide sample queue in Design Preview if queuing toggle is turned off
  if (items.length === 0) return null;
  if (mode === "preview" && !midRun.allowMessageQueue) return null;

  const isArchived = Boolean(activeSession?.archivedAt);
  const hasPendingApproval =
    pendingApprovals.length > 0 ||
    activeSession?.status === "waiting_for_approval";
  const hasPendingQuestion =
    pendingQuestions.length > 0 ||
    activeSession?.status === "waiting_for_input";
  const isLocked = readOnly || isArchived;

  const canSendNowGlobal =
    !isLocked &&
    !hasPendingApproval &&
    !hasPendingQuestion &&
    ((isRunning && midRun.allowSteer) || (!isRunning && messageQueue.paused));

  const nextItem = items[0]!;

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const ids = items.map((it) => it._id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(target, 0, moved);
    void reorderMessageQueue(ids);
  };

  const handleDropOn = (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const ids = items.map((it) => it._id);
    const fromIdx = ids.indexOf(draggingId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const [moved] = ids.splice(fromIdx, 1);
    if (moved) {
      ids.splice(toIdx, 0, moved);
      void reorderMessageQueue(ids);
    }
    setDraggingId(null);
    setDragOverId(null);
  };

  const handleTogglePause = () => {
    if (isLocked || queueBusy) return;
    if (messageQueue.paused) {
      void resumeMessageQueue();
    } else {
      void pauseMessageQueue("user");
    }
  };

  return (
    <div
      className={cn(
        "orren-queue-float",
        messageQueue.paused && "orren-queue-float-paused",
        className
      )}
      aria-label="Queued messages"
    >
      <QueueHeader
        expanded={expanded}
        itemCount={items.length}
        paused={messageQueue.paused}
        pauseReason={messageQueue.pauseReason}
        nextItem={nextItem}
        isLocked={isLocked}
        queueBusy={queueBusy}
        onToggleExpand={() => setExpanded((v) => !v)}
        onTogglePause={handleTogglePause}
        onClear={() => void clearMessageQueue()}
      />

      {expanded && (
        <div className="orren-queue-list" role="list">
          {items.map((item, idx) => (
            <QueueItemRow
              key={item._id}
              item={item}
              index={idx}
              totalCount={items.length}
              isLocked={isLocked}
              isRunning={isRunning}
              queueBusy={queueBusy}
              canSendNowGlobal={canSendNowGlobal}
              isEditingThis={editingQueuedMessage?._id === item._id}
              draggingId={draggingId}
              dragOverId={dragOverId}
              onDragStartItem={setDraggingId}
              onDragOverItem={setDragOverId}
              onDragLeaveItem={(id) => {
                if (dragOverId === id) setDragOverId(null);
              }}
              onDropOnItem={handleDropOn}
              onDragEndItem={() => {
                setDraggingId(null);
                setDragOverId(null);
              }}
              onMove={moveItem}
              onSendNow={(id) => void sendQueuedMessageNow(id)}
              onEdit={(it) => void startEditingQueuedMessage(it)}
              onDelete={(id) => void deleteQueuedMessage(id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
