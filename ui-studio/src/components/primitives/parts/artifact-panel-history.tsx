"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { diffLines } from "diff";
import { Clock, RotateCcw, X } from "lucide-react";
import { cn } from "../../../lib/utils";
import { useOptionalOrren } from "../../../context/orren-provider";
import type { OrrenRestClient } from "../../../client/orren-client";
import type {
  OrrenArtifactDetail,
  OrrenArtifactVersion,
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

export interface ArtifactPanelHistoryDrawerProps {
  artifact: OrrenArtifactDetail;
  client: OrrenRestClient;
  authIdentityKey?: string;
  canEdit: boolean;
  onRestored: () => Promise<void>;
  onClose: () => void;
}

export function ArtifactPanelHistoryDrawer({
  artifact,
  client,
  authIdentityKey: propAuthIdentityKey,
  canEdit,
  onRestored,
  onClose,
}: ArtifactPanelHistoryDrawerProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const clientRef = useRef(client);
  clientRef.current = client;
  const versionsReqSeqRef = useRef(0);
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);

  const [versions, setVersions] = useState<OrrenArtifactVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [selectedVersionRev, setSelectedVersionRev] = useState<number | null>(
    null
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    versionsReqSeqRef.current += 1;
    setVersions([]);
    setSelectedVersionRev(null);
    setLoadingVersions(false);
  }, [authIdentityKey]);

  useEffect(() => {
    const capturedClient = client;
    const expectedIdentity = authIdentityKeyRef.current;
    const reqSeq = ++versionsReqSeqRef.current;
    if (isClientInvalidated(capturedClient)) {
      setLoadingVersions(false);
      return;
    }
    const isStale = () =>
      !mountedRef.current ||
      versionsReqSeqRef.current !== reqSeq ||
      authIdentityKeyRef.current !== expectedIdentity ||
      clientRef.current !== capturedClient ||
      isClientInvalidated(capturedClient);

    setLoadingVersions(true);
    void capturedClient
      .listArtifactVersions(artifact._id)
      .then((res) => {
        if (isStale()) return;
        setVersions(res.versions);
        setSelectedVersionRev((prev) =>
          prev === null && res.versions.length > 0
            ? res.versions[0].revision
            : prev
        );
      })
      .catch((err) => {
        if (isStale() || isAbortError(err)) return;
        setVersions([]);
      })
      .finally(() => {
        if (!isStale()) {
          setLoadingVersions(false);
        }
      });
  }, [artifact._id, artifact.revision, authIdentityKey, client]);

  const selectedVersion = useMemo(
    () => versions.find((v) => v.revision === selectedVersionRev) ?? null,
    [selectedVersionRev, versions]
  );

  const versionDiff = useMemo(() => {
    if (!selectedVersion) return [];
    return diffLines(selectedVersion.markdown, artifact.markdown ?? "");
  }, [artifact.markdown, selectedVersion]);

  const handleRestoreVersion = async (rev: number) => {
    const capturedClient = client;
    const expectedIdentity = authIdentityKeyRef.current;
    if (isClientInvalidated(capturedClient)) return;
    const isStale = () =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      clientRef.current !== capturedClient ||
      isClientInvalidated(capturedClient);
    try {
      await capturedClient.restoreArtifactVersion(artifact._id, rev);
      if (isStale()) return;
      await onRestored();
      if (isStale()) return;
      onClose();
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
    }
  };

  return (
    <div className="orren-artifact-subpanel orren-artifact-history-panel">
      <div className="orren-artifact-subpanel-head">
        <span>
          <Clock size={13} /> Version History
        </span>
        <button type="button" className="orren-icon-btn" onClick={onClose}>
          <X size={13} />
        </button>
      </div>
      {loadingVersions ? (
        <div className="orren-artifact-empty">Loading history…</div>
      ) : (
        <div className="orren-history-split">
          <div className="orren-history-list">
            {versions.map((ver) => (
              <button
                key={ver._id}
                type="button"
                className={cn(
                  "orren-history-item",
                  selectedVersionRev === ver.revision && "is-active"
                )}
                onClick={() => setSelectedVersionRev(ver.revision)}
              >
                <div className="orren-history-item-top">
                  <strong>v{ver.revision}</strong>
                  <span>{ver.authorName}</span>
                </div>
                {ver.summary && (
                  <div className="orren-history-summary">{ver.summary}</div>
                )}
                <div className="orren-history-date">
                  {new Date(ver.createdAt).toLocaleString()}
                </div>
              </button>
            ))}
          </div>
          {selectedVersion && (
            <div className="orren-history-diff">
              <div className="orren-history-diff-head">
                <span>
                  Diff v{selectedVersion.revision} → current v{artifact.revision}
                </span>
                {canEdit && selectedVersion.revision !== artifact.revision && (
                  <button
                    type="button"
                    className="orren-subtle-btn"
                    onClick={() =>
                      void handleRestoreVersion(selectedVersion.revision)
                    }
                  >
                    <RotateCcw size={12} />
                    <span>Restore v{selectedVersion.revision}</span>
                  </button>
                )}
              </div>
              <pre className="orren-diff-pre">
                {versionDiff.map((part, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      part.added && "orren-diff-add",
                      part.removed && "orren-diff-del"
                    )}
                  >
                    {part.value}
                  </span>
                ))}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
