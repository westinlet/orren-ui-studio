import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import {
  deriveToolApprovalBadge,
  isDeniedToolApproval,
  isPendingToolApproval,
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
        name: "stub-approval-routing-tests",
        setup(b) {
          b.onResolve(
            {
              filter:
                /^(react|react\/jsx-runtime|lucide-react|\.\.\/orren-.*|\.\/message-item-subagent|\.\.\/\.\.\/\.\.\/context\/orren-provider)$/,
            },
            (args) => ({ path: args.path, namespace: "appr-stub" })
          );
          b.onLoad({ filter: /.*/, namespace: "appr-stub" }, () => ({
            contents: `export const Fragment="Fragment",jsx=(t,p)=>({type:t,props:p}),jsxs=(t,p)=>({type:t,props:p}),Waypoints=()=>null,OrrenToolCallCard="OrrenToolCallCard",OrrenToolCallGroup="OrrenToolCallGroup",OrrenMcpConnectCard="OrrenMcpConnectCard",OrrenToolApprovalCard="OrrenToolApprovalCard",OrrenUserQuestionCard="OrrenUserQuestionCard",OrrenFeedbackCard="OrrenFeedbackCard",OrrenGeneratedImageCard="OrrenGeneratedImageCard",OrrenArtifactCard="OrrenArtifactCard",OrrenDatabaseCard="OrrenDatabaseCard",OrrenSubagentTraceCard="OrrenSubagentTraceCard";export default {Fragment};`,
            loader: "js",
          }));
        },
      },
    ],
  });
  const code = built.outputFiles[0].text;
  return await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
}

async function loadNormalizeSteps() {
  const entry = path.join(
    rootDir,
    "ui-studio-react-native",
    "src",
    "context",
    "hooks",
    "normalize-steps.ts"
  );
  const built = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
  });
  const code = built.outputFiles[0].text;
  return await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
}

test("isPendingToolApproval returns true only for pending approvals with an approvalId", () => {
  assert.equal(isPendingToolApproval(undefined), false);
  assert.equal(isPendingToolApproval({}), false);
  assert.equal(isPendingToolApproval({ approvalStatus: "pending" }), false);
  assert.equal(isPendingToolApproval({ approvalId: "appr_1" }), true);
  assert.equal(
    isPendingToolApproval({ approvalId: "appr_1", approvalStatus: "pending" }),
    true
  );
  assert.equal(
    isPendingToolApproval({ approvalId: "appr_1", approvalStatus: "approved" }),
    false
  );
  assert.equal(
    isPendingToolApproval({ approvalId: "appr_1", approvalStatus: "denied" }),
    false
  );
  assert.equal(
    isPendingToolApproval({ approvalId: "appr_1", approvalStatus: "cancelled" }),
    false
  );
  assert.equal(
    isPendingToolApproval({ approvalId: "appr_1", approvalStatus: "expired" }),
    false
  );
});

test("isDeniedToolApproval identifies human and auto-denied tool calls", () => {
  assert.equal(isDeniedToolApproval({}), false);
  assert.equal(isDeniedToolApproval({ approvalStatus: "approved" }), false);
  assert.equal(isDeniedToolApproval({ approvalStatus: "cancelled" }), false);
  assert.equal(isDeniedToolApproval({ approvalStatus: "denied" }), true);
  assert.equal(isDeniedToolApproval({ approvalResolution: "denied_once" }), true);
  assert.equal(
    isDeniedToolApproval({ approvalResolution: "denied_session" }),
    true
  );
  assert.equal(
    isDeniedToolApproval({ approvalResolution: "auto_denied_session" }),
    true
  );
});

