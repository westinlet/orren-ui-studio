"use client";

import React from "react";
import { Download, FileText, Trash2, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface OrrenSessionFilesProps {
  className?: string;
  onClose?: () => void;
}

export function OrrenSessionFiles({
  className,
  onClose,
}: OrrenSessionFilesProps) {
  const {
    sessionFiles,
    activeSession,
    readOnly,
    deleteSessionFile,
    downloadSessionFile,
  } = useOrren();
  const isArchived = Boolean(activeSession?.archivedAt);

  return (
    <div className={cn("orren-files-panel", className)}>
      <div className="orren-files-header">
        <span className="orren-files-title">
          Session Files ({sessionFiles.length})
        </span>
        {onClose && (
          <button
            type="button"
            className="orren-icon-btn"
            onClick={onClose}
            aria-label="Close session files"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {sessionFiles.length === 0 ? (
        <div className="orren-files-empty">
          No files uploaded to this session yet.
        </div>
      ) : (
        <div className="orren-files-list">
          {sessionFiles.map((file) => (
            <div key={file._id} className="orren-file-row">
              <FileText size={14} className="orren-muted-icon" />
              <div className="orren-file-meta">
                <div className="orren-file-name">{file.filename}</div>
                <div className="orren-file-size">
                  {formatBytes(file.sizeBytes)}
                </div>
              </div>
              <div className="orren-file-actions">
                <button
                  type="button"
                  className="orren-icon-btn"
                  title="Download file"
                  aria-label={`Download ${file.filename}`}
                  onClick={() =>
                    void downloadSessionFile(file._id, file.filename)
                  }
                >
                  <Download size={13} />
                </button>
                {!readOnly && !isArchived && (
                  <button
                    type="button"
                    className="orren-icon-btn"
                    title="Delete file"
                    aria-label={`Delete ${file.filename}`}
                    onClick={() => void deleteSessionFile(file._id)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
