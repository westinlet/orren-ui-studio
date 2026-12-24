"use client";

import React from "react";
import {
  Archive,
  ArchiveRestore,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Pencil,
  ShieldAlert,
  X,
} from "lucide-react";
import type {
  OrrenQueuedMessage,
  OrrenQueuedMessageAttachment,
  OrrenSession,
  OrrenUploadedFile,
} from "../../../types";
import { OrrenMessageQueue } from "../orren-message-queue";
import { OrrenTaskPlanTray } from "../orren-task-plan-tray";
import {
  isImageAttachment,
  OrrenImageAttachmentThumb,
  type OrrenGalleryImage,
} from "../orren-image-gallery";

export interface ChatInputBannersProps {
  hasPendingApproval: boolean;
  isArchived: boolean;
  activeSession: OrrenSession | null;
  readOnly: boolean;
  archiveEnabled: boolean;
  isUnarchiving: boolean;
  onUnarchive: (sessionId: string) => void;
  hideTaskPlan: boolean;
  hideMessageQueue: boolean;
  isEditingQueued: boolean;
  editingQueuedMessage: OrrenQueuedMessage | null;
  editingIndex: number;
  queuePauseReason?: string | null;
  primarySubmitDisabled: boolean;
  onCancelQueuedEdit: () => void;
  onSaveQueuedEdit: () => void;
  composerNotice: string | null;
  onDismissNotice: () => void;
}

export function ChatInputBanners({
  hasPendingApproval,
  isArchived,
  activeSession,
  readOnly,
  archiveEnabled,
  isUnarchiving,
  onUnarchive,
  hideTaskPlan,
  hideMessageQueue,
  isEditingQueued,
  editingQueuedMessage,
  editingIndex,
  queuePauseReason,
  primarySubmitDisabled,
  onCancelQueuedEdit,
  onSaveQueuedEdit,
  composerNotice,
  onDismissNotice,
}: ChatInputBannersProps) {
  return (
    <>
      {hasPendingApproval && !isArchived && (
        <div className="orren-approval-lock-banner" role="status">
          <div className="orren-archived-banner-text">
            <ShieldAlert size={13} />
            <span>
              Tool approval required — approve or deny the request above to
              continue, or click Stop to cancel.
            </span>
          </div>
        </div>
      )}

      {isArchived && activeSession && (
        <div className="orren-archived-banner" role="status">
          <div className="orren-archived-banner-text">
            <Archive size={13} />
            <span>
              This session is archived and read-only. Unarchive it to send new
              messages.
            </span>
          </div>
          {!readOnly && archiveEnabled && (
            <button
              type="button"
              className="orren-archived-banner-btn"
              disabled={isUnarchiving}
              onClick={() => onUnarchive(activeSession._id)}
            >
              {isUnarchiving ? (
                <Loader2 size={12} className="orren-spin" />
              ) : (
                <ArchiveRestore size={12} />
              )}
              <span>Unarchive</span>
            </button>
          )}
        </div>
      )}

      {!hideTaskPlan && <OrrenTaskPlanTray />}
      {!hideMessageQueue && <OrrenMessageQueue />}

      {isEditingQueued && editingQueuedMessage && (
        <div className="orren-queue-edit-banner" role="status">
          <div className="orren-queue-edit-banner-left">
            <Pencil size={12} />
            <span>
              Editing queued message
              {editingIndex >= 0 ? ` #${editingIndex + 1}` : ""}
            </span>
            {queuePauseReason === "edit" && (
              <span className="orren-queue-edit-sub">
                · Queue paused while editing
              </span>
            )}
          </div>
          <div className="orren-queue-edit-banner-actions">
            <button
              type="button"
              className="orren-queue-edit-cancel-btn"
              onClick={onCancelQueuedEdit}
            >
              Cancel
            </button>
            <button
              type="button"
              className="orren-queue-edit-save-btn"
              disabled={primarySubmitDisabled}
              onClick={onSaveQueuedEdit}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {composerNotice && (
        <div className="orren-composer-notice" role="status">
          <span>{composerNotice}</span>
          <button
            type="button"
            className="orren-composer-notice-close"
            onClick={onDismissNotice}
            aria-label="Dismiss notice"
          >
            <X size={12} />
          </button>
        </div>
      )}
    </>
  );
}

export interface ChatInputAttachmentsProps {
  isEditingQueued: boolean;
  effectiveAttachmentsForEdit: OrrenQueuedMessageAttachment[];
  pendingAttachments: OrrenUploadedFile[];
  imageAttachmentDisplay?: "inline" | "thumbnails";
  onRemoveEditingAttachment: (fileId: string) => void;
  onRemovePendingAttachment: (fileId: string) => void;
  onOpenGallery: (images: OrrenGalleryImage[], index: number) => void;
}

export function ChatInputAttachments({
  isEditingQueued,
  effectiveAttachmentsForEdit,
  pendingAttachments,
  imageAttachmentDisplay,
  onRemoveEditingAttachment,
  onRemovePendingAttachment,
  onOpenGallery,
}: ChatInputAttachmentsProps) {
  const activeList = isEditingQueued
    ? effectiveAttachmentsForEdit.map((file) => ({
        fileId: file.fileId,
        filename: file.filename,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        onRemove: () => onRemoveEditingAttachment(file.fileId),
      }))
    : pendingAttachments.map((file) => ({
        fileId: file._id,
        filename: file.filename,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        onRemove: () => onRemovePendingAttachment(file._id),
      }));

  if (activeList.length === 0) return null;

  const showThumbs = (imageAttachmentDisplay ?? "inline") === "thumbnails";
  const imageList: OrrenGalleryImage[] = activeList
    .filter((f) => isImageAttachment(f))
    .map((f) => ({
      fileId: f.fileId,
      filename: f.filename,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
    }));
  const chipList = showThumbs
    ? activeList.filter((f) => !isImageAttachment(f))
    : activeList;

  return (
    <div className="orren-composer-attachments">
      {showThumbs &&
        imageList.map((img, idx) => {
          const entry = activeList.find((f) => f.fileId === img.fileId)!;
          return (
            <OrrenImageAttachmentThumb
              key={img.fileId}
              image={img}
              size="sm"
              onOpen={() => onOpenGallery(imageList, idx)}
              onRemove={entry.onRemove}
            />
          );
        })}
      {chipList.map((file) => {
        const imgIdx = imageList.findIndex((img) => img.fileId === file.fileId);
        return (
          <span key={file.fileId} className="orren-attachment-chip">
            {imgIdx >= 0 ? (
              <button
                type="button"
                className="orren-attachment-chip-trigger"
                onClick={() => onOpenGallery(imageList, imgIdx)}
                title={`View ${file.filename}`}
              >
                <ImageIcon size={11} />
                <span className="orren-truncate">{file.filename}</span>
              </button>
            ) : (
              <>
                <Paperclip size={11} />
                <span className="orren-truncate">{file.filename}</span>
              </>
            )}
            <button
              type="button"
              className="orren-attachment-remove"
              onClick={file.onRemove}
              aria-label={`Remove ${file.filename}`}
            >
              <X size={11} />
            </button>
          </span>
        );
      })}
    </div>
  );
}
