import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { DEFAULT_ORREN_EMBED_CONFIG, OrrenMessageItem } from "../ui-studio/dist/index.mjs";

// Resolve the same React peer as the SDK when nested in a host workspace.
const requirePeer = createRequire(new URL("../ui-studio/package.json", import.meta.url));
const { createElement } = requirePeer("react");
const { renderToStaticMarkup } = requirePeer("react-dom/server");

function renderTurn(liveTools, props = {}) {
  return renderToStaticMarkup(createElement(OrrenMessageItem, {
    role: "assistant",
    senderName: "Agent",
    isStreaming: true,
    reasoning: "Checking the result",
    layout: DEFAULT_ORREN_EMBED_CONFIG.layout,
    behavior: DEFAULT_ORREN_EMBED_CONFIG.behavior,
    liveTools,
    ...props,
  }));
}

const first = { toolCallId: "a", toolName: "lookup", args: {}, done: true, durationMs: 2000 };
const second = { toolCallId: "b", toolName: "fetch", args: {}, done: false };

test("a finished tool settles while reasoning continues without reply text", () => {
  const html = renderTurn([first]);
  assert.match(html, /Thinking…/);
  assert.match(html, /data-slot="tool-call-group" data-state="settled"/);
  assert.match(html, /Worked for 2s \(1 tool\)/);
  assert.doesNotMatch(html, /orren-tool-group-working/);
});

test("any unfinished call keeps its group live, even if a later call finished", () => {
  for (const calls of [[first, second], [second, first]]) {
    assert.match(renderTurn(calls), /data-slot="tool-call-group" data-state="working"/);
  }
  const failed = { ...second, done: true, isError: true, durationMs: 1000 };
  assert.match(renderTurn([first, failed]), /Worked for 3s \(2 tools · 1 failed\)/);
});

test("a stored tool without a live flag remains settled during streaming", () => {
  const stored = { ...first, done: undefined, result: "ok" };
  const html = renderTurn([], { tools: [stored] });
  assert.match(html, /Thinking…/);
  assert.match(html, /data-slot="tool-call-group" data-state="settled"/);
});

test("SDK message renderers cannot force a whole turn's activity onto a tool group", async () => {
  const { ESLint } = await import("eslint");
  const eslint = new ESLint();
  for (const sdk of ["ui-studio", "ui-studio-react-native"]) {
    const options = { filePath: sdk + "/src/components/primitives/orren-message-item.tsx" };
    const [bad] = await eslint.lintText("export const row = <OrrenToolCallGroup isActive={isStreaming} />", options);
    assert.ok(bad.messages.some((m) => m.ruleId === "no-restricted-syntax"));
    const [good] = await eslint.lintText("export const row = <OrrenToolCallGroup tools={calls} />", options);
    assert.deepEqual(good.messages, []);
  }
});
