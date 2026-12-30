import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const uiStudioEsm = path.join(rootDir, "ui-studio", "dist", "index.mjs");

async function loadIndentApi() {
  const mod = await import(pathToFileURL(uiStudioEsm).href);
  assert.equal(typeof mod.applyMarkdownTextareaIndent, "function");
  assert.equal(typeof mod.handleMarkdownTextareaTabKeyDown, "function");
  assert.equal(mod.MARKDOWN_INDENT_SPACES, 4);
  return mod;
}

test("Tab with collapsed caret inserts 4 spaces at cursor", async () => {
  const { applyMarkdownTextareaIndent } = await loadIndentApi();

  assert.deepEqual(
    applyMarkdownTextareaIndent({
      value: "",
      selectionStart: 0,
      selectionEnd: 0,
      unindent: false,
    }),
    { value: "    ", selectionStart: 4, selectionEnd: 4, changed: true }
  );

  assert.deepEqual(
    applyMarkdownTextareaIndent({
      value: "hello world",
      selectionStart: 5,
      selectionEnd: 5,
      unindent: false,
    }),
    { value: "hello     world", selectionStart: 9, selectionEnd: 9, changed: true }
  );

  assert.deepEqual(
    applyMarkdownTextareaIndent({
      value: "- item 1\n- item 2",
      selectionStart: 9,
      selectionEnd: 9,
      unindent: false,
    }),
    {
      value: "- item 1\n    - item 2",
      selectionStart: 13,
      selectionEnd: 13,
      changed: true,
    }
  );
});

test("Tab with selection indents all non-empty touched lines and skips blank lines", async () => {
  const { applyMarkdownTextareaIndent } = await loadIndentApi();

  // Multi-line selection including a blank line
  const multi = applyMarkdownTextareaIndent({
    value: "first\n\nsecond\nthird",
    selectionStart: 0,
    selectionEnd: 19,
    unindent: false,
  });
  assert.deepEqual(multi, {
    value: "    first\n\n    second\n    third",
    selectionStart: 0,
    selectionEnd: 31,
    changed: true,
  });

  // Selection starting mid-line on line 1 shifts selectionStart by 4
  const midLine = applyMarkdownTextareaIndent({
    value: "alpha\nbeta\ngamma",
    selectionStart: 2,
    selectionEnd: 9,
    unindent: false,
  });
  assert.deepEqual(midLine, {
    value: "    alpha\n    beta\ngamma",
    selectionStart: 6,
    selectionEnd: 17,
    changed: true,
  });
  assert.equal(midLine.value.slice(midLine.selectionStart, midLine.selectionEnd), "pha\n    bet");

  // Selection ending at column 0 of the next line excludes that trailing line
  const trailingNl = applyMarkdownTextareaIndent({
    value: "line1\nline2\nline3",
    selectionStart: 0,
    selectionEnd: 12,
    unindent: false,
  });
  assert.deepEqual(trailingNl, {
    value: "    line1\n    line2\nline3",
    selectionStart: 0,
    selectionEnd: 20,
    changed: true,
  });

  // CRLF line endings preserve blank CRLF lines cleanly
  const crlf = applyMarkdownTextareaIndent({
    value: "one\r\n\r\ntwo",
    selectionStart: 0,
    selectionEnd: 10,
    unindent: false,
  });
  assert.deepEqual(crlf, {
    value: "    one\r\n\r\n    two",
    selectionStart: 0,
    selectionEnd: 18,
    changed: true,
  });

  // Selecting only blank lines is a no-op
  const onlyBlank = applyMarkdownTextareaIndent({
    value: "\n\n",
    selectionStart: 0,
    selectionEnd: 2,
    unindent: false,
  });
  assert.deepEqual(onlyBlank, {
    value: "\n\n",
    selectionStart: 0,
    selectionEnd: 2,
    changed: false,
  });
});

