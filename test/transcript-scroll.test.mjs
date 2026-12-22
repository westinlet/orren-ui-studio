import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

// Exercise the internal helper without exposing it in the package API.
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../ui-studio/src/lib/transcript-scroll.ts", import.meta.url))],
  format: "esm",
  write: false,
});
const { syncTranscriptScroll } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);

function transcript() {
  const viewport = { scrollTop: 0, scrollHeight: 900, clientHeight: 300 };
  let position = null;
  return (changes = {}, input = false) => {
    Object.assign(viewport, changes);
    position = syncTranscriptScroll(viewport, position, input);
    return [viewport.scrollTop, position.following];
  };
}

test("queued scroll events and layout changes keep following the latest row", () => {
  const sync = transcript();
  assert.deepEqual(sync(), [600, true]);
  assert.deepEqual(sync({ scrollHeight: 1100 }), [800, true]);
  assert.deepEqual(sync({ scrollTop: 680, clientHeight: 420, scrollHeight: 1400 }), [980, true]);
  assert.deepEqual(sync({ scrollTop: 480, scrollHeight: 1000 }), [580, true]);
});

test("scrolling up pauses through streaming and row replacement until the bottom", () => {
  const sync = transcript();
  sync();
  assert.deepEqual(sync({ scrollTop: 490 }), [490, false]);
  assert.deepEqual(sync({ scrollHeight: 1200 }), [490, false]);
  assert.deepEqual(sync({ scrollHeight: 1500, scrollTop: 200 }), [490, false]);
  assert.deepEqual(sync({ scrollTop: 900 }), [900, false]);
  assert.deepEqual(sync({ scrollTop: 1200 }), [1200, true]);
  assert.deepEqual(sync({ scrollHeight: 1600 }), [1300, true]);
});

test("user movement wins when streaming and scrolling happen in the same frame", () => {
  const sync = transcript();
  sync();
  assert.deepEqual(sync({ scrollTop: 535, scrollHeight: 950 }, true), [535, false]);
  assert.deepEqual(sync({ scrollTop: 650, scrollHeight: 1100 }, true), [800, true]);
});

test("a temporary collapse does not resume following for a paused reader", () => {
  const sync = transcript();
  sync();
  sync({ scrollTop: 250 });
  assert.deepEqual(sync({ scrollTop: 200, scrollHeight: 500 }), [200, false]);
  assert.deepEqual(sync({ scrollHeight: 1200 }), [200, false]);
  assert.deepEqual(sync({ scrollTop: 899.5 }), [900, true]);
});
