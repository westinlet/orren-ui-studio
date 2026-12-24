import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const coreDistEsm = path.join(rootDir, "core", "dist", "index.mjs");

test("@westinlet/orren-core isSafeExternalUrl enforces strict protocol allowlist", async () => {
  const { isSafeExternalUrl } = await import(pathToFileURL(coreDistEsm).href);

  assert.equal(isSafeExternalUrl("https://orren.so/docs"), true);
  assert.equal(isSafeExternalUrl("http://localhost:3000/callback"), true);
  assert.equal(isSafeExternalUrl("mailto:support@orren.so"), true);

  assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
  assert.equal(isSafeExternalUrl("JAVASCRIPT:alert(1)"), false);
  assert.equal(isSafeExternalUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeExternalUrl("vbscript:msgbox(1)"), false);
  assert.equal(isSafeExternalUrl("file:///etc/passwd"), false);
  assert.equal(isSafeExternalUrl("tel:+15551234567"), false);
  assert.equal(isSafeExternalUrl("//evil.example/oauth"), false);
  assert.equal(isSafeExternalUrl("https://user:pass@evil.example/"), false);
  assert.equal(isSafeExternalUrl("https://orren.so/\x00bad"), false);
  assert.equal(isSafeExternalUrl(""), false);
});

test("@westinlet/orren-core SSE and WebSocket parsers handle chunked frames cleanly", async () => {
  const { createSseFrameParser, parseSseJsonChunk, parseWsFrame } = await import(
    pathToFileURL(coreDistEsm).href
  );

  const parser = createSseFrameParser();
  const frames = [];
  parser.feed("event: delta\nid: 1\ndata: {\"type\":\"text_delta\",", (f) =>
    frames.push(f)
  );
  assert.equal(frames.length, 0);
  parser.feed("\"delta\":\"hi\"}\n\n: keepalive\n\ndata: [DONE]\n\n", (f) =>
    frames.push(f)
  );
  assert.equal(frames.length, 2);
  assert.equal(frames[0].event, "delta");
  assert.equal(frames[0].id, "1");
  assert.equal(frames[0].data, '{"type":"text_delta","delta":"hi"}');
  assert.equal(frames[1].data, "[DONE]");

  const events = [];
  const buf = { value: "" };
  parseSseJsonChunk(
    'data: {"type":"text_delta","delta":"hello"}\r\n\r\ndata: [DONE]\r\n\r\n',
    buf,
    (e) => events.push(e)
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].delta, "hello");

  const ws = parseWsFrame('{"type":"frame","seq":4}');
  assert.equal(ws?.type, "frame");
  assert.equal(ws?.payload?.seq, 4);
  assert.equal(parseWsFrame("not json"), null);
});

test("@westinlet/orren-core headless stream reducer tracks text, reasoning, and tool timings", async () => {
  const { createInitialHeadlessRunState, reduceHeadlessStreamEvent } =
    await import(pathToFileURL(coreDistEsm).href);

  let state = createInitialHeadlessRunState();
  state = reduceHeadlessStreamEvent(state, { type: "run_started", runId: "r1" }, 1000);
  state = reduceHeadlessStreamEvent(state, { type: "thinking_delta", delta: "Plan..." }, 1010);
  state = reduceHeadlessStreamEvent(
    state,
    { type: "tool_start", toolCallId: "t1", toolName: "web_search", args: { query: "orren" } },
    1020
  );
  state = reduceHeadlessStreamEvent(
    state,
    { type: "tool_end", toolCallId: "t1", result: "ok" },
    1520
  );
  state = reduceHeadlessStreamEvent(state, { type: "text_delta", delta: "Done!" }, 1600);
  state = reduceHeadlessStreamEvent(
    state,
    { type: "done", usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } },
    1650
  );

  assert.equal(state.isStreaming, false);
  assert.equal(state.runId, "r1");
  assert.equal(state.reasoning, "Plan...");
  assert.equal(state.text, "Done!");
  assert.equal(state.toolCalls.length, 1);
  assert.equal(state.toolCalls[0].done, true);
  assert.equal(state.toolCalls[0].durationMs, 500);
  assert.equal(state.usage?.totalTokens, 15);
});