test("Shift+Tab removes up to 4 leading spaces (or 1 leading tab) on current or selected lines", async () => {
  const { applyMarkdownTextareaIndent } = await loadIndentApi();

  // Collapsed caret removes 4, 3, 2, 1, or 0 spaces (or 1 tab)
  const cases = [
    ["      six", 8, "  six", 4, true],
    ["    four", 6, "four", 2, true],
    ["    four", 2, "four", 0, true],
    ["   three", 5, "three", 2, true],
    ["  two", 4, "two", 2, true],
    [" one", 2, "one", 1, true],
    ["zero", 2, "zero", 2, false],
    ["\ttabbed", 3, "tabbed", 2, true],
  ];
  for (const [value, pos, expectedValue, expectedPos, expectedChanged] of cases) {
    assert.deepEqual(
      applyMarkdownTextareaIndent({
        value,
        selectionStart: pos,
        selectionEnd: pos,
        unindent: true,
      }),
      {
        value: expectedValue,
        selectionStart: expectedPos,
        selectionEnd: expectedPos,
        changed: expectedChanged,
      }
    );
  }

  // Multi-line selection with mixed 6, 3, 2, 1, 0 spaces and leading tab
  const mixed = applyMarkdownTextareaIndent({
    value: "      a\n   b\n  c\n d\ne\n\tf",
    selectionStart: 0,
    selectionEnd: 24,
    unindent: true,
  });
  assert.deepEqual(mixed, {
    value: "  a\nb\nc\nd\ne\nf",
    selectionStart: 0,
    selectionEnd: 13,
    changed: true,
  });

  // Selection ending inside leading spaces of the last line does not jump into the previous line
  const endInsideSpaces = applyMarkdownTextareaIndent({
    value: "    foo\n    bar",
    selectionStart: 0,
    selectionEnd: 10,
    unindent: true,
  });
  assert.deepEqual(endInsideSpaces, {
    value: "foo\nbar",
    selectionStart: 0,
    selectionEnd: 4,
    changed: true,
  });

  // Selection ending at column 0 of the next line excludes that trailing line
  const trailing = applyMarkdownTextareaIndent({
    value: "    a\n    b\n    c",
    selectionStart: 0,
    selectionEnd: 12,
    unindent: true,
  });
  assert.deepEqual(trailing, {
    value: "a\nb\n    c",
    selectionStart: 0,
    selectionEnd: 4,
    changed: true,
  });
});

test("handleMarkdownTextareaTabKeyDown guards, updates selection synchronously, and supports rapid presses", async () => {
  const { handleMarkdownTextareaTabKeyDown } = await loadIndentApi();

  function createFakeTextarea(initial, start, end, opts = {}) {
    const el = {
      value: initial,
      selectionStart: start,
      selectionEnd: end,
      selectionDirection: "forward",
      readOnly: Boolean(opts.readOnly),
      disabled: Boolean(opts.disabled),
      setSelectionRange(s, e, dir) {
        el.selectionStart = s;
        el.selectionEnd = e;
        if (dir) el.selectionDirection = dir;
      },
    };
    return el;
  }

  function makeEvent(target, overrides = {}) {
    let prevented = false;
    return {
      key: "Tab",
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      isComposing: false,
      currentTarget: target,
      preventDefault() {
        prevented = true;
      },
      get prevented() {
        return prevented;
      },
      ...overrides,
    };
  }

  // Ignored cases: non-Tab, modifiers, IME composition, readOnly, disabled
  for (const [elOpts, evOpts] of [
    [{}, { key: "Enter" }],
    [{}, { ctrlKey: true }],
    [{}, { metaKey: true }],
    [{}, { altKey: true }],
    [{}, { isComposing: true }],
    [{}, { nativeEvent: { isComposing: true } }],
    [{ readOnly: true }, {}],
    [{ disabled: true }, {}],
  ]) {
    const el = createFakeTextarea("abc", 0, 3, elOpts);
    const ev = makeEvent(el, evOpts);
    const emitted = [];
    const handled = handleMarkdownTextareaTabKeyDown(ev, (v) => emitted.push(v));
    assert.equal(handled, false);
    assert.equal(ev.prevented, false);
    assert.deepEqual(emitted, []);
  }

  // Rapid consecutive Tab, Tab, Shift+Tab on a multi-line selection
  const el = createFakeTextarea("a\nb\nc", 0, 3);
  const emitted = [];
  const onChange = (v) => emitted.push(v);

  const ev1 = makeEvent(el);
  assert.equal(handleMarkdownTextareaTabKeyDown(ev1, onChange), true);
  assert.equal(ev1.prevented, true);
  assert.equal(el.value, "    a\n    b\nc");
  assert.equal(el.selectionStart, 0);
  assert.equal(el.selectionEnd, 11);

  const ev2 = makeEvent(el);
  assert.equal(handleMarkdownTextareaTabKeyDown(ev2, onChange), true);
  assert.equal(el.value, "        a\n        b\nc");
  assert.equal(el.selectionStart, 0);
  assert.equal(el.selectionEnd, 19);

  const ev3 = makeEvent(el, { shiftKey: true });
  assert.equal(handleMarkdownTextareaTabKeyDown(ev3, onChange), true);
  assert.equal(el.value, "    a\n    b\nc");
  assert.equal(el.selectionStart, 0);
  assert.equal(el.selectionEnd, 11);

  const ev4 = makeEvent(el, { shiftKey: true });
  assert.equal(handleMarkdownTextareaTabKeyDown(ev4, onChange), true);
  assert.equal(el.value, "a\nb\nc");
  assert.equal(el.selectionStart, 0);
  assert.equal(el.selectionEnd, 3);

  // One more Shift+Tab at column 0 prevents default focus jump without emitting redundant onChange
  const countBefore = emitted.length;
  const ev5 = makeEvent(el, { shiftKey: true });
  assert.equal(handleMarkdownTextareaTabKeyDown(ev5, onChange), true);
  assert.equal(ev5.prevented, true);
  assert.equal(emitted.length, countBefore);
});

