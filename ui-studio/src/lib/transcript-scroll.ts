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
  scrollDelta = 0,
): TranscriptPosition {
  const height = viewport.clientHeight;
  const end = Math.max(0, viewport.scrollHeight - height);
  const top = Math.max(0, Math.min(viewport.scrollTop, end));
  let following = previous?.following ?? true;

  if (previous) {
    if (following) {
      // Upward input can precede the browser moving the viewport. Stop writing
      // before the next token can cancel that scroll. Layout alone never pauses.
      const upwardIntent = scrollDelta < 0 && previous.top > 0;
      const scrolledUp = userInput && top < previous.top && end - top > 1;
      following = !upwardIntent && !scrolledUp;
    } else {
      // A chunk can move the bottom between the gesture and its scroll event.
      const reachedEnd = top > previous.top && top >= Math.min(previous.end, end) - 2;
      const wheeledToEnd = scrollDelta > 0 && previous.top + scrollDelta >= previous.end;
      following = reachedEnd || wheeledToEnd;
    }
  }

  let target = following ? end : top;
  if (
    !following && previous && top < previous.top && !userInput &&
    (height !== previous.height || end !== previous.end)
  ) {
    // Replacing the live row may briefly clamp the paused reading position.
    target = Math.min(previous.top, end);
  }
  // Avoid writing the same unattainable fractional offset on every token.
  const alreadyPinned = following && previous?.following && previous.end === end && previous.top === top;
  if (top !== target && !alreadyPinned) viewport.scrollTop = target;
  // CSS pixels can be fractional at non-default zoom. Record the browser's
  // actual position instead of treating a rounded write as an upward scroll.
  return { top: Math.max(0, Math.min(viewport.scrollTop, end)), end, height, following };
}
