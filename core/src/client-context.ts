export type OrrenCoreCustomContext = string | Record<string, unknown>;

export interface OrrenDeclarativeContextEntry {
  id: string;
  label?: string;
  content: OrrenCoreCustomContext;
}

export interface OrrenDeclarativeContextStore {
  upsert: (entry: OrrenDeclarativeContextEntry) => void;
  remove: (id: string) => void;
  snapshot: () => OrrenDeclarativeContextEntry[];
  clear: () => void;
}

export function createDeclarativeContextStore(): OrrenDeclarativeContextStore {
  const entries = new Map<string, OrrenDeclarativeContextEntry>();
  return {
    upsert(entry) {
      entries.set(entry.id, entry);
    },
    remove(id) {
      entries.delete(id);
    },
    snapshot() {
      return Array.from(entries.values());
    },
    clear() {
      entries.clear();
    },
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function sortJsonValue(value: unknown, depth: number): unknown {
  if (depth > 32) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sortJsonValue(item, depth + 1));
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const next = value[key];
      if (next !== undefined) {
        out[key] = sortJsonValue(next, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function canonicalStringifyContext(value: Record<string, unknown>): string {
  return JSON.stringify(sortJsonValue(value, 0));
}

export function extractContextTextFromTree(
  node: unknown,
  maxDepth = 32
): string {
  if (maxDepth <= 0 || node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string") {
    return node;
  }
  if (typeof node === "number") {
    return Number.isFinite(node) ? String(node) : "";
  }
  if (Array.isArray(node)) {
    return node
      .map((child) => extractContextTextFromTree(child, maxDepth - 1))
      .join("");
  }
  if (typeof node === "object" && "props" in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    if (props && "children" in props) {
      return extractContextTextFromTree(props.children, maxDepth - 1);
    }
  }
  return "";
}

function isNonEmptyContext(content: OrrenCoreCustomContext | null | undefined): content is OrrenCoreCustomContext {
  if (content === null || content === undefined) return false;
  if (typeof content === "string") return content.trim().length > 0;
  return isPlainRecord(content) && Object.keys(content).length > 0;
}

function serializeContextBlock(
  content: OrrenCoreCustomContext,
  label?: string
): string {
  const body =
    typeof content === "string"
      ? content.trim()
      : canonicalStringifyContext(content);
  const trimmedLabel = label?.trim();
  return trimmedLabel ? `## ${trimmedLabel}\n${body}` : body;
}

export function buildDeclarativeContextPayload(params: {
  children?: unknown;
  value?: Record<string, unknown> | null;
}): OrrenCoreCustomContext | null {
  const text = extractContextTextFromTree(params.children).trim();
  const hasValue =
    isPlainRecord(params.value) && Object.keys(params.value).length > 0;
  if (text && hasValue && params.value) {
    return `${text}\n\n${canonicalStringifyContext(params.value)}`;
  }
  if (hasValue && params.value) {
    return params.value;
  }
  return text.length > 0 ? text : null;
}

export function mergeDeclarativeClientContexts(
  base: OrrenCoreCustomContext | null | undefined,
  entries: readonly OrrenDeclarativeContextEntry[]
): OrrenCoreCustomContext | undefined {
  const validEntries = entries.filter((entry) =>
    isNonEmptyContext(entry.content)
  );
  const hasBase = isNonEmptyContext(base);

  if (validEntries.length === 0) {
    return hasBase ? base : undefined;
  }

  if (!hasBase && validEntries.length === 1) {
    const only = validEntries[0]!;
    if (!only.label?.trim()) {
      return typeof only.content === "string"
        ? only.content.trim()
        : only.content;
    }
  }

  const sections: string[] = [];
  if (hasBase) {
    sections.push(serializeContextBlock(base));
  }
  for (const entry of validEntries) {
    sections.push(serializeContextBlock(entry.content, entry.label));
  }
  return sections.join("\n\n");
}
