"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, ShieldCheck, Trash2, X } from "lucide-react";
import { useOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";

export interface OrrenToolPermissionsPopoverProps {
  className?: string;
  showLabel?: boolean;
}

export function OrrenToolPermissionsPopover({
  className,
  showLabel = false,
}: OrrenToolPermissionsPopoverProps) {
  const {
    authIdentityKey,
    readOnly,
    isAnonymousUser,
    toolApprovalPreferences,
    toolApprovalPreferencesLoading,
    revokingPreferenceId,
    refreshToolApprovalPreferences,
    revokeToolApprovalPreference,
  } = useOrren();

  const [openState, setOpenState] = useState<{
    authIdentityKey: string;
    open: boolean;
  }>(() => ({ authIdentityKey, open: false }));
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const anchorRef = useRef<HTMLDivElement | null>(null);

  const open =
    openState.authIdentityKey === authIdentityKey && openState.open;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setOpenState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentVal = prev.authIdentityKey === currentIdentity && prev.open;
      const resolved = typeof next === "function" ? next(currentVal) : next;
      return { authIdentityKey: currentIdentity, open: resolved };
    });
  };

  useEffect(() => {
    if (!open) return;
    void refreshToolApprovalPreferences();
    const onPointerDown = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [open, refreshToolApprovalPreferences]);

  if (readOnly || isAnonymousUser || toolApprovalPreferences.length === 0) {
    return null;
  }

  return (
    <div className={cn("orren-files-anchor", className)} ref={anchorRef}>
      <button
        type="button"
        className="orren-subtle-btn"
        onClick={() => setOpen((v) => !v)}
        title="Manage saved tool approval preferences"
        aria-expanded={open}
      >
        <ShieldCheck size={13} />
        {showLabel && <span>Tool permissions</span>}
        {toolApprovalPreferences.length > 0 && (
          <span>{toolApprovalPreferences.length}</span>
        )}
      </button>

      {open && (
        <div className="orren-files-popover orren-perms-popover">
          <div className="orren-perms-header">
            <div className="orren-perms-title">
              <ShieldCheck size={13} />
              <span>Always-Allowed Tools</span>
            </div>
            <button
              type="button"
              className="orren-icon-btn"
              onClick={() => setOpen(false)}
              aria-label="Close tool permissions"
            >
              <X size={13} />
            </button>
          </div>

          <div className="orren-perms-body">
            {toolApprovalPreferencesLoading ? (
              <div className="orren-perms-empty">
                <Loader2 size={13} className="orren-spin" />
                <span>Loading saved permissions…</span>
              </div>
            ) : toolApprovalPreferences.length === 0 ? (
              <div className="orren-perms-empty">
                No &ldquo;Always Allow&rdquo; tool permissions saved for this
                agent yet.
              </div>
            ) : (
              <div className="orren-perms-list">
                {toolApprovalPreferences.map((pref) => {
                  const revoking = revokingPreferenceId === pref.preferenceId;
                  return (
                    <div key={pref.preferenceId} className="orren-perms-item">
                      <div className="orren-perms-item-info">
                        <div className="orren-perms-item-tool">
                          <span className="orren-approval-server">
                            {pref.serverName}
                          </span>
                          <span>{pref.toolName}</span>
                          {pref.mcpAccountLabel && (
                            <span className="orren-approval-server">
                              {pref.mcpAccountLabel}
                            </span>
                          )}
                        </div>
                        {pref.agentName && (
                          <div className="orren-perms-item-sub">
                            Agent: {pref.agentName}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="orren-icon-btn"
                        disabled={revoking}
                        onClick={() =>
                          void revokeToolApprovalPreference(pref.preferenceId)
                        }
                        title="Revoke Always Allow preference"
                        aria-label={`Revoke ${pref.serverName}/${pref.toolName}`}
                      >
                        {revoking ? (
                          <Loader2 size={12} className="orren-spin" />
                        ) : (
                          <Trash2 size={12} />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
