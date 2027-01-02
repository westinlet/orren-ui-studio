import {
  collectSessionDatabaseTables,
  parseArtifactToolResult,
  type OrrenDatabaseToolCallLike,
  type OrrenSessionDatabaseTable,
} from "@westinlet/orren-core";
import type {
  OrrenArtifactSummary,
  OrrenDatabaseScope,
  OrrenDatabaseSummary,
  OrrenDatabaseTableSummary,
  OrrenLiveToolCall,
  OrrenStep,
} from "../types";

export type ArtifactPickerScope = "session" | "all";

export interface PickerDatabaseTableItem {
  key: string;
  databaseId: string;
  databaseName: string;
  databaseScope?: OrrenDatabaseScope;
  tableId: string | null;
  tableName: string;
  tableSlug?: string;
  rowCountEstimate?: number;
  schemaVersion?: number;
  sessionSubtitle?: string;
  inSession: boolean;
  wasModifiedInSession: boolean;
  updatedAt?: number;
}

export interface ArtifactPickerPartition {
  pages: OrrenArtifactSummary[];
  tables: PickerDatabaseTableItem[];
  images: OrrenArtifactSummary[];
  shared: OrrenArtifactSummary[];
  sessionTotalCount: number;
  allTotalCount: number;
}

function collectImageArtifactIdsFromResult(
  toolName: string | undefined,
  result: string | undefined,
  out: Set<string>
): void {
  if (toolName !== "generate_image" || typeof result !== "string") return;
  const trimmed = result.trim();
  if (!trimmed.startsWith("{")) return;
  try {
    const parsed = JSON.parse(trimmed) as {
      type?: unknown;
      images?: Array<{ artifactId?: unknown }>;
    };
    if (
      parsed.type !== "orren_generated_images" ||
      !Array.isArray(parsed.images)
    ) {
      return;
    }
    for (const img of parsed.images) {
      if (img && typeof img.artifactId === "string" && img.artifactId.trim()) {
        out.add(img.artifactId.trim());
      }
    }
  } catch {
    // Ignore non-JSON tool output.
  }
}

function collectToolArtifactIds(
  toolName: string | undefined,
  args: string | Record<string, unknown> | undefined,
  result: string | undefined,
  out: Set<string>
): void {
  const parsed = parseArtifactToolResult(result, toolName, args);
  if (parsed?.artifactId) {
    out.add(parsed.artifactId);
  }
  collectImageArtifactIdsFromResult(toolName, result, out);
}

/**
 * Collects every artifact ID referenced in the active chat session's tool steps,
 * live tool calls, or currently open artifact panel.
 */
export function collectSessionReferencedArtifactIds(params: {
  steps?: readonly OrrenStep[];
  liveTools?: readonly OrrenLiveToolCall[];
  activeArtifactId?: string | null;
}): Set<string> {
  const out = new Set<string>();
  if (params.activeArtifactId && params.activeArtifactId.trim()) {
    out.add(params.activeArtifactId.trim());
  }
  if (Array.isArray(params.steps)) {
    for (const step of params.steps) {
      if (step.kind !== "tool_call") continue;
      collectToolArtifactIds(
        step.toolName,
        step.toolArgs,
        step.toolResult,
        out
      );
    }
  }
  if (Array.isArray(params.liveTools)) {
    for (const tool of params.liveTools) {
      collectToolArtifactIds(tool.toolName, tool.args, tool.result, out);
    }
  }
  return out;
}

/**
 * Collects every database table touched in the active chat session's tool steps,
 * live tool calls, or currently open database panel.
 */
