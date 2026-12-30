import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import {
  formatToolCallDisplay,
  parseArtifactToolResult,
} from "../core/dist/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

async function loadMessageItemTools() {
  const entry = path.join(
    rootDir,
    "ui-studio",
    "src",
    "components",
    "primitives",
    "parts",
    "message-item-tools.tsx"
  );
  const built = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    jsx: "automatic",
    plugins: [
      {
        name: "stub-artifact-card-tests",
        setup(b) {
          b.onResolve(
            {
              filter:
                /^(react|react\/jsx-runtime|lucide-react|\.\.\/orren-.*|\.\/message-item-subagent|\.\.\/\.\.\/\.\.\/context\/orren-provider)$/,
            },
            (args) => ({ path: args.path, namespace: "art-stub" })
          );
          b.onLoad({ filter: /.*/, namespace: "art-stub" }, () => ({
            contents: `export const Fragment="Fragment",jsx=(t,p)=>({type:t,props:p}),jsxs=(t,p)=>({type:t,props:p}),Waypoints=()=>null,OrrenToolCallCard="OrrenToolCallCard",OrrenToolCallGroup="OrrenToolCallGroup",OrrenMcpConnectCard="OrrenMcpConnectCard",OrrenToolApprovalCard="OrrenToolApprovalCard",OrrenUserQuestionCard="OrrenUserQuestionCard",OrrenFeedbackCard="OrrenFeedbackCard",OrrenGeneratedImageCard="OrrenGeneratedImageCard",OrrenArtifactCard="OrrenArtifactCard",OrrenDatabaseCard="OrrenDatabaseCard",OrrenSubagentTraceCard="OrrenSubagentTraceCard";export default {Fragment};`,
            loader: "js",
          }));
        },
      },
    ],
  });
  const code = built.outputFiles[0].text;
  return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("parseArtifactToolResult parses canonical orren_artifact envelopes", () => {
  const created = parseArtifactToolResult(
    JSON.stringify({
      type: "orren_artifact",
      event: "created",
      artifactId: "art_1",
      artifactType: "page",
      title: "Launch Plan",
      path: "/Launch Plan.md",
      revision: 1,
      tags: ["blog"],
    }),
    "artifact_create_page"
  );
  assert.deepEqual(created, {
    type: "orren_artifact",
    event: "created",
    artifactId: "art_1",
    artifactType: "page",
    title: "Launch Plan",
    path: "/Launch Plan.md",
    revision: 1,
    tags: ["blog"],
    merged: false,
  });

  const updated = parseArtifactToolResult(
    JSON.stringify({
      type: "orren_artifact",
      event: "updated",
      artifactId: "art_1",
      artifactType: "page",
      title: "Launch Plan",
      path: "/Launch Plan.md",
      revision: 3,
      merged: true,
    }),
    "artifact_edit_page"
  );
  assert.equal(updated?.event, "updated");
  assert.equal(updated?.revision, 3);
  assert.equal(updated?.merged, true);
});

test("parseArtifactToolResult parses legacy pre-envelope Convex responses for existing sessions", () => {
  // Legacy artifact_create_page returned serializeArtifactFull (_id + type: "page")
  const legacyCreate = parseArtifactToolResult(
    JSON.stringify({
      _id: "j57legacycreate",
      type: "page",
      title: "Release Notes",
      path: "/Docs/Release Notes.md",
      revision: 1,
      markdown: "# Release Notes\nBody...",
    }),
    "artifact_create_page"
  );
  assert.equal(legacyCreate?.artifactId, "j57legacycreate");
  assert.equal(legacyCreate?.event, "created");
  assert.equal(legacyCreate?.title, "Release Notes");
  assert.equal(legacyCreate?.revision, 1);

  // Legacy artifact_edit_page returned editPageCore without artifactId (ID lives in args)
  const legacyEdit = parseArtifactToolResult(
    JSON.stringify({
      ok: true,
      conflict: false,
      merged: false,
      unchanged: false,
      revision: 4,
      markdown: "# Updated",
      title: "Release Notes",
      path: "/Docs/Release Notes.md",
      updatedAt: 1700000000000,
    }),
    "artifact_edit_page",
    JSON.stringify({ artifactId: "j57legacycreate", baseRevision: 3 })
  );
  assert.equal(legacyEdit?.artifactId, "j57legacycreate");
  assert.equal(legacyEdit?.event, "updated");
  assert.equal(legacyEdit?.title, "Release Notes");
  assert.equal(legacyEdit?.revision, 4);

  // Legacy artifact_save_image returned serializeArtifactFull (_id + type: "image")
  const legacyImg = parseArtifactToolResult(
    JSON.stringify({
      _id: "j57legacyimg",
      type: "image",
      title: "Cover Art",
      path: "/Images/Cover Art.png",
      revision: 1,
    }),
    "artifact_save_image"
  );
  assert.equal(legacyImg?.artifactId, "j57legacyimg");
  assert.equal(legacyImg?.artifactType, "image");
});

