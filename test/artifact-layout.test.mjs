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
const {
  artifactWidth,
  reviewThreads,
  centerReviewTarget,
  shouldExpandArtifactForReview,
  ARTIFACT_REVIEW_AUTO_EXPAND_MAX_PANEL_WIDTH,
  ARTIFACT_SPLIT_MIN_SHELL_WIDTH,
} = await import(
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

test("review auto-expand triggers only for narrow split page panels on split-capable shells", () => {
  assert.equal(ARTIFACT_SPLIT_MIN_SHELL_WIDTH, 710);
  assert.equal(ARTIFACT_REVIEW_AUTO_EXPAND_MAX_PANEL_WIDTH, 900);

  // Narrow split Page panel on desktop shell -> expands
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 620,
      shellWidth: 1200,
    }),
    true
  );
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 899,
      shellWidth: 1700,
    }),
    true
  );

  // Already wide split panel (>= 900px) -> stays split
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 900,
      shellWidth: 1700,
    }),
    false
  );
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 1120,
      shellWidth: 2100,
    }),
    false
  );

  // Mobile / single-pane shell (<= 710px) -> does not switch layout
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 390,
      shellWidth: 390,
    }),
    false
  );
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 710,
      shellWidth: 710,
    }),
    false
  );

  // Already expanded, minimized, image artifact, or zero width -> false
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "expanded",
      artifactType: "page",
      panelWidth: 620,
      shellWidth: 1200,
    }),
    false
  );
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "minimized",
      artifactType: "page",
      panelWidth: 620,
      shellWidth: 1200,
    }),
    false
  );
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "image",
      panelWidth: 620,
      shellWidth: 1200,
    }),
    false
  );
  assert.equal(
    shouldExpandArtifactForReview({
      layout: "split",
      artifactType: "page",
      panelWidth: 0,
      shellWidth: 1200,
    }),
    false
  );
});