export function collectSessionReferencedDatabaseTables(params: {
  steps?: readonly OrrenStep[];
  liveTools?: readonly OrrenLiveToolCall[];
  activeDatabaseId?: string | null;
  activeTableId?: string | null;
}): OrrenSessionDatabaseTable[] {
  const tools: OrrenDatabaseToolCallLike[] = [];
  if (Array.isArray(params.steps)) {
    for (const step of params.steps) {
      if (step.kind !== "tool_call") continue;
      tools.push({
        toolCallId: step.toolCallId ?? step._id,
        toolName: step.toolName,
        args: step.toolArgs,
        result: step.toolResult,
        isError: step.isError ?? step.toolIsError,
        createdAt: step.createdAt,
      });
    }
  }
  if (Array.isArray(params.liveTools)) {
    for (const tool of params.liveTools) {
      tools.push({
        toolCallId: tool.toolCallId,
        toolName: tool.toolName,
        args: tool.args,
        result: tool.result,
        isError: tool.isError,
        createdAt: tool.startedAt,
        finishedAt: tool.finishedAt,
      });
    }
  }
  return collectSessionDatabaseTables(tools, {
    activeDatabaseId: params.activeDatabaseId,
    activeTableId: params.activeTableId,
  });
}

export function formatDatabaseRowCount(
  rowCount: number | null | undefined
): string | null {
  if (typeof rowCount !== "number" || !Number.isFinite(rowCount) || rowCount < 0) {
    return null;
  }
  const n = Math.floor(rowCount);
  return n === 1 ? "1 row" : `${n.toLocaleString("en-US")} rows`;
}

export function isArtifactInSession(
  artifact: OrrenArtifactSummary,
  activeSessionId: string | null,
  referencedIds: ReadonlySet<string>
): boolean {
  if (referencedIds.has(artifact._id)) return true;
  if (activeSessionId && artifact.sourceSessionId === activeSessionId) {
    return true;
  }
  return false;
}

export function formatArtifactFolder(path: string | null | undefined): string {
  if (!path) return "Root";
  const normalized = path.replace(/^\/+|\/+$/g, "");
  if (!normalized) return "Root";
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 1) return "Root";
  return parts.slice(0, -1).join(" / ");
}

