import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDistEsm = path.join(rootDir, "ui-studio", "dist", "index.mjs");
const webFormatterSrc = path.join(
  rootDir,
  "ui-studio",
  "src",
  "lib",
  "format-tool-call.ts"
);
const rnFormatterSrc = path.join(
  rootDir,
  "ui-studio-react-native",
  "src",
  "lib",
  "format-tool-call.ts"
);

test("web and React Native tool-call formatters stay in exact parity", () => {
  const webSrc = fs.readFileSync(webFormatterSrc, "utf8");
  const rnSrc = fs.readFileSync(rnFormatterSrc, "utf8");
  assert.equal(rnSrc, webSrc);
});

test("formatToolCallDisplay handles first-class built-in tools with tense switching", async () => {
  const { formatToolCallDisplay, extractDomainFromUrl } = await import(
    pathToFileURL(webDistEsm).href
  );

  assert.equal(
    extractDomainFromUrl("https://www.github.com/example-org/example-repo"),
    "github.com"
  );

  assert.equal(
    formatToolCallDisplay({
      toolName: "web_fetch",
      args: { url: "https://github.com/example-org/example-repo" },
      status: "running",
    }).label,
    "Fetching content: github.com"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "web_fetch",
      args: { url: "https://www.example.com/docs/intro" },
      status: "complete",
    }).label,
    "Fetched content: example.com"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "web_fetch",
      args: { url: "https://example.com/404" },
      status: "error",
    }).label,
    "Failed fetching content: example.com"
  );

  const bashRes = formatToolCallDisplay({
    toolName: "bash",
    args: { command: "git clone https://github.com/org/repo\ncd repo" },
    status: "complete",
  });
  assert.equal(bashRes.action, "Ran command");
  assert.equal(bashRes.detail, "git clone https://github.com/org/repo");
  assert.equal(bashRes.icon, "terminal");

  const readRes = formatToolCallDisplay({
    toolName: "read",
    args: { path: "/workspace/src/components/header.tsx" },
    status: "running",
  });
  assert.equal(readRes.label, "Reading file: components/header.tsx");
  assert.equal(readRes.icon, "file");

  const planRunning = formatToolCallDisplay({
    toolName: "update_plan",
    args: {
      steps: [
        { title: "Inspect", status: "completed" },
        { title: "Build", status: "in_progress" },
        { title: "Verify", status: "pending" },
      ],
    },
    status: "running",
  });
  assert.equal(planRunning.label, "Updating task plan: 1/3 completed");
  assert.equal(planRunning.icon, "file-edit");

  const planComplete = formatToolCallDisplay({
    toolName: "update_plan",
    args: {
      steps: [
        { title: "Inspect", status: "completed" },
        { title: "Skip old", status: "skipped" },
      ],
    },
    status: "complete",
  });
  assert.equal(planComplete.label, "Updated task plan: 2/2 completed");

  const planCleared = formatToolCallDisplay({
    toolName: "update_plan",
    args: { steps: [] },
    status: "complete",
  });
  assert.equal(planCleared.label, "Updated task plan: cleared");
});

test("formatToolCallDisplay handles Orren Platform MCP tools and entity name resolution", async () => {
  const { formatToolCallDisplay } = await import(
    pathToFileURL(webDistEsm).href
  );

  // Resolves agent name from client context while running (even when args only has agentId)
  const runningModify = formatToolCallDisplay({
    toolName: "agents_write",
    args: {
      action: "update_agent",
      agentId: "k579abc123456789012345678",
      computerToolEnabled: true,
    },
    status: "running",
    agentNamesById: {
      k579abc123456789012345678: "Blogger",
    },
  });
  assert.equal(runningModify.label, "Modifying agent: Blogger");
  assert.equal(runningModify.icon, "bot");

  // Resolves agent name from result JSON when complete and not in client context
  const completeModify = formatToolCallDisplay({
    toolName: "agents_write",
    args: {
      action: "update_agent",
      agentId: "k579abc123456789012345678",
    },
    result: JSON.stringify({ agent: { _id: "k579abc123456789012345678", name: "Blogger" } }),
    status: "complete",
  });
  assert.equal(completeModify.label, "Modified agent: Blogger");

  // Omits opaque raw Convex ID cleanly when no human name is available
  const noName = formatToolCallDisplay({
    toolName: "agents_write",
    args: {
      action: "update_agent",
      agentId: "k579abc123456789012345678",
    },
    status: "error",
  });
  assert.equal(noName.label, "Failed modifying agent");

  // Denied approval tense
  const deniedPublish = formatToolCallDisplay({
    toolName: "releases_write",
    args: {
      action: "publish_version",
      agentId: "ag_1",
      versionNumber: 4,
      environmentSlug: "production",
    },
    agentNamesById: { ag_1: "Blogger" },
    status: "denied",
  });
  assert.equal(
    deniedPublish.label,
    "Denied publishing agent: Blogger v4 to production"
  );

  // Other Orren Platform tools
  assert.equal(
    formatToolCallDisplay({
      toolName: "workspace_read",
      args: { action: "list_computer_types" },
      status: "complete",
    }).label,
    "Listed computer tiers"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp_servers_write",
      args: { action: "create_cli_bundle", name: "Orren App Source" },
      status: "complete",
    }).label,
    "Created CLI bundle: Orren App Source"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp__orren__agents_write",
      args: { action: "create_agent", name: "Support Bot" },
      status: "complete",
    }).label,
    "Created agent: Support Bot"
  );
});