test("deriveToolApprovalBadge covers human, auto, cancelled, and fallback statuses", () => {
  assert.equal(deriveToolApprovalBadge(undefined), null);
  assert.equal(deriveToolApprovalBadge({ approvalStatus: "pending" }), null);

  assert.deepEqual(
    deriveToolApprovalBadge({ approvalResolution: "approved_once" }),
    {
      label: "Approved · Once",
      tone: "approved",
      isApproved: true,
      isDenied: false,
      isCancelled: false,
      isAuto: false,
    }
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalResolution: "approved_session" })?.label,
    "Approved · Session"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalResolution: "approved_always" })?.label,
    "Approved · Always"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalResolution: "auto_approved_session" })
      ?.label,
    "Auto-approved · Session"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalResolution: "auto_approved_always" })
      ?.label,
    "Auto-approved · Always"
  );
  assert.deepEqual(
    deriveToolApprovalBadge({ approvalResolution: "denied_once" }),
    {
      label: "Denied",
      tone: "denied",
      isApproved: false,
      isDenied: true,
      isCancelled: false,
      isAuto: false,
    }
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalResolution: "denied_session" })?.label,
    "Denied · Session"
  );
  assert.deepEqual(
    deriveToolApprovalBadge({ approvalResolution: "auto_denied_session" }),
    {
      label: "Auto-denied · Session",
      tone: "denied",
      isApproved: false,
      isDenied: true,
      isCancelled: false,
      isAuto: true,
    }
  );
  assert.deepEqual(
    deriveToolApprovalBadge({ approvalResolution: "cancelled" }),
    {
      label: "Cancelled",
      tone: "cancelled",
      isApproved: false,
      isDenied: false,
      isCancelled: true,
      isAuto: false,
    }
  );

  // Fallbacks when approvalResolution is absent (e.g. optimistic or legacy steps)
  assert.equal(
    deriveToolApprovalBadge({
      approvalStatus: "approved",
      approvalScope: "once",
    })?.label,
    "Approved · Once"
  );
  assert.equal(
    deriveToolApprovalBadge({
      approvalStatus: "approved",
      approvalScope: "session",
    })?.label,
    "Approved · Session"
  );
  assert.equal(
    deriveToolApprovalBadge({
      approvalStatus: "approved",
      approvalScope: "always",
    })?.label,
    "Approved · Always"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalStatus: "approved" })?.label,
    "Approved"
  );
  assert.equal(
    deriveToolApprovalBadge({
      approvalStatus: "denied",
      approvalScope: "session",
    })?.label,
    "Denied · Session"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalStatus: "denied" })?.label,
    "Denied"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalStatus: "cancelled" })?.label,
    "Cancelled"
  );
  assert.equal(
    deriveToolApprovalBadge({ approvalStatus: "expired" })?.label,
    "Expired"
  );
});

