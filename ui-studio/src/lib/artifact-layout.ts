import type { OrrenArtifactComment } from "../types";

export const ARTIFACT_SPLIT_MIN_SHELL_WIDTH = 710;
export const ARTIFACT_REVIEW_AUTO_EXPAND_MAX_PANEL_WIDTH = 900;

// Match the CSS split limits, keeping 360px for the panel and 300px for chat.
export function artifactWidth(percent: number, available: number) {
  if (available <= ARTIFACT_SPLIT_MIN_SHELL_WIDTH) return 100;
  const min = Math.max(30, 360 * 100 / available);
  const max = Math.min(68, 100 - 300 * 100 / available);
  return Math.min(max, Math.max(min, percent));
}

export function shouldExpandArtifactForReview(params: {
  layout: "split" | "expanded" | "minimized";
  artifactType?: "page" | "image" | null;
  panelWidth: number;
  shellWidth: number;
}): boolean {
  if (params.layout !== "split") return false;
  if (params.artifactType !== "page") return false;
  if (params.shellWidth <= ARTIFACT_SPLIT_MIN_SHELL_WIDTH) return false;
  if (params.panelWidth <= 0) return false;
  return params.panelWidth < ARTIFACT_REVIEW_AUTO_EXPAND_MAX_PANEL_WIDTH;
}

export function reviewThreads(comments: OrrenArtifactComment[], filter: "open" | "all") {
  const roots = comments.filter(c => !c.parentCommentId);
  const replies = new Map<string, OrrenArtifactComment[]>();
  for (const comment of comments) {
    if (!comment.parentCommentId) continue;
    const thread = replies.get(comment.parentCommentId) ?? [];
    thread.push(comment);
    replies.set(comment.parentCommentId, thread);
  }
  return {
    rootComments: roots,
    visibleRootComments: filter === "all" ? roots : roots.filter(c => c.status !== "resolved"),
    repliesByParent: replies,
    openComments: roots.filter(c => c.status === "open"),
    addressedComments: roots.filter(c => c.status === "addressed"),
  };
}

// Scroll only the local pane. A long thread should start at its author and quote.
export function centerReviewTarget(
  viewport: HTMLElement | null,
  target: HTMLElement | null,
  behavior: ScrollBehavior,
) {
  if (!viewport || !target) return;
  const offset = target.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
  const inset = Math.max(0, (viewport.clientHeight - target.offsetHeight) / 2);
  viewport.scrollTo({ top: Math.max(0, viewport.scrollTop + offset - inset), behavior });
}