test("Property checks: bounds, isolation, round-trip, blank lines, and fixed-point convergence", async () => {
  const { applyMarkdownTextareaIndent } = await loadIndentApi();

  // Deterministic xorshift32 PRNG for reproducible fuzzing
  let seed = 0x51a7f319;
  const nextInt = (max) => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % max;
  };

  const prefixes = ["", " ", "  ", "   ", "    ", "     ", "      ", "\t", "  \t"];
  const bodies = ["", "x", "- item", "| a | b |", "hello world", "### Heading", "🚀"];
  const eols = ["\n", "\r\n"];

  for (let trial = 0; trial < 500; trial += 1) {
    const lineCount = 1 + nextInt(6);
    const eol = eols[nextInt(eols.length)];
    const lines = [];
    for (let i = 0; i < lineCount; i += 1) {
      const body = bodies[nextInt(bodies.length)];
      const prefix = body === "" && nextInt(2) === 0 ? "" : prefixes[nextInt(prefixes.length)];
      lines.push(prefix + body);
    }
    const value = lines.join(eol);
    const a = nextInt(value.length + 1);
    const b = nextInt(value.length + 1);
    const start = Math.min(a, b);
    const end = Math.max(a, b);

    for (const unindent of [false, true]) {
      const res = applyMarkdownTextareaIndent({
        value,
        selectionStart: start,
        selectionEnd: end,
        unindent,
      });

      // Invariant 1: valid selection bounds
      assert.ok(res.selectionStart >= 0);
      assert.ok(res.selectionStart <= res.selectionEnd);
      assert.ok(res.selectionEnd <= res.value.length);

      // Invariant 2: unchanged flag matches value mutation
      assert.equal(res.changed, res.value !== value);

      // Invariant 3: untouched lines outside the touched block are identical
      const blockStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
      const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
      const nextNl = value.indexOf("\n", effectiveEnd);
      const blockEnd = nextNl === -1 ? value.length : nextNl;

      assert.equal(res.value.slice(0, blockStart), value.slice(0, blockStart));
      const suffixLen = value.length - blockEnd;
      if (suffixLen > 0) {
        assert.equal(res.value.slice(res.value.length - suffixLen), value.slice(blockEnd));
      }
    }

    // Invariant 4: For any non-empty selection, Tab followed by Shift+Tab round-trips exactly
    if (start < end) {
      const indented = applyMarkdownTextareaIndent({
        value,
        selectionStart: start,
        selectionEnd: end,
        unindent: false,
      });
      const roundTripped = applyMarkdownTextareaIndent({
        value: indented.value,
        selectionStart: indented.selectionStart,
        selectionEnd: indented.selectionEnd,
        unindent: true,
      });
      if (indented.changed) {
        assert.equal(roundTripped.value, value);
        assert.equal(roundTripped.selectionStart, start);
        assert.equal(roundTripped.selectionEnd, end);
      }
    }

    // Invariant 5: Repeated Shift+Tab converges to a fixed point with no leading spaces/tabs on touched lines
    let cur = { value, selectionStart: start, selectionEnd: end, changed: true };
    let steps = 0;
    while (cur.changed && steps < 20) {
      cur = applyMarkdownTextareaIndent({
        value: cur.value,
        selectionStart: cur.selectionStart,
        selectionEnd: cur.selectionEnd,
        unindent: true,
      });
      steps += 1;
    }
    assert.equal(cur.changed, false);
  }
});
