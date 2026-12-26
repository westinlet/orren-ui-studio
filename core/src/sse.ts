import type { OrrenSseFrame, OrrenWsFrame } from "./protocol-types";

export interface OrrenSseParser {
  /** Feed an incremental UTF-8 string chunk and emit parsed SSE frames. */
  feed: (chunk: string, onFrame: (frame: OrrenSseFrame) => void) => void;
  /** Flush any trailing buffered frame at stream EOF. */
  flush: (onFrame: (frame: OrrenSseFrame) => void) => void;
  /** Reset the internal buffer. */
  reset: () => void;
}

function parseRawSseBlock(block: string): OrrenSseFrame | null {
  const lines = block.split("\n");
  const dataLines: string[] = [];
  let event: string | undefined;
  let id: string | undefined;
  let retry: number | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(":")) continue;

    const colonIdx = line.indexOf(":");
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }

    if (field === "data") {
      dataLines.push(value);
    } else if (field === "event") {
      event = value;
    } else if (field === "id") {
      id = value;
    } else if (field === "retry") {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        retry = parsed;
      }
    }
  }

  if (dataLines.length === 0) return null;
  return { event, id, retry, data: dataLines.join("\n") };
}

/**
 * Creates a stateful, zero-DOM SSE frame parser suitable for Fetch streams,
 * XMLHttpRequest progressive chunks, and Node streams.
 */
export function createSseFrameParser(): OrrenSseParser {
  let buffer = "";

  const emitBlocks = (
    blocks: string[],
    onFrame: (frame: OrrenSseFrame) => void
  ) => {
    for (const block of blocks) {
      const frame = parseRawSseBlock(block);
      if (frame) onFrame(frame);
    }
  };

  return {
    feed(chunk: string, onFrame: (frame: OrrenSseFrame) => void) {
      if (!chunk) return;
      buffer = (buffer + chunk).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      emitBlocks(blocks, onFrame);
    },
    flush(onFrame: (frame: OrrenSseFrame) => void) {
      if (!buffer.trim()) {
        buffer = "";
        return;
      }
      const trailing = buffer;
      buffer = "";
      const frame = parseRawSseBlock(trailing);
      if (frame) onFrame(frame);
    },
    reset() {
      buffer = "";
    },
  };
}

/**
 * Convenience helper that parses JSON events from an incremental SSE chunk
 * using a caller-owned `{ value: string }` buffer ref.
 */
export function parseSseJsonChunk<TEvent = Record<string, unknown>>(
  chunk: string,
  bufferRef: { value: string },
  onEvent: (event: TEvent) => void
): void {
  bufferRef.value = (bufferRef.value + chunk)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const blocks = bufferRef.value.split("\n\n");
  bufferRef.value = blocks.pop() ?? "";

  for (const block of blocks) {
    const frame = parseRawSseBlock(block);
    if (!frame) continue;
    const raw = frame.data.trim();
    if (!raw || raw === "[DONE]") continue;
    try {
      onEvent(JSON.parse(raw) as TEvent);
    } catch {
      // Ignore malformed JSON frames
    }
  }
}

/**
 * Flushes any trailing SSE JSON frame buffered without a terminating `\n\n` at stream EOF.
 */
export function flushSseJsonBuffer<TEvent = Record<string, unknown>>(
  bufferRef: { value: string },
  onEvent: (event: TEvent) => void
): void {
  const trailing = bufferRef.value.trim();
  bufferRef.value = "";
  if (!trailing) return;
  const frame = parseRawSseBlock(trailing);
  if (!frame) return;
  const raw = frame.data.trim();
  if (!raw || raw === "[DONE]") return;
  try {
    onEvent(JSON.parse(raw) as TEvent);
  } catch {
    // Ignore malformed trailing JSON frame
  }
}

/**
 * Parses a JSON WebSocket text frame into a normalized `OrrenWsFrame`.
 */
export function parseWsFrame(raw: string): OrrenWsFrame | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const type = typeof parsed.type === "string" ? parsed.type : "message";
    return { type, payload: parsed, raw: trimmed };
  } catch {
    return null;
  }
}

/**
 * Decodes a JWT `exp` claim (in epoch ms) without relying on DOM `atob`.
 * Returns `null` for opaque or malformed tokens.
 */
export function decodeJwtExpiryMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const jsonStr = decodeBase64Utf8(padded);
    if (!jsonStr) return null;
    const payload = JSON.parse(jsonStr) as { exp?: unknown };
    if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
  } catch {
    // Opaque or malformed token
  }
  return null;
}

function decodeBase64Utf8(base64: string): string | null {
  const g = globalThis as { atob?: (data: string) => string };
  if (typeof g.atob === "function") {
    return g.atob(base64);
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(base64, "base64").toString("utf8");
  }
  return null;
}