test("buildVisibleToolNodes renders OrrenToolApprovalCard only while pending and routes resolved calls into standard tool calls", async () => {
  const { buildVisibleToolNodes } = await loadMessageItemTools();

  const pendingTool = {
    toolCallId: "tc_pending",
    toolName: "bash",
    args: JSON.stringify({ command: "ls -l" }),
    approvalId: "appr_pending",
    approvalStatus: "pending",
    done: false,
  };
  const approvedTool = {
    toolCallId: "tc_approved",
    toolName: "bash",
    args: JSON.stringify({ command: "ls -l" }),
    result: "total 4696",
    approvalId: "appr_approved",
    approvalStatus: "approved",
    approvalScope: "once",
    approvalResolution: "approved_once",
    done: true,
  };
  const deniedTool = {
    toolCallId: "tc_denied",
    toolName: "bash",
    args: JSON.stringify({ command: "rm -rf /tmp/foo" }),
    result: "User denied execution.",
    isError: true,
    approvalId: "appr_denied",
    approvalStatus: "denied",
    approvalScope: "once",
    approvalReason: "Too destructive",
    approvalResolution: "denied_once",
    done: true,
  };
  const normalTool = {
    toolCallId: "tc_normal",
    toolName: "read",
    args: JSON.stringify({ path: "README.md" }),
    result: "# Orren",
    done: true,
  };

  // 1. Grouped mode: resolved approvals join OrrenToolCallGroup with normal tools
  const groupedNodes = buildVisibleToolNodes({
    allTools: [normalTool, approvedTool, deniedTool],
    behavior: { toolCallsDisplay: "detailed" },
    subagentDisplay: "hidden",
    shouldGroupTools: true,
    orrenCtx: null,
  });
  assert.equal(groupedNodes.length, 1);
  assert.equal(groupedNodes[0]?.type, "OrrenToolCallGroup");
  assert.equal(groupedNodes[0]?.props?.tools?.length, 3);

  // 2. Ungrouped mode: resolved approvals render OrrenToolCallCard with approval props forwarded
  const ungroupedNodes = buildVisibleToolNodes({
    allTools: [approvedTool, deniedTool],
    behavior: { toolCallsDisplay: "detailed" },
    subagentDisplay: "hidden",
    shouldGroupTools: false,
    orrenCtx: null,
  });
  assert.equal(ungroupedNodes.length, 2);
  assert.equal(ungroupedNodes[0]?.type, "OrrenToolCallCard");
  assert.equal(ungroupedNodes[0]?.props?.approvalStatus, "approved");
  assert.equal(ungroupedNodes[0]?.props?.approvalScope, "once");
  assert.equal(ungroupedNodes[0]?.props?.approvalResolution, "approved_once");
  assert.equal(ungroupedNodes[1]?.type, "OrrenToolCallCard");
  assert.equal(ungroupedNodes[1]?.props?.approvalStatus, "denied");
  assert.equal(ungroupedNodes[1]?.props?.approvalReason, "Too destructive");

  // 3. Pending approval still renders OrrenToolApprovalCard and breaks out of grouping
  const mixedNodes = buildVisibleToolNodes({
    allTools: [approvedTool, pendingTool],
    behavior: { toolCallsDisplay: "detailed" },
    subagentDisplay: "hidden",
    shouldGroupTools: true,
    orrenCtx: null,
  });
  assert.equal(mixedNodes.length, 2);
  assert.equal(mixedNodes[0]?.type, "OrrenToolCallGroup");
  assert.equal(mixedNodes[1]?.type, "OrrenToolApprovalCard");
  assert.equal(mixedNodes[1]?.props?.approvalId, "appr_pending");

  // 4. toolCallsDisplay: "hidden" hides resolved approvals but still renders pending approval prompts
  const hiddenResolved = buildVisibleToolNodes({
    allTools: [approvedTool, deniedTool],
    behavior: { toolCallsDisplay: "hidden" },
    subagentDisplay: "hidden",
    shouldGroupTools: true,
    orrenCtx: null,
  });
  assert.equal(hiddenResolved.length, 0);

  const hiddenPending = buildVisibleToolNodes({
    allTools: [approvedTool, pendingTool],
    behavior: { toolCallsDisplay: "hidden" },
    subagentDisplay: "hidden",
    shouldGroupTools: true,
    orrenCtx: null,
  });
  assert.equal(hiddenPending.length, 1);
  assert.equal(hiddenPending[0]?.type, "OrrenToolApprovalCard");
});

test("React Native normalizeGatewaySteps preserves approval metadata and status", async () => {
  const { normalizeGatewaySteps } = await loadNormalizeSteps();
  const steps = normalizeGatewaySteps([
    {
      _id: "s1",
      kind: "tool_call",
      toolCallId: "tc_1",
      toolName: "bash",
      toolArgs: '{"command":"ls"}',
      approvalId: "appr_1",
      approvalStatus: "approved",
      approvalScope: "once",
      approvalResolution: "approved_once",
      createdAt: 1000,
    },
    {
      _id: "s2",
      kind: "tool_call",
      toolCallId: "tc_2",
      toolName: "bash",
      toolArgs: '{"command":"rm -rf /"}',
      toolResult: "Denied by user",
      approvalId: "appr_2",
      approvalStatus: "denied",
      approvalScope: "session",
      approvalReason: "No deletes",
      approvalResolution: "denied_session",
      createdAt: 2000,
    },
  ]);

  assert.equal(steps.length, 1);
  const [runningApproved, deniedCall] = steps[0].toolCalls;
  assert.equal(runningApproved.status, "running");
  assert.equal(runningApproved.approvalResolution, "approved_once");
  assert.equal(runningApproved.approvalScope, "once");

  assert.equal(deniedCall.status, "error");
  assert.equal(deniedCall.isError, true);
  assert.equal(deniedCall.approvalReason, "No deletes");
  assert.equal(deniedCall.approvalResolution, "denied_session");
});