test("formatToolCallDisplay formats external MCP tools in Title Case with server context", async () => {
  const { formatToolCallDisplay, humanizeMcpToolName } = await import(
    pathToFileURL(webDistEsm).href
  );

  assert.equal(humanizeMcpToolName("create_pull_request"), "Create Pull Request");
  assert.equal(humanizeMcpToolName("getApiUrl"), "Get API URL");
  assert.equal(humanizeMcpToolName("GMAIL_SEND_EMAIL", "Gmail"), "Send Email");

  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp__github__create_pull_request",
      mcpServerName: "GitHub",
      status: "running",
    }).label,
    "Calling Create Pull Request · GitHub"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp__github__create_pull_request",
      mcpServerName: "GitHub",
      status: "complete",
    }).label,
    "Called Create Pull Request · GitHub"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp__github__create_pull_request",
      mcpServerName: "GitHub",
      status: "error",
    }).label,
    "Failed calling Create Pull Request · GitHub"
  );
  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp__gmail__GMAIL_SEND_EMAIL",
      mcpServerName: "Gmail",
      status: "complete",
    }).label,
    "Called Send Email · Gmail"
  );

  // Third-party MCP tool named `read` must NOT be misclassified as built-in file read
  assert.equal(
    formatToolCallDisplay({
      toolName: "mcp__custom_crm__read",
      mcpServerName: "Custom CRM",
      status: "complete",
    }).label,
    "Called Read · Custom CRM"
  );

  // Dot-namespaced tools (e.g. preview samples)
  assert.equal(
    formatToolCallDisplay({
      toolName: "analytics.query_revenue_metrics",
      status: "complete",
    }).label,
    "Called Query Revenue Metrics · Analytics"
  );

  // Custom formatter override
  const overridden = formatToolCallDisplay(
    { toolName: "custom_internal_tool", status: "running" },
    (_ctx, def) => ({
      ...def,
      action: "Syncing catalog",
      label: "Syncing catalog",
    })
  );
  assert.equal(overridden.label, "Syncing catalog");
});

test("tool call group duration & summary helpers format live and settled states accurately", async () => {
  const {
    OrrenToolCallGroup,
    formatToolWorkDuration,
    computeToolGroupDurationMs,
    formatToolGroupSummary,
  } = await import(pathToFileURL(webDistEsm).href);

  assert.equal(typeof OrrenToolCallGroup, "function");

  assert.equal(formatToolWorkDuration(0), "");
  assert.equal(formatToolWorkDuration(420), "<1s");
  assert.equal(formatToolWorkDuration(18_400), "18s");
  assert.equal(formatToolWorkDuration(60_000), "1m");
  assert.equal(formatToolWorkDuration(84_000), "1m 24s");
  assert.equal(formatToolWorkDuration(3_900_000), "1h 5m");

  // Wall-clock span across persisted steps (including inter-tool thinking time)
  const persistedSpan = computeToolGroupDurationMs([
    { createdAt: 10_000, durationMs: 2_000, done: true }, // started ~8000
    { createdAt: 26_000, durationMs: 1_500, done: true }, // finished 26000
  ]);
  assert.equal(persistedSpan, 18_000);

  // Live running elapsed timer from earliest startedAt to nowMs
  const liveElapsed = computeToolGroupDurationMs(
    [
      { startedAt: 1_000, finishedAt: 4_000, durationMs: 3_000, done: true },
      { startedAt: 5_000, done: false },
    ],
    13_000
  );
  assert.equal(liveElapsed, 12_000);

  // Synthetic / preview fallback to sum of durationMs when createdAt is absent
  const syntheticSpan = computeToolGroupDurationMs([
    { durationMs: 1_200, done: true },
    { durationMs: 2_800, done: true },
  ]);
  assert.equal(syntheticSpan, 4_000);

  assert.equal(
    formatToolGroupSummary({ count: 12, durationMs: 18_000 }),
    "Worked for 18s (12 tools)"
  );
  assert.equal(
    formatToolGroupSummary({ count: 1, durationMs: 650 }),
    "Worked for <1s (1 tool)"
  );
  assert.equal(
    formatToolGroupSummary({ count: 5, durationMs: 84_000, errorCount: 1 }),
    "Worked for 1m 24s (5 tools · 1 failed)"
  );
  assert.equal(
    formatToolGroupSummary({ count: 3, durationMs: 0, errorCount: 0 }),
    "Used 3 tools"
  );
});
