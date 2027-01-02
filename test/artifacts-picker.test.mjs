import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { Buffer } from "node:buffer";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [
    fileURLToPath(
      new URL("../ui-studio/src/lib/artifacts-picker.ts", import.meta.url)
    ),
  ],
  bundle: true,
  format: "esm",
  write: false,
});

const {
  collectSessionReferencedArtifactIds,
  isArtifactInSession,
  formatArtifactFolder,
  formatRelativeArtifactTime,
  formatArtifactImageDims,
  partitionArtifactsForPicker,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

function makeArtifact(overrides = {}) {
  return {
    _id: "art_1",
    organizationId: "org_1",
    ownerUserId: "user_1",
    ownerUserKind: "internal_user",
    ownerName: "Owner",
    ownerEmail: null,
    folderId: null,
    type: "page",
    title: "Untitled",
    path: "/Untitled.md",
    tags: [],
    revision: 1,
    lineCount: 10,
    mimeType: null,
    width: null,
    height: null,
    imagePrompt: null,
    imageModel: null,
    aspectRatio: null,
    previewUrl: null,
    byteSize: 100,
    totalVersionBytes: 100,
    orgShareRole: "none",
    publicAccess: "off",
    publicShareToken: null,
    createdByKind: "agent",
    lastEditedByKind: null,
    lastEditedByName: null,
    sourceSessionId: null,
    sourceAgentId: null,
    sourceAgentName: null,
    deletedAt: null,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    effectiveRole: "owner",
    ...overrides,
  };
}

test("collectSessionReferencedArtifactIds gathers activeArtifactId, artifact tool calls, and generated images", () => {
  const ids = collectSessionReferencedArtifactIds({
    activeArtifactId: "art_open",
    steps: [
      {
        _id: "s1",
        kind: "tool_call",
        toolName: "artifact_edit_page",
        toolResult: JSON.stringify({
          type: "orren_artifact",
          action: "updated",
          artifactId: "art_edited_page",
          artifactType: "page",
          title: "Roadmap",
          revision: 4,
        }),
      },
      {
        _id: "s2",
        kind: "tool_call",
        toolName: "generate_image",
        toolResult: JSON.stringify({
          type: "orren_generated_images",
          prompt: "Serene hills",
          images: [
            { fileId: "f1", artifactId: "art_gen_img_1" },
            { fileId: "f2", artifactId: "art_gen_img_2" },
            { fileId: "f3" },
          ],
        }),
      },
      {
        _id: "s3",
        kind: "assistant_text",
        content: "Ignored",
      },
    ],
    liveTools: [
      {
        toolCallId: "tc_live",
        toolName: "artifact_create_page",
        args: {},
        result: JSON.stringify({
          type: "orren_artifact",
          action: "created",
          artifactId: "art_live_page",
          artifactType: "page",
          title: "Live Draft",
          revision: 1,
        }),
        done: true,
      },
    ],
  });

  assert.deepEqual(
    [...ids].sort(),
    [
      "art_edited_page",
      "art_gen_img_1",
      "art_gen_img_2",
      "art_live_page",
      "art_open",
    ]
  );
});

test("partitionArtifactsForPicker defaults cleanly to This chat, hides unrelated Shared, and separates Pages vs Images", () => {
  const pageInSession = makeArtifact({
    _id: "p_session",
    type: "page",
    title: "Blog Roadmap",
    path: "/Blog/Blog Roadmap.md",
    sourceSessionId: "sess_current",
    updatedAt: 5000,
    revision: 22,
  });
  const pageReferenced = makeArtifact({
    _id: "p_ref",
    type: "page",
    title: "Bedrock Comparison",
    path: "/Blog/Comparisons/Bedrock.md",
    sourceSessionId: "sess_old",
    updatedAt: 8000,
    revision: 3,
  });
  const pageOther = makeArtifact({
    _id: "p_other",
    type: "page",
    title: "Q1 Checklist",
    path: "/Marketing/Q1.md",
    sourceSessionId: "sess_other",
    updatedAt: 9000,
  });
  const imgInSession = makeArtifact({
    _id: "img_session",
    type: "image",
    title: "Serene wallpaper",
    path: "/Images/wallpaper.png",
    sourceSessionId: "sess_current",
    previewUrl: "https://example.com/wall.png",
    width: 1344,
    height: 756,
    updatedAt: 6000,
  });
  const imgOther = makeArtifact({
    _id: "img_other",
    type: "image",
    title: "Old diagram",
    path: "/Images/old.png",
    sourceSessionId: "sess_other",
    updatedAt: 7000,
  });
  const sharedUnrelated = makeArtifact({
    _id: "sh_unrelated",
    type: "page",
    title: "Launch Brief",
    ownerName: "Maya Lin",
    effectiveRole: "editor",
    updatedAt: 4000,
  });
  const sharedReferenced = makeArtifact({
    _id: "sh_ref",
    type: "page",
    title: "Security FAQ",
    ownerName: "David Park",
    effectiveRole: "commenter",
    updatedAt: 4500,
  });

  const referencedIds = new Set(["p_ref", "sh_ref"]);

  const sessionView = partitionArtifactsForPicker({
    artifacts: [pageInSession, pageReferenced, pageOther, imgInSession, imgOther],
    shared: [sharedUnrelated, sharedReferenced],
    scope: "session",
    query: "",
    activeSessionId: "sess_current",
    referencedIds,
  });

  assert.equal(sessionView.sessionTotalCount, 4);
  assert.equal(sessionView.allTotalCount, 7);
  // Pages sorted by updatedAt desc
  assert.deepEqual(
    sessionView.pages.map((a) => a._id),
    ["p_ref", "p_session"]
  );
  // Images separated cleanly
  assert.deepEqual(
    sessionView.images.map((a) => a._id),
    ["img_session"]
  );
  // Only referenced shared artifact appears in "This chat"
  assert.deepEqual(
    sessionView.shared.map((a) => a._id),
    ["sh_ref"]
  );

  // Switching to "all" reveals all pages, images, and shared items
  const allView = partitionArtifactsForPicker({
    artifacts: [pageInSession, pageReferenced, pageOther, imgInSession, imgOther],
    shared: [sharedUnrelated, sharedReferenced],
    scope: "all",
    query: "",
    activeSessionId: "sess_current",
    referencedIds,
  });
  assert.deepEqual(
    allView.pages.map((a) => a._id),
    ["p_other", "p_ref", "p_session"]
  );
  assert.deepEqual(
    allView.images.map((a) => a._id),
    ["img_other", "img_session"]
  );
  assert.deepEqual(
    allView.shared.map((a) => a._id),
    ["sh_ref", "sh_unrelated"]
  );

  // Search filters across title, owner, and path while preserving totals
  const searched = partitionArtifactsForPicker({
    artifacts: [pageInSession, pageReferenced, pageOther, imgInSession, imgOther],
    shared: [sharedUnrelated, sharedReferenced],
    scope: "all",
    query: "maya",
    activeSessionId: "sess_current",
    referencedIds,
  });
  assert.equal(searched.pages.length, 0);
  assert.equal(searched.images.length, 0);
  assert.deepEqual(
    searched.shared.map((a) => a._id),
    ["sh_unrelated"]
  );
  assert.equal(searched.allTotalCount, 7);
});

test("formatting helpers produce clean folder, time, and image dimension labels", () => {
  assert.equal(formatArtifactFolder("/Blog/Comparisons/Bedrock.md"), "Blog / Comparisons");
  assert.equal(formatArtifactFolder("/Roadmap.md"), "Root");
  assert.equal(formatArtifactFolder(null), "Root");

  const now = 1_750_000_000_000;
  assert.equal(formatRelativeArtifactTime(now - 20_000, now), "Just now");
  assert.equal(formatRelativeArtifactTime(now - 5 * 60_000, now), "5m ago");
  assert.equal(formatRelativeArtifactTime(now - 3 * 3_600_000, now), "3h ago");
  assert.equal(formatRelativeArtifactTime(now - 30 * 3_600_000, now), "Yesterday");
  assert.equal(formatRelativeArtifactTime(now - 4 * 86_400_000, now), "4d ago");

  assert.equal(
    formatArtifactImageDims(makeArtifact({ width: 1344, height: 756 })),
    "1344×756"
  );
  assert.equal(
    formatArtifactImageDims(makeArtifact({ aspectRatio: "16:9" })),
    "16:9"
  );
  assert.equal(formatArtifactImageDims(makeArtifact()), null);
  assert.equal(
    isArtifactInSession(makeArtifact({ _id: "x", sourceSessionId: "s1" }), "s1", new Set()),
    true
  );
});

test("artifacts picker popover uses opaque surface backgrounds even when host sets --orren-bg transparent", () => {
  const css = readFileSync(
    fileURLToPath(new URL("../ui-studio/src/styles.css", import.meta.url)),
    "utf8"
  );

  function extractRuleBody(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    assert.ok(match, `Expected CSS rule for ${selector}`);
    return match[1];
  }

  const popoverBase = extractRuleBody(".orren-ui .orren-files-popover");
  const zIndexMatch = popoverBase.match(/z-index:\s*(\d+)\s*;/);
  assert.ok(zIndexMatch && Number(zIndexMatch[1]) >= 50, "Expected .orren-files-popover z-index >= 50");

  for (const selector of [
    ".orren-ui .orren-artifacts-picker",
    ".orren-ui .orren-artifacts-search-field",
    '.orren-ui .orren-artifacts-scope-toggle button[aria-pressed="true"]',
    ".orren-ui .orren-artifacts-shelf-col.is-pages",
    ".orren-ui .orren-artifacts-shelf-col.is-images",
    ".orren-ui .orren-artifacts-img-tile",
  ]) {
    const body = extractRuleBody(selector);
    assert.ok(
      !body.includes("--orren-bg"),
      `${selector} must not rely on --orren-bg (hosts may set it to transparent)`
    );
    assert.ok(
      body.includes("--orren-surface"),
      `${selector} must use opaque --orren-surface`
    );
  }
});
