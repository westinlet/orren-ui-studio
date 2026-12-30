import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const uiStudioEsm = path.join(rootDir, "ui-studio", "dist", "index.mjs");

function makeKeyEvent(overrides = {}) {
  let prevented = false;
  return {
    key: "Enter",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    preventDefault() {
      prevented = true;
    },
    get prevented() {
      return prevented;
    },
    ...overrides,
  };
}

test("handleCommentTextareaSubmitKeyDown submits on Enter and allows newline on Shift+Enter", async () => {
  const { handleCommentTextareaSubmitKeyDown } = await import(
    pathToFileURL(uiStudioEsm).href
  );
  assert.equal(typeof handleCommentTextareaSubmitKeyDown, "function");

  // Plain Enter on non-empty draft prevents default and submits
  let submits = 0;
  const evEnter = makeKeyEvent();
  assert.equal(
    handleCommentTextareaSubmitKeyDown(evEnter, {
      value: "Tighten this intro",
      onSubmit: () => {
        submits += 1;
      },
    }),
    true
  );
  assert.equal(evEnter.prevented, true);
  assert.equal(submits, 1);

  // Shift+Enter does NOT prevent default and does NOT submit (inserts newline natively)
  const evShiftEnter = makeKeyEvent({ shiftKey: true });
  assert.equal(
    handleCommentTextareaSubmitKeyDown(evShiftEnter, {
      value: "Line 1",
      onSubmit: () => {
        submits += 1;
      },
    }),
    false
  );
  assert.equal(evShiftEnter.prevented, false);
  assert.equal(submits, 1);

  // Enter on empty or whitespace-only draft prevents blank newline without submitting
  for (const blank of ["", "   ", "\n\t  "]) {
    const evBlank = makeKeyEvent();
    assert.equal(
      handleCommentTextareaSubmitKeyDown(evBlank, {
        value: blank,
        onSubmit: () => {
          submits += 1;
        },
      }),
      false
    );
    assert.equal(evBlank.prevented, true);
    assert.equal(submits, 1);
  }

  // Enter when disabled / in-flight prevents newline without submitting again
  const evDisabled = makeKeyEvent();
  assert.equal(
    handleCommentTextareaSubmitKeyDown(evDisabled, {
      value: "Valid comment",
      disabled: true,
      onSubmit: () => {
        submits += 1;
      },
    }),
    false
  );
  assert.equal(evDisabled.prevented, true);
  assert.equal(submits, 1);

  // Ignored keys: non-Enter, modifiers, IME composition
  for (const overrides of [
    { key: "a" },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { isComposing: true },
    { nativeEvent: { isComposing: true } },
  ]) {
    const ev = makeKeyEvent(overrides);
    assert.equal(
      handleCommentTextareaSubmitKeyDown(ev, {
        value: "Valid comment",
        onSubmit: () => {
          submits += 1;
        },
      }),
      false
    );
    assert.equal(ev.prevented, false);
    assert.equal(submits, 1);
  }
});
