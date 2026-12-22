import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { Buffer } from "node:buffer";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../ui-studio/src/lib/artifact-layout.ts", import.meta.url))],
  format: "esm",
  write: false,
});
const { artifactWidth, reviewThreads, centerReviewTarget } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);

test("split sizing preserves a readable editor and conversation", () => {
  assert.equal(artifactWidth(54, 1100), 54);
  assert.equal(artifactWidth(95, 800), 62.5);
  assert.equal(artifactWidth(10, 800), 45);
  assert.equal(artifactWidth(20, 1440), 30);
  assert.equal(artifactWidth(95, 1440), 68);
  assert.equal(artifactWidth(54, 390), 100);
});

test("review navigation follows the current filter and keeps replies in their thread", () => {
  const comments = [
    { _id: "first", status: "open" },
    { _id: "reply", parentCommentId: "first", status: "open" },
    { _id: "second", status: "resolved" },
    { _id: "third", status: "addressed" },
  ];
  const open = reviewThreads(comments, "open");
  assert.deepEqual(open.visibleRootComments.map(c => c._id), ["first", "third"]);
  assert.deepEqual(open.repliesByParent.get("first"), [comments[1]]);
  assert.deepEqual(open.openComments, [comments[0]]);
  assert.deepEqual(open.addressedComments, [comments[3]]);
  assert.deepEqual(reviewThreads(comments, "all").visibleRootComments.map(c => c._id), ["first", "second", "third"]);
  assert.deepEqual(reviewThreads([], "all").visibleRootComments, []);
});

test("navigation centers short targets, aligns long threads and tolerates missing anchors", () => {
  let result;
  const pane = { scrollTop: 110, clientHeight: 300, getBoundingClientRect: () => ({ top: 30 }),
    scrollTo: options => { result = options; } };
  const mark = { offsetHeight: 20, getBoundingClientRect: () => ({ top: 500 }) };
  centerReviewTarget(pane, mark, "smooth");
  assert.deepEqual(result, { top: 440, behavior: "smooth" });
  centerReviewTarget(pane, { ...mark, offsetHeight: 500 }, "instant");
  assert.deepEqual(result, { top: 580, behavior: "instant" });
  result = null;
  centerReviewTarget(pane, null, "smooth");
  assert.equal(result, null);
});
