import { useCallback, useEffect, useRef, useState } from "react";
import type { OrrenArtifactComment, OrrenArtifactDetail } from "../../types";

export function buildArtifactCommentsPrompt(payload: {
  artifact: OrrenArtifactDetail;
  comments: OrrenArtifactComment[];
  instruction?: string;
}): string {
  const { artifact, comments, instruction } = payload;
  const lines: string[] = [
    `Please address the following ${comments.length} review comment${comments.length === 1 ? "" : "s"} on the Page **${artifact.title}** (\`artifactId: ${artifact._id}\`, current revision \`v${artifact.revision}\`):`,
    "",
  ];
  comments.forEach((c, idx) => {
    const quotePart = c.anchor?.quotedText
      ? ` (on passage: "${c.anchor.quotedText.slice(0, 200)}")`
      : "";
    lines.push(
      `${idx + 1}. [commentId: ${c._id}]${quotePart} — ${c.authorName}: ${c.body}`
    );
  });
  if (instruction) {
    lines.push("", `Additional note: ${instruction}`);
  }
  lines.push(
    "",
    "Edit the Page with `artifact_edit_page` (using `baseRevision`), then reply to each comment with `artifact_reply_comment` (`markAddressed: true`) explaining what you changed."
  );
  return lines.join("\n");
}

export function useArtifactsState(initialArtifactId?: string | null) {
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(
    () => initialArtifactId ?? null
  );
  const [artifactOpenSignal, setArtifactOpenSignal] = useState(0);
  const [artifactRefreshSignal, setArtifactRefreshSignal] = useState(0);
  const activeArtifactIdRef = useRef<string | null>(activeArtifactId);
  activeArtifactIdRef.current = activeArtifactId;

  useEffect(() => {
    if (initialArtifactId) setActiveArtifactId(initialArtifactId);
  }, [initialArtifactId]);

  const openArtifact = useCallback((artifactId: string) => {
    setArtifactOpenSignal((n) => n + 1);
    setActiveArtifactId(artifactId);
  }, []);

  const closeArtifact = useCallback(() => {
    setActiveArtifactId(null);
  }, []);

  return {
    activeArtifactId,
    setActiveArtifactId,
    activeArtifactIdRef,
    artifactOpenSignal,
    artifactRefreshSignal,
    setArtifactRefreshSignal,
    openArtifact,
    closeArtifact,
  };
}