test("parseArtifactToolResult recovers 12KB-truncated legacy JSON and rejects conflicts", () => {
  // Truncated createPageForGateway JSON (cut off inside markdown before title/path)
  const truncatedCreate =
    '{"_id":"j57trunc1","byteSize":18500,"markdown":"# Deep Technical Post\\n' +
    "x".repeat(11900);
  const parsedCreate = parseArtifactToolResult(
    truncatedCreate,
    "artifact_create_page",
    JSON.stringify({ title: "Deep Technical Post", content: "..." })
  );
  assert.equal(parsedCreate?.artifactId, "j57trunc1");
  assert.equal(parsedCreate?.title, "Deep Technical Post");
  assert.equal(parsedCreate?.event, "created");

  // Truncated editPageForGateway JSON (cut off inside markdown before title/revision)
  const truncatedEdit =
    '{"conflict":false,"markdown":"# Release Notes\\n' +
    "y".repeat(11900);
  const parsedEdit = parseArtifactToolResult(
    truncatedEdit,
    "artifact_edit_page",
    JSON.stringify({ artifactId: "j57trunc1", baseRevision: 2 })
  );
  assert.equal(parsedEdit?.artifactId, "j57trunc1");
  assert.equal(parsedEdit?.title, "Release Notes");
  assert.equal(parsedEdit?.event, "updated");
  assert.equal(parsedEdit?.revision, 3);

  // Conflict responses must NEVER parse as a completed artifact card
  assert.equal(
    parseArtifactToolResult(
      JSON.stringify({
        ok: false,
        conflict: true,
        code: "ARTIFACT_CONFLICT",
        currentRevision: 5,
      }),
      "artifact_edit_page",
      JSON.stringify({ artifactId: "j57trunc1", baseRevision: 2 })
    ),
    null
  );
  assert.equal(
    parseArtifactToolResult(
      '{"conflict":true,"currentMarkdown":"# x' + "z".repeat(11900),
      "artifact_edit_page",
      JSON.stringify({ artifactId: "j57trunc1", baseRevision: 2 })
    ),
    null
  );
});

test("buildVisibleToolNodes renders clickable OrrenArtifactCard for legacy edit results and falls back on conflicts", async () => {
  const { buildVisibleToolNodes } = await loadMessageItemTools();
  const opened = [];
  const baseParams = {
    behavior: { toolCallsDisplay: "detailed" },
    subagentDisplay: "hidden",
    shouldGroupTools: false,
    orrenCtx: {
      activeArtifactId: null,
      openArtifact: (id) => opened.push(id),
    },
  };

  // Legacy completed artifact_edit_page -> clickable OrrenArtifactCard with real title & ID
  const nodes = buildVisibleToolNodes({
    ...baseParams,
    allTools: [
      {
        toolCallId: "tc_edit_1",
        toolName: "artifact_edit_page",
        args: JSON.stringify({ artifactId: "art_blog_1", baseRevision: 1 }),
        result: JSON.stringify({
          ok: true,
          conflict: false,
          merged: false,
          revision: 2,
          title: "Release Notes",
          path: "/Docs/Release Notes.md",
          markdown: "# Body",
        }),
        done: true,
      },
    ],
  });
  assert.equal(nodes[0]?.type, "OrrenArtifactCard");
  assert.equal(nodes[0]?.props?.status, "complete");
  assert.equal(nodes[0]?.props?.artifact?.artifactId, "art_blog_1");
  assert.equal(nodes[0]?.props?.artifact?.title, "Release Notes");
  nodes[0].props.onOpen(nodes[0].props.artifact.artifactId);
  assert.deepEqual(opened, ["art_blog_1"]);

  // Completed artifact_edit_page with conflict (unparseable as card) -> falls back to OrrenToolCallCard
  const conflictNodes = buildVisibleToolNodes({
    ...baseParams,
    allTools: [
      {
        toolCallId: "tc_edit_conflict",
        toolName: "artifact_edit_page",
        args: JSON.stringify({ artifactId: "art_blog_1", baseRevision: 1 }),
        result: JSON.stringify({ ok: false, conflict: true, error: "Conflict" }),
        done: true,
      },
    ],
  });
  assert.equal(conflictNodes[0]?.type, "OrrenToolCallCard");

  // Running artifact_edit_page (no result yet) -> running OrrenArtifactCard
  const runningNodes = buildVisibleToolNodes({
    ...baseParams,
    allTools: [
      {
        toolCallId: "tc_edit_running",
        toolName: "artifact_edit_page",
        args: JSON.stringify({ artifactId: "art_blog_1", baseRevision: 1 }),
        done: false,
      },
    ],
  });
  assert.equal(runningNodes[0]?.type, "OrrenArtifactCard");
  assert.equal(runningNodes[0]?.props?.status, "running");
});

test("formatToolCallDisplay formats orren_blog tools cleanly", () => {
  const pub = formatToolCallDisplay({
    toolName: "blog_publish_post",
    args: JSON.stringify({ slug: "shipping-reliable-agents" }),
    status: "complete",
  });
  assert.equal(pub.label, "Published blog post: shipping-reliable-agents");

  const up = formatToolCallDisplay({
    toolName: "blog_upload_image",
    args: JSON.stringify({ filename: "cover.png" }),
    status: "running",
  });
  assert.equal(up.label, "Uploading blog image: cover.png");
});
