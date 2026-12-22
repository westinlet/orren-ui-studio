export interface TranscriptPosition {
  top: number;
  end: number;
  height: number;
  following: boolean;
}

// Scroll events can arrive after the next render has already moved the bottom.
// Compare actual movement with our last write, not just the new distance to the end.
export function syncTranscriptScroll(
  viewport: Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">,
  previous: TranscriptPosition | null,
  userInput: boolean,
): TranscriptPosition {
  const height = viewport.clientHeight;
  const end = Math.max(0, viewport.scrollHeight - height);
  const top = Math.max(0, Math.min(viewport.scrollTop, end));
  let following = previous?.following ?? true;

  let target = top;
  if (previous) {
    const resized = height !== previous.height || end !== previous.end;
    if (top < previous.top && resized && !userInput) {
      // Replacing a live row can temporarily clamp scrollTop mid-layout.
      target = Math.min(previous.top, end);
    } else if (top < previous.top && end - top > 1) {
      following = false;
    } else if (top > previous.top && top >= Math.min(previous.end, end) - 1) {
      // The reader may have reached the bottom just before another chunk arrived.
      following = true;
    }
  }

  if (following) target = end;
  if (top !== target) viewport.scrollTop = target;
  return { top: target, end, height, following };
}
