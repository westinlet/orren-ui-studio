export interface CommentTextareaKeyEventLike {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  nativeEvent?: { isComposing?: boolean };
  preventDefault: () => void;
}

/**
 * KeyDown handler for comment & reply `<textarea>` fields:
 * - `Enter` (without Shift/Ctrl/Meta/Alt and not composing) prevents inserting a
 *   newline and invokes `onSubmit()` when `value.trim()` is non-empty and not disabled.
 * - `Shift+Enter` falls through so the textarea inserts a newline natively.
 * Returns `true` when `onSubmit()` was invoked.
 */
export function handleCommentTextareaSubmitKeyDown(
  event: CommentTextareaKeyEventLike,
  params: {
    value: string;
    disabled?: boolean;
    onSubmit: () => void;
  }
): boolean {
  if (event.key !== "Enter") return false;
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  if (event.isComposing || event.nativeEvent?.isComposing) return false;

  event.preventDefault();
  if (params.disabled || !params.value.trim()) return false;

  params.onSubmit();
  return true;
}
