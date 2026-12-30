export type OrrenCoreToolApprovalStatus =
  | "pending"
  | "approved"
  | "denied"
  | "cancelled"
  | "expired";

export type OrrenCoreToolApprovalScope = "once" | "session" | "always";

export type OrrenCoreToolApprovalResolution =
  | "approved_once"
  | "approved_session"
  | "approved_always"
  | "auto_approved_session"
  | "auto_approved_always"
  | "denied_once"
  | "denied_session"
  | "auto_denied_session"
  | "cancelled";

export type OrrenToolApprovalBadgeTone = "approved" | "denied" | "cancelled";

export interface OrrenToolApprovalBadge {
  label: string;
  tone: OrrenToolApprovalBadgeTone;
  isApproved: boolean;
  isDenied: boolean;
  isCancelled: boolean;
  isAuto: boolean;
}

export interface OrrenToolApprovalStateLike {
  approvalId?: string | null;
  approvalStatus?: OrrenCoreToolApprovalStatus | string | null;
  approvalScope?: OrrenCoreToolApprovalScope | string | null;
  approvalResolution?: OrrenCoreToolApprovalResolution | string | null;
}

/**
 * Returns true only while a human approval prompt is still awaiting a decision.
 * Once approved, denied, cancelled, or expired, the call behaves like a standard tool call.
 */
export function isPendingToolApproval(
  state?: OrrenToolApprovalStateLike | null
): boolean {
  if (!state?.approvalId) return false;
  return !state.approvalStatus || state.approvalStatus === "pending";
}

/**
 * Returns true when a tool call was denied (either interactively by a human or via a session rule).
 */
export function isDeniedToolApproval(
  state?: OrrenToolApprovalStateLike | null
): boolean {
  if (!state) return false;
  return (
    state.approvalStatus === "denied" ||
    state.approvalResolution === "denied_once" ||
    state.approvalResolution === "denied_session" ||
    state.approvalResolution === "auto_denied_session"
  );
}

function makeBadge(
  label: string,
  tone: OrrenToolApprovalBadgeTone,
  isAuto: boolean
): OrrenToolApprovalBadge {
  return {
    label,
    tone,
    isApproved: tone === "approved",
    isDenied: tone === "denied",
    isCancelled: tone === "cancelled",
    isAuto,
  };
}

/**
 * Derives the compact shield badge metadata rendered on a resolved or auto-resolved tool call card.
 * Returns null when the tool call has no resolved approval metadata (or is still pending).
 */
export function deriveToolApprovalBadge(
  state?: OrrenToolApprovalStateLike | null
): OrrenToolApprovalBadge | null {
  if (!state) return null;

  switch (state.approvalResolution) {
    case "auto_approved_session":
      return makeBadge("Auto-approved · Session", "approved", true);
    case "auto_approved_always":
      return makeBadge("Auto-approved · Always", "approved", true);
    case "auto_denied_session":
      return makeBadge("Auto-denied · Session", "denied", true);
    case "approved_once":
      return makeBadge("Approved · Once", "approved", false);
    case "approved_session":
      return makeBadge("Approved · Session", "approved", false);
    case "approved_always":
      return makeBadge("Approved · Always", "approved", false);
    case "denied_once":
      return makeBadge("Denied", "denied", false);
    case "denied_session":
      return makeBadge("Denied · Session", "denied", false);
    case "cancelled":
      return makeBadge("Cancelled", "cancelled", false);
    default:
      break;
  }

  if (state.approvalStatus === "approved") {
    if (state.approvalScope === "always") {
      return makeBadge("Approved · Always", "approved", false);
    }
    if (state.approvalScope === "session") {
      return makeBadge("Approved · Session", "approved", false);
    }
    if (state.approvalScope === "once") {
      return makeBadge("Approved · Once", "approved", false);
    }
    return makeBadge("Approved", "approved", false);
  }

  if (state.approvalStatus === "denied") {
    if (state.approvalScope === "session") {
      return makeBadge("Denied · Session", "denied", false);
    }
    return makeBadge("Denied", "denied", false);
  }

  if (state.approvalStatus === "cancelled") {
    return makeBadge("Cancelled", "cancelled", false);
  }

  if (state.approvalStatus === "expired") {
    return makeBadge("Expired", "cancelled", false);
  }

  return null;
}
