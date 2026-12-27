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

function normalizeSseChunk(
  chunk: string,
  state: { pendingCr: boolean }
): string {
  let text = chunk;
  if (state.pendingCr) {
    state.pendingCr = false;
    if (text.startsWith("\n")) {
      text = text.slice(1);
    }
  }
  if (text.endsWith("\r")) {
    state.pendingCr = true;
    text = text.slice(0, -1) + "\n";
  }
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/**
 * Creates a stateful, zero-DOM SSE frame parser suitable for Fetch streams,
 * XMLHttpRequest progressive chunks, and Node streams.
 */
export function createSseFrameParser(): OrrenSseParser {
  let buffer = "";
  const crState = { pendingCr: false };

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
      buffer += normalizeSseChunk(chunk, crState);
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      emitBlocks(blocks, onFrame);
    },
    flush(onFrame: (frame: OrrenSseFrame) => void) {
      crState.pendingCr = false;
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
      crState.pendingCr = false;
    },
  };
}

/**
 * Convenience helper that parses JSON events from an incremental SSE chunk
 * using a caller-owned `{ value: string; pendingCr?: boolean }` buffer ref.
 */
export function parseSseJsonChunk<TEvent = Record<string, unknown>>(
  chunk: string,
  bufferRef: { value: string; pendingCr?: boolean },
  onEvent: (event: TEvent) => void
): void {
  if (!chunk) return;
  const crState = { pendingCr: Boolean(bufferRef.pendingCr) };
  bufferRef.value += normalizeSseChunk(chunk, crState);
  bufferRef.pendingCr = crState.pendingCr;
  const blocks = bufferRef.value.split("\n\n");
  bufferRef.value = blocks.pop() ?? "";

  for (const block of blocks) {
    const frame = parseRawSseBlock(block);
    if (!frame) continue;
    const raw = frame.data.trim();
    if (!raw || raw === "[DONE]") continue;
    let parsed: TEvent;
    try {
      parsed = JSON.parse(raw) as TEvent;
    } catch {
      // Ignore malformed JSON frames
      continue;
    }
    onEvent(parsed);
  }
}

/**
 * Flushes any trailing SSE JSON frame buffered without a terminating `\n\n` at stream EOF.
 */
export function flushSseJsonBuffer<TEvent = Record<string, unknown>>(
  bufferRef: { value: string; pendingCr?: boolean },
  onEvent: (event: TEvent) => void
): void {
  const trailing = bufferRef.value.trim();
  bufferRef.value = "";
  bufferRef.pendingCr = false;
  if (!trailing) return;
  const frame = parseRawSseBlock(trailing);
  if (!frame) return;
  const raw = frame.data.trim();
  if (!raw || raw === "[DONE]") return;
  let parsed: TEvent;
  try {
    parsed = JSON.parse(raw) as TEvent;
  } catch {
    // Ignore malformed trailing JSON frame
    return;
  }
  onEvent(parsed);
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
 * Decodes a JWT payload object without relying on DOM `atob`.
 * Returns `null` for opaque or malformed tokens.
 */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const jsonStr = decodeBase64Utf8(padded);
    if (!jsonStr) return null;
    const payload = JSON.parse(jsonStr);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return null;
    }
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Decodes a JWT `exp` claim (in epoch ms) without relying on DOM `atob`.
 * Returns `null` for opaque or malformed tokens.
 */
export function decodeJwtExpiryMs(token: string): number | null {
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
    return payload.exp * 1000;
  }
  return null;
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64PureJs(base64: string): string | null {
  const clean = base64.replace(/[\r\n\s]/g, "").replace(/=+$/, "");
  const bytes: number[] = [];
  let buffer = 0;
  let bitsCollected = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const val = BASE64_ALPHABET.indexOf(clean[i]!);
    if (val === -1) return null;
    buffer = (buffer << 6) | val;
    bitsCollected += 6;
    if (bitsCollected >= 8) {
      bitsCollected -= 8;
      bytes.push((buffer >> bitsCollected) & 0xff);
    }
  }

  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8", { fatal: false }).decode(
      new Uint8Array(bytes)
    );
  }

  // Fallback UTF-8 decoding for minimal JS runtimes (e.g. Hermes without TextDecoder)
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i++]!;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++]!;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      out += String.fromCharCode(
        ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f)
      );
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      const b3 = bytes[i++]!;
      const cp =
        ((b0 & 0x07) << 18) |
        ((b1 & 0x3f) << 12) |
        ((b2 & 0x3f) << 6) |
        (b3 & 0x3f);
      out += String.fromCodePoint(cp);
    }
  }
  return out;
}

function decodeBase64Utf8(base64: string): string | null {
  const g = globalThis as { atob?: (data: string) => string };
  if (typeof g.atob === "function") {
    return g.atob(base64);
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(base64, "base64").toString("utf8");
  }
  return decodeBase64PureJs(base64);
}
