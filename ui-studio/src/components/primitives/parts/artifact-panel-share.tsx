"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Globe, Link2, Share2, Users, X } from "lucide-react";
import { copyTextToClipboard } from "../../../lib/utils";
import { useOptionalOrren } from "../../../context/orren-provider";
import type { OrrenRestClient } from "../../../client/orren-client";
import type {
  OrrenArtifactDetail,
  OrrenArtifactOrgShareRole,
  OrrenArtifactPublicAccess,
  OrrenArtifactShareRole,
} from "../../../types";

function isClientInvalidated(client: OrrenRestClient | null | undefined): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export interface ArtifactPanelShareDrawerProps {
  artifact: OrrenArtifactDetail;
  client: OrrenRestClient;
  authIdentityKey?: string;
  publicShareOrigin?: string;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}

function useArtifactShareState(
  artifact: OrrenArtifactDetail,
  client: OrrenRestClient,
  authIdentityKey: string,
  publicShareOrigin: string | undefined,
  onRefresh: () => Promise<void>
) {
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const clientRef = useRef(client);
  clientRef.current = client;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [shareEmail, setShareEmail] = useState("");
  const [shareRole, setShareRole] = useState<OrrenArtifactShareRole>("editor");
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setShareEmail("");
    setShareRole("editor");
    setShareBusy(false);
    setShareError(null);
    setCopiedLink(false);
  }, [authIdentityKey]);

  const runShareAction = async (
    action: (capturedClient: OrrenRestClient) => Promise<void>,
    fallbackError: string,
    afterSuccess?: () => void
  ) => {
    const capturedClient = client;
    if (isClientInvalidated(capturedClient)) return;
    const expectedIdentity = authIdentityKeyRef.current;
    const isStale = () =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      clientRef.current !== capturedClient ||
      isClientInvalidated(capturedClient);
    setShareBusy(true);
    setShareError(null);
    try {
      await action(capturedClient);
      if (isStale()) return;
      afterSuccess?.();
      await onRefresh();
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
      setShareError(err instanceof Error ? err.message : fallbackError);
    } finally {
      if (!isStale()) setShareBusy(false);
    }
  };

  const handleAddShare = async () => {
    const email = shareEmail.trim();
    if (!email) return;
    await runShareAction(
      async (capturedClient) => {
        await capturedClient.upsertArtifactShare(artifact._id, {
          granteeEmail: email,
          role: shareRole,
        });
      },
      "Failed to share.",
      () => setShareEmail("")
    );
  };

  const handleRemoveShare = async (granteeUserId: string) => {
    await runShareAction(
      async (capturedClient) => {
        await capturedClient.removeArtifactShare(artifact._id, granteeUserId);
      },
      "Failed to remove share."
    );
  };

  const handleOrgShareChange = async (role: OrrenArtifactOrgShareRole) => {
    await runShareAction(
      async (capturedClient) => {
        await capturedClient.setArtifactOrgShareRole(artifact._id, role);
      },
      "Failed to update organization access."
    );
  };

  const handlePublicAccessChange = async (
    access: OrrenArtifactPublicAccess,
    rotateToken = false
  ) => {
    await runShareAction(
      async (capturedClient) => {
        await capturedClient.setArtifactPublicLink(artifact._id, {
          publicAccess: access,
          rotateToken,
        });
      },
      "Failed to update public link."
    );
  };

  const publicLinkUrl = useMemo(() => {
    if (!artifact.publicShareToken) return "";
    const origin =
      publicShareOrigin ||
      (typeof window !== "undefined" ? window.location.origin : "");
    return `${origin}/s/${artifact.publicShareToken}`;
  }, [artifact.publicShareToken, publicShareOrigin]);

  const handleCopyLink = async () => {
    if (!publicLinkUrl) return;
    const expectedIdentity = authIdentityKeyRef.current;
    const copied = await copyTextToClipboard(publicLinkUrl);
    if (
      !copied ||
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity
    ) {
      return;
    }
    setCopiedLink(true);
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      copyTimerRef.current = null;
      if (mountedRef.current && authIdentityKeyRef.current === expectedIdentity) {
        setCopiedLink(false);
      }
    }, 1800);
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
  authIdentityKey: propAuthIdentityKey,
  publicShareOrigin,
  onRefresh,
  onClose,
}: ArtifactPanelShareDrawerProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const s = useArtifactShareState(
    artifact,
    client,
    authIdentityKey,
    publicShareOrigin,
    onRefresh
  );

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
              onClick={() => void s.handleCopyLink()}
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