export function formatRelativeArtifactTime(
  updatedAt: number | null | undefined,
  nowMs: number = Date.now()
): string {
  if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "Yesterday";
  if (diffDay < 7) return `${diffDay}d ago`;
  const d = new Date(updatedAt);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${months[d.getMonth()] ?? ""} ${d.getDate()}`.trim();
}

export function formatArtifactImageDims(
  artifact: OrrenArtifactSummary
): string | null {
  if (
    typeof artifact.width === "number" &&
    typeof artifact.height === "number" &&
    artifact.width > 0 &&
    artifact.height > 0
  ) {
    return `${artifact.width}×${artifact.height}`;
  }
  if (artifact.aspectRatio && artifact.aspectRatio.trim()) {
    return artifact.aspectRatio.trim();
  }
  return null;
}

function matchesSearchQuery(
  artifact: OrrenArtifactSummary,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const hay = [
    artifact.title,
    artifact.path,
    artifact.type,
    artifact.snippet,
    artifact.imagePrompt,
    artifact.ownerName,
    Array.isArray(artifact.tags) ? artifact.tags.join(" ") : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(normalizedQuery);
}

function matchesTableSearchQuery(
  item: PickerDatabaseTableItem,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const hay = [
    item.tableName,
    item.tableSlug,
    item.databaseName,
    item.databaseScope,
    item.sessionSubtitle,
    "table database",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(normalizedQuery);
}

function maxTimestamp(a?: number, b?: number): number | undefined {
  const va = typeof a === "number" && Number.isFinite(a) ? a : undefined;
  const vb = typeof b === "number" && Number.isFinite(b) ? b : undefined;
  if (va === undefined) return vb;
  if (vb === undefined) return va;
  return Math.max(va, vb);
}

function mergeDatabaseTablesForPicker(
  databases: readonly OrrenDatabaseSummary[],
  sessionTables: readonly OrrenSessionDatabaseTable[]
): {
  allMerged: PickerDatabaseTableItem[];
  dbsWithConcreteTables: Set<string>;
} {
  const dbById = new Map<string, OrrenDatabaseSummary>();
  const wsByRef = new Map<
    string,
    { db: OrrenDatabaseSummary; table: OrrenDatabaseTableSummary }
  >();
  for (const db of databases) {
    if (!db?._id) continue;
    dbById.set(db._id, db);
    for (const table of db.tables ?? []) {
      if (!table?._id) continue;
      wsByRef.set(`${db._id}\0${table._id}`, { db, table });
      if (table.slug) {
        wsByRef.set(`${db._id}\0${table.slug}`, { db, table });
      }
    }
  }

  const byKey = new Map<string, PickerDatabaseTableItem>();
  const matchedWsKeys = new Set<string>();
  const dbsWithConcreteTables = new Set<string>();

  for (const st of sessionTables) {
    const db = dbById.get(st.databaseId);
    const wsMatch =
      (st.tableId ? wsByRef.get(`${st.databaseId}\0${st.tableId}`) : undefined) ??
      (st.tableSlug ? wsByRef.get(`${st.databaseId}\0${st.tableSlug}`) : undefined);
    if (wsMatch) {
      const canonicalKey = `${wsMatch.db._id}\0${wsMatch.table._id}`;
      matchedWsKeys.add(canonicalKey);
      dbsWithConcreteTables.add(wsMatch.db._id);
      if (byKey.has(canonicalKey)) continue;
      byKey.set(canonicalKey, {
        key: canonicalKey,
        databaseId: wsMatch.db._id,
        databaseName: wsMatch.db.name || st.databaseName || "Database",
        databaseScope: wsMatch.db.scope,
        tableId: wsMatch.table._id,
        tableName: wsMatch.table.name || st.tableName || wsMatch.table.slug || "Table",
        tableSlug: wsMatch.table.slug || st.tableSlug,
        rowCountEstimate: wsMatch.table.rowCountEstimate,
        schemaVersion: wsMatch.table.schemaVersion,
        sessionSubtitle: st.subtitle || undefined,
        inSession: true,
        wasModifiedInSession: st.wasModified,
        updatedAt: maxTimestamp(wsMatch.table.updatedAt, st.lastTouchedAt),
      });
      continue;
    }

    const key = st.tableId ? `${st.databaseId}\0${st.tableId}` : `${st.databaseId}\0`;
    if (byKey.has(key)) continue;
    if (st.tableId) dbsWithConcreteTables.add(st.databaseId);
    const dbName = st.databaseName || db?.name || "Database";
    byKey.set(key, {
      key,
      databaseId: st.databaseId,
      databaseName: dbName,
      databaseScope: db?.scope,
      tableId: st.tableId ?? null,
      tableName: st.tableName || st.tableSlug || (st.tableId ? "Table" : dbName),
      tableSlug: st.tableSlug,
      sessionSubtitle: st.subtitle || undefined,
      inSession: true,
      wasModifiedInSession: st.wasModified,
      updatedAt: st.lastTouchedAt ?? db?.updatedAt,
    });
  }

  for (const db of databases) {
    if (!db?._id) continue;
    for (const table of db.tables ?? []) {
      if (!table?._id) continue;
      const canonicalKey = `${db._id}\0${table._id}`;
      dbsWithConcreteTables.add(db._id);
      if (matchedWsKeys.has(canonicalKey) || byKey.has(canonicalKey)) continue;
      byKey.set(canonicalKey, {
        key: canonicalKey,
        databaseId: db._id,
        databaseName: db.name || "Database",
        databaseScope: db.scope,
        tableId: table._id,
        tableName: table.name || table.slug || "Table",
        tableSlug: table.slug,
        rowCountEstimate: table.rowCountEstimate,
        schemaVersion: table.schemaVersion,
        inSession: false,
        wasModifiedInSession: false,
        updatedAt: table.updatedAt ?? db.updatedAt,
      });
    }
  }

  return { allMerged: [...byKey.values()], dbsWithConcreteTables };
}

function sortByUpdatedDesc(
  a: { updatedAt?: number | null },
  b: { updatedAt?: number | null }
): number {
  const ta = typeof a.updatedAt === "number" ? a.updatedAt : 0;
  const tb = typeof b.updatedAt === "number" ? b.updatedAt : 0;
  return tb - ta;
}

/**
 * Partitions personal artifacts, shared artifacts, and structured database tables into
 * Split-Shelf buckets (Pages, Tables, Images, Shared) according to the active scope
 * ("session" | "all") and search query.
 */
export function partitionArtifactsForPicker(params: {
  artifacts: readonly OrrenArtifactSummary[];
  shared: readonly OrrenArtifactSummary[];
  databases?: readonly OrrenDatabaseSummary[];
  sessionTables?: readonly OrrenSessionDatabaseTable[];
  allowArtifacts?: boolean;
  allowDatabases?: boolean;
  scope: ArtifactPickerScope;
  query: string;
  activeSessionId: string | null;
  referencedIds: ReadonlySet<string>;
}): ArtifactPickerPartition {
  const includeArtifacts = params.allowArtifacts !== false;
  const includeDatabases = params.allowDatabases !== false;
  const seenIds = new Set<string>();
  const personalDedup: OrrenArtifactSummary[] = [];
  const sharedDedup: OrrenArtifactSummary[] = [];

  if (includeArtifacts) {
    for (const item of params.artifacts) {
      if (!item || seenIds.has(item._id)) continue;
      seenIds.add(item._id);
      personalDedup.push(item);
    }
    for (const item of params.shared) {
      if (!item || seenIds.has(item._id)) continue;
      seenIds.add(item._id);
      sharedDedup.push(item);
    }
  }

  const { allMerged: mergedTables, dbsWithConcreteTables } = includeDatabases
    ? mergeDatabaseTablesForPicker(
        params.databases ?? [],
        params.sessionTables ?? []
      )
    : { allMerged: [], dbsWithConcreteTables: new Set<string>() };

  const allScopeTables = mergedTables.filter(
    (t) => t.tableId !== null || !dbsWithConcreteTables.has(t.databaseId)
  );
  const sessionScopeTables = mergedTables.filter((t) => t.inSession);

  let sessionTotalCount = sessionScopeTables.length;
  for (const item of personalDedup) {
    if (isArtifactInSession(item, params.activeSessionId, params.referencedIds)) {
      sessionTotalCount += 1;
    }
  }
  for (const item of sharedDedup) {
    if (isArtifactInSession(item, params.activeSessionId, params.referencedIds)) {
      sessionTotalCount += 1;
    }
  }

  const allTotalCount =
    personalDedup.length + sharedDedup.length + allScopeTables.length;
  const normalizedQuery = params.query.trim().toLowerCase();
  const inScope = (item: OrrenArtifactSummary) =>
    params.scope === "all" ||
    isArtifactInSession(item, params.activeSessionId, params.referencedIds);

  const pages: OrrenArtifactSummary[] = [];
  const images: OrrenArtifactSummary[] = [];
  const shared: OrrenArtifactSummary[] = [];

  for (const item of personalDedup) {
    if (!inScope(item) || !matchesSearchQuery(item, normalizedQuery)) continue;
    if (item.type === "image") {
      images.push(item);
    } else {
      pages.push(item);
    }
  }

  for (const item of sharedDedup) {
    if (!inScope(item) || !matchesSearchQuery(item, normalizedQuery)) continue;
    shared.push(item);
  }

  const scopedTables =
    params.scope === "all" ? allScopeTables : sessionScopeTables;
  const tables = scopedTables.filter((t) =>
    matchesTableSearchQuery(t, normalizedQuery)
  );

  pages.sort(sortByUpdatedDesc);
  tables.sort(sortByUpdatedDesc);
  images.sort(sortByUpdatedDesc);
  shared.sort(sortByUpdatedDesc);

  return {
    pages,
    tables,
    images,
    shared,
    sessionTotalCount,
    allTotalCount,
  };
}
