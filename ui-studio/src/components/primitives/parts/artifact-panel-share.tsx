"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy, Globe, Link2, Share2, Users, X } from "lucide-react";
import type { OrrenRestClient } from "../../../client/orren-client";
import type {
  OrrenArtifactDetail,
  OrrenArtifactOrgShareRole,
  OrrenArtifactPublicAccess,
  OrrenArtifactShareRole,
} from "../../../types";

export interface ArtifactPanelShareDrawerProps {
  artifact: OrrenArtifactDetail;
  client: OrrenRestClient;
  publicShareOrigin?: string;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}

function useArtifactShareState(
  artifact: OrrenArtifactDetail,
  client: OrrenRestClient,
  publicShareOrigin: string | undefined,
  onRefresh: () => Promise<void>
) {
  const [shareEmail, setShareEmail] = useState("");
  const [shareRole, setShareRole] = useState<OrrenArtifactShareRole>("editor");
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleAddShare = async () => {
    if (!shareEmail.trim()) return;
    setShareBusy(true);
    setShareError(null);
    try {
      await client.upsertArtifactShare(artifact._id, {
        granteeEmail: shareEmail.trim(),
        role: shareRole,
      });
      setShareEmail("");
      await onRefresh();
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Failed to share.");
    } finally {
      setShareBusy(false);
    }
  };

  const handleRemoveShare = async (granteeUserId: string) => {
    setShareBusy(true);
    try {
      await client.removeArtifactShare(artifact._id, granteeUserId);
      await onRefresh();
    } finally {
      setShareBusy(false);
    }
  };

  const handleOrgShareChange = async (role: OrrenArtifactOrgShareRole) => {
    setShareBusy(true);
    try {
      await client.setArtifactOrgShareRole(artifact._id, role);
      await onRefresh();
    } finally {
      setShareBusy(false);
    }
  };

  const handlePublicAccessChange = async (
    access: OrrenArtifactPublicAccess,
    rotateToken = false
  ) => {
    setShareBusy(true);
    setShareError(null);
    try {
      await client.setArtifactPublicLink(artifact._id, {
        publicAccess: access,
        rotateToken,
      });
      await onRefresh();
    } catch (err) {
      setShareError(
        err instanceof Error ? err.message : "Failed to update public link."
      );
    } finally {
      setShareBusy(false);
    }
  };

  const publicLinkUrl = useMemo(() => {
    if (!artifact.publicShareToken) return "";
    const origin =
      publicShareOrigin ||
      (typeof window !== "undefined" ? window.location.origin : "");
    return `${origin}/s/${artifact.publicShareToken}`;
  }, [artifact.publicShareToken, publicShareOrigin]);

  const handleCopyLink = () => {
    void navigator.clipboard?.writeText(publicLinkUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  return {
    shareEmail,
    setShareEmail,
    shareRole,
    setShareRole,
    shareBusy,
    shareError,
    copiedLink,
    publicLinkUrl,
    handleAddShare,
    handleRemoveShare,
    handleOrgShareChange,
    handlePublicAccessChange,
    handleCopyLink,
  };
}

export function ArtifactPanelShareDrawer({
  artifact,
  client,
  publicShareOrigin,
  onRefresh,
  onClose,
}: ArtifactPanelShareDrawerProps) {
  const s = useArtifactShareState(artifact, client, publicShareOrigin, onRefresh);

  return (
    <div className="orren-artifact-subpanel">
      <div className="orren-artifact-subpanel-head">
        <span>
          <Share2 size={13} /> Share “{artifact.title}”
        </span>
        <button type="button" className="orren-icon-btn" onClick={onClose}>
          <X size={13} />
        </button>
      </div>

      {s.shareError && (
        <div className="orren-artifact-inline-err">{s.shareError}</div>
      )}

      <div className="orren-share-section">
        <label className="orren-share-label">
          <Users size={12} /> Organization access
        </label>
        <select
          className="orren-artifact-select"
          value={artifact.orgShareRole}
          disabled={s.shareBusy}
          onChange={(e) =>
            void s.handleOrgShareChange(
              e.target.value as OrrenArtifactOrgShareRole
            )
          }
        >
          <option value="none">Private (Only invited people)</option>
          <option value="viewer">Anyone in org can view</option>
          <option value="commenter">Anyone in org can comment</option>
          <option value="editor">Anyone in org can edit (with agents)</option>
        </select>
      </div>

      <div className="orren-share-section">
        <label className="orren-share-label">Invite org member</label>
        <div className="orren-share-invite-row">
          <input
            type="email"
            placeholder="colleague@company.com"
            value={s.shareEmail}
            onChange={(e) => s.setShareEmail(e.target.value)}
          />
          <select
            className="orren-artifact-select"
            value={s.shareRole}
            onChange={(e) =>
              s.setShareRole(e.target.value as OrrenArtifactShareRole)
            }
          >
            <option value="viewer">Viewer</option>
            <option value="commenter">Commenter</option>
            <option value="editor">Editor</option>
          </select>
          <button
            type="button"
            className="orren-primary-btn"
            disabled={s.shareBusy || !s.shareEmail.trim()}
            onClick={() => void s.handleAddShare()}
          >
            Invite
          </button>
        </div>

        {artifact.shares.length > 0 && (
          <div className="orren-share-list">
            {artifact.shares.map((share) => (
              <div key={share._id} className="orren-share-item">
                <div>
                  <div className="orren-share-name">
                    {share.granteeName ||
                      share.granteeEmail ||
                      share.granteeUserId}
                  </div>
                  {share.granteeEmail && (
                    <div className="orren-share-email">{share.granteeEmail}</div>
                  )}
                </div>
                <div className="orren-share-item-right">
                  <span className="orren-share-role-pill">{share.role}</span>
                  <button
                    type="button"
                    className="orren-icon-btn"
                    onClick={() => void s.handleRemoveShare(share.granteeUserId)}
                    title="Revoke access"
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="orren-share-section">
        <label className="orren-share-label">
          <Globe size={12} /> Public link (no login required)
        </label>
        <select
          className="orren-artifact-select"
          value={artifact.publicAccess}
          disabled={s.shareBusy}
          onChange={(e) =>
            void s.handlePublicAccessChange(
              e.target.value as OrrenArtifactPublicAccess
            )
          }
        >
          <option value="off">Off (Private)</option>
          <option value="view">Anyone with link can view</option>
          <option value="comment">Anyone with link can comment</option>
          <option value="edit">Anyone with link can edit</option>
        </select>

        {artifact.publicAccess !== "off" && s.publicLinkUrl && (
          <div className="orren-public-link-row">
            <input type="text" readOnly value={s.publicLinkUrl} />
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={s.handleCopyLink}
            >
              {s.copiedLink ? <Check size={12} /> : <Copy size={12} />}
              <span>{s.copiedLink ? "Copied" : "Copy"}</span>
            </button>
            <button
              type="button"
              className="orren-icon-btn"
              title="Rotate link token (invalidates old link)"
              onClick={() =>
                void s.handlePublicAccessChange(artifact.publicAccess, true)
              }
            >
              <Link2 size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
