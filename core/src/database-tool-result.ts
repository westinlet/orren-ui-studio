export type OrrenDatabaseCardAction =
  | "database_created"
  | "table_created"
  | "table_altered"
  | "rows_changed"
  | "snapshot_restored"
  | "query"
  | "sql_query";

export interface OrrenDatabaseToolCallLike {
  toolCallId?: string;
  toolName?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  createdAt?: number;
  finishedAt?: number;
}

export interface OrrenDatabaseTableMeta {
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
}

export interface OrrenDatabaseMetadataIndex {
  databaseNames: Map<string, string>;
  tablesByKey: Map<string, OrrenDatabaseTableMeta>;
}

export interface OrrenDatabaseCardSummary {
  key: string;
  firstToolCallId: string;
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
  action: OrrenDatabaseCardAction;
  actions: OrrenDatabaseCardAction[];
  operationCount: number;
  rowsReturned?: number;
  subtitle: string;
}

const TOOL_TO_CARD_ACTION: Record<string, OrrenDatabaseCardAction> = {
  db_create_database: "database_created",
  db_create_table: "table_created",
  db_alter_table: "table_altered",
  db_insert_row: "rows_changed",
  db_update_row: "rows_changed",
  db_delete_row: "rows_changed",
  db_bulk_upsert: "rows_changed",
  db_bulk_update: "rows_changed",
  db_bulk_delete: "rows_changed",
  db_import_file: "rows_changed",
  db_restore_snapshot: "snapshot_restored",
  db_query: "query",
  db_sql_query: "sql_query",
  table_query: "sql_query",
  database_query: "sql_query",
};

const DATABASE_LEVEL_TOOLS = new Set([
  "db_create_database",
  "db_sql_query",
  "table_query",
  "database_query",
]);

const MUTATION_ACTION_ORDER: readonly OrrenDatabaseCardAction[] = [
  "table_created",
  "table_altered",
  "rows_changed",
  "snapshot_restored",
];

const ACTION_BASE_LABEL: Record<OrrenDatabaseCardAction, string> = {
  database_created: "Created database",
  table_created: "Created table",
  table_altered: "Updated schema",
  rows_changed: "Updated rows",
  snapshot_restored: "Restored snapshot",
  query: "Queried",
  sql_query: "SQL query",
};

export function isDatabaseCardToolName(toolName: string | undefined): boolean {
  return typeof toolName === "string" && toolName in TOOL_TO_CARD_ACTION;
}

export function normalizeDatabaseCardAction(
  action: string | undefined
): OrrenDatabaseCardAction | null {
  if (!action) return null;
  switch (action) {
    case "database_created":
    case "create_database":
      return "database_created";
    case "table_created":
    case "create_table":
      return "table_created";
    case "table_altered":
    case "alter_table":
      return "table_altered";
    case "rows_changed":
    case "insert_row":
    case "update_row":
    case "delete_row":
    case "bulk_upsert":
    case "bulk_update":
    case "bulk_delete":
    case "import_file":
      return "rows_changed";
    case "snapshot_restored":
    case "restore_snapshot":
      return "snapshot_restored";
    case "sql_query":
    case "table_query":
    case "database_query":
      return "sql_query";
    case "query":
      return "query";
    default:
      return null;
  }
}

export function formatDatabaseCardActionLabel(
  action: string | undefined,
  rowsReturned?: number
): string | null {
  const normalized = normalizeDatabaseCardAction(action);
  if (!normalized) return null;
  if (normalized === "sql_query" || normalized === "query") {
    const base = ACTION_BASE_LABEL[normalized];
    if (typeof rowsReturned === "number" && Number.isFinite(rowsReturned)) {
      const noun = rowsReturned === 1 ? "row" : "rows";
      return `${base} · ${rowsReturned} ${noun}`;
    }
    return base;
  }
  return ACTION_BASE_LABEL[normalized];
}

export function formatTurnDatabaseCardSubtitle(
  actions: readonly OrrenDatabaseCardAction[],
  rowsReturned?: number
): string {
  const counts = new Map<OrrenDatabaseCardAction, number>();
  for (const act of actions) {
    counts.set(act, (counts.get(act) ?? 0) + 1);
  }

  const tableMutations = MUTATION_ACTION_ORDER.filter((a) => counts.has(a));
  if (tableMutations.length === 1) {
    const only = tableMutations[0]!;
    const count = counts.get(only) ?? 1;
    const base = ACTION_BASE_LABEL[only];
    return count > 1 ? `${base} (${count}×)` : base;
  }
  if (tableMutations.length > 1) {
    return tableMutations.map((a) => ACTION_BASE_LABEL[a]).join(" · ");
  }

  if (counts.has("database_created")) {
    return ACTION_BASE_LABEL.database_created;
  }

  const lastQuery = [...actions]
    .reverse()
    .find((a) => a === "sql_query" || a === "query");
  if (lastQuery) {
    return formatDatabaseCardActionLabel(lastQuery, rowsReturned) ?? ACTION_BASE_LABEL[lastQuery];
  }

  return "";
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function nonNegativeInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : null;
}

function parseJsonObject(
  value?: string | Record<string, unknown>
): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object") {
    return Array.isArray(value) ? null : value;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function extractJsonStringField(raw: string, key: string): string | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`"${escapedKey}"\\s*:\\s*("(?:\\\\.|[^"\\\\])*")`);
  const match = pattern.exec(raw);
  if (!match?.[1]) return null;
  try {
    const decoded: unknown = JSON.parse(match[1]);
    return nonEmptyString(decoded);
  } catch {
    return null;
  }
}

function extractJsonNumberField(raw: string, key: string): number | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`"${escapedKey}"\\s*:\\s*(\\d+(?:\\.\\d+)?)`);
  const match = pattern.exec(raw);
  if (!match?.[1]) return null;
  return nonNegativeInteger(Number(match[1]));
}

function extractJsonBooleanField(raw: string, key: string): boolean | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`"${escapedKey}"\\s*:\\s*(true|false)`);
  const match = pattern.exec(raw);
  if (!match?.[1]) return null;
  return match[1] === "true";
}

function tableLookupKey(databaseId: string, tableRef: string): string {
  return `${databaseId}\0${tableRef}`;
}

export function createDatabaseMetadataIndex(): OrrenDatabaseMetadataIndex {
  return {
    databaseNames: new Map<string, string>(),
    tablesByKey: new Map<string, OrrenDatabaseTableMeta>(),
  };
}

function cloneDatabaseMetadataIndex(
  source?: OrrenDatabaseMetadataIndex
): OrrenDatabaseMetadataIndex {
  if (!source) return createDatabaseMetadataIndex();
  return {
    databaseNames: new Map(source.databaseNames),
    tablesByKey: new Map(source.tablesByKey),
  };
}

function recordTableMeta(
  index: OrrenDatabaseMetadataIndex,
  databaseId: string,
  meta: OrrenDatabaseTableMeta
): void {
  const refs = [meta.tableId, meta.tableSlug].filter((v): v is string => Boolean(v));
  if (refs.length === 0) return;

  let merged: OrrenDatabaseTableMeta = { ...meta };
  for (const ref of refs) {
    const prev = index.tablesByKey.get(tableLookupKey(databaseId, ref));
    if (prev) {
      merged = {
        tableId: merged.tableId ?? prev.tableId,
        tableName: merged.tableName ?? prev.tableName,
        tableSlug: merged.tableSlug ?? prev.tableSlug,
      };
    }
  }
  const allRefs = [merged.tableId, merged.tableSlug].filter(
    (v): v is string => Boolean(v)
  );
  for (const ref of allRefs) {
    index.tablesByKey.set(tableLookupKey(databaseId, ref), merged);
  }
}

function ingestToolMetadata(
  index: OrrenDatabaseMetadataIndex,
  tool: OrrenDatabaseToolCallLike
): void {
  if (tool.isError || !tool.result) return;
  const parsed = parseJsonObject(tool.result);
  const rawArgs = parseJsonObject(tool.args) ?? {};

  if (parsed) {
    // 1. db_list_databases
    if (Array.isArray(parsed.databases)) {
      for (const item of parsed.databases) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const dbId = nonEmptyString(rec._id) ?? nonEmptyString(rec.databaseId);
        const dbName = nonEmptyString(rec.name);
        if (dbId && dbName) index.databaseNames.set(dbId, dbName);
      }
    }

    // 2. db_describe_database (nested `database` + `tables` or flat fields)
    const nestedDb =
      parsed.database && typeof parsed.database === "object" && !Array.isArray(parsed.database)
        ? (parsed.database as Record<string, unknown>)
        : null;
    const dbId =
      nonEmptyString(nestedDb?._id) ??
      nonEmptyString(nestedDb?.databaseId) ??
      nonEmptyString(parsed.databaseId) ??
      nonEmptyString(rawArgs.databaseId);
    const dbName =
      nonEmptyString(nestedDb?.name) ??
      nonEmptyString(parsed.databaseName) ??
      (tool.toolName === "db_create_database" || tool.toolName === "db_describe_database"
        ? nonEmptyString(parsed.name)
        : null) ??
      (tool.toolName === "db_create_database" ? nonEmptyString(rawArgs.name) : null);
    if (dbId && dbName) {
      index.databaseNames.set(dbId, dbName);
    }

    if (dbId && Array.isArray(parsed.tables)) {
      for (const item of parsed.tables) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        recordTableMeta(index, dbId, {
          tableId: nonEmptyString(rec._id) ?? nonEmptyString(rec.tableId) ?? undefined,
          tableName: nonEmptyString(rec.name) ?? undefined,
          tableSlug: nonEmptyString(rec.slug) ?? undefined,
        });
      }
    }

    // 3. Table-scoped tool result fields
    if (dbId && !DATABASE_LEVEL_TOOLS.has(tool.toolName ?? "")) {
      const tableId =
        nonEmptyString(parsed.tableId) ??
        (tool.toolName === "db_create_table" ? nonEmptyString(parsed._id) : null) ??
        undefined;
      const tableSlug =
        nonEmptyString(parsed.tableSlug) ??
        nonEmptyString(parsed.slug) ??
        undefined;
      const tableName =
        nonEmptyString(parsed.tableName) ??
        (tool.toolName === "db_create_table"
          ? nonEmptyString(parsed.name) ?? nonEmptyString(rawArgs.name)
          : null) ??
        undefined;
      const argRef = nonEmptyString(rawArgs.tableId);
      if (tableId || tableSlug || tableName) {
        recordTableMeta(index, dbId, {
          tableId: tableId ?? argRef ?? undefined,
          tableName,
          tableSlug:
            tableSlug ??
            (argRef && tableId && argRef !== tableId ? argRef : undefined),
        });
      }
    }
    return;
  }

  // Fallback for truncated JSON strings
  const raw = tool.result;
  const dbId =
    extractJsonStringField(raw, "databaseId") ?? nonEmptyString(rawArgs.databaseId);
  if (!dbId) return;
  const dbName =
    extractJsonStringField(raw, "databaseName") ??
    (tool.toolName === "db_create_database"
      ? extractJsonStringField(raw, "name") ?? nonEmptyString(rawArgs.name)
      : null);
  if (dbName) index.databaseNames.set(dbId, dbName);

  if (!DATABASE_LEVEL_TOOLS.has(tool.toolName ?? "")) {
    const tableId = extractJsonStringField(raw, "tableId") ?? undefined;
    const tableName =
      extractJsonStringField(raw, "tableName") ??
      (tool.toolName === "db_create_table"
        ? extractJsonStringField(raw, "name") ?? nonEmptyString(rawArgs.name)
        : null) ??
      undefined;
    const tableSlug =
      extractJsonStringField(raw, "tableSlug") ??
      extractJsonStringField(raw, "slug") ??
      undefined;
    const argRef = nonEmptyString(rawArgs.tableId);
    if (tableId || tableName || tableSlug) {
      recordTableMeta(index, dbId, {
        tableId: tableId ?? argRef ?? undefined,
        tableName,
        tableSlug:
          tableSlug ??
          (argRef && tableId && argRef !== tableId ? argRef : undefined),
      });
    }
  }
}

export function buildDatabaseMetadataIndex(
  tools: readonly OrrenDatabaseToolCallLike[]
): OrrenDatabaseMetadataIndex {
  const index = createDatabaseMetadataIndex();
  for (const tool of tools) {
    ingestToolMetadata(index, tool);
  }
  return index;
}

interface ParsedCardHit {
  toolCallId: string;
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
  action: OrrenDatabaseCardAction;
  rowsReturned?: number;
}

function parseSingleDatabaseCardHit(
  tool: OrrenDatabaseToolCallLike,
  index: OrrenDatabaseMetadataIndex
): ParsedCardHit | null {
  if (!tool.toolName || !isDatabaseCardToolName(tool.toolName)) return null;
  if (tool.isError || !tool.result) return null;

  const action = TOOL_TO_CARD_ACTION[tool.toolName]!;
  const parsed = parseJsonObject(tool.result);
  const rawArgs = parseJsonObject(tool.args) ?? {};

  // Dry-run schema previews do not mutate the table.
  if (tool.toolName === "db_alter_table") {
    const isDryRun =
      parsed?.dryRun === true ||
      rawArgs.dryRun === true ||
      (!parsed && extractJsonBooleanField(tool.result, "dryRun") === true);
    if (isDryRun) return null;
  }

  const databaseId =
    (parsed ? nonEmptyString(parsed.databaseId) : extractJsonStringField(tool.result, "databaseId")) ??
    nonEmptyString(rawArgs.databaseId);
  if (!databaseId) return null;

  const isDbLevel = DATABASE_LEVEL_TOOLS.has(tool.toolName);
  const rawTableId = isDbLevel
    ? null
    : (parsed ? nonEmptyString(parsed.tableId) : extractJsonStringField(tool.result, "tableId")) ??
      nonEmptyString(rawArgs.tableId);
  const rawTableSlug = isDbLevel
    ? null
    : (parsed
        ? nonEmptyString(parsed.tableSlug) ?? nonEmptyString(parsed.slug)
        : extractJsonStringField(tool.result, "tableSlug") ??
          extractJsonStringField(tool.result, "slug"));
  const directTableName = isDbLevel
    ? null
    : (parsed
        ? nonEmptyString(parsed.tableName) ??
          (tool.toolName === "db_create_table" ? nonEmptyString(parsed.name) : null)
        : extractJsonStringField(tool.result, "tableName") ??
          (tool.toolName === "db_create_table"
            ? extractJsonStringField(tool.result, "name")
            : null)) ??
      (tool.toolName === "db_create_table" ? nonEmptyString(rawArgs.name) : null);

  const lookupMeta =
    (rawTableId ? index.tablesByKey.get(tableLookupKey(databaseId, rawTableId)) : undefined) ??
    (rawTableSlug ? index.tablesByKey.get(tableLookupKey(databaseId, rawTableSlug)) : undefined);

  const canonicalTableId = isDbLevel
    ? undefined
    : lookupMeta?.tableId ?? rawTableId ?? rawTableSlug ?? undefined;
  const tableSlug = isDbLevel
    ? undefined
    : rawTableSlug ?? lookupMeta?.tableSlug ?? undefined;
  const tableName = isDbLevel
    ? undefined
    : directTableName ?? lookupMeta?.tableName ?? undefined;

  const directDbName =
    (parsed
      ? nonEmptyString(parsed.databaseName) ??
        (tool.toolName === "db_create_database" ? nonEmptyString(parsed.name) : null)
      : extractJsonStringField(tool.result, "databaseName") ??
        (tool.toolName === "db_create_database"
          ? extractJsonStringField(tool.result, "name")
          : null)) ??
    (tool.toolName === "db_create_database" ? nonEmptyString(rawArgs.name) : null);

  const databaseName = directDbName ?? index.databaseNames.get(databaseId) ?? undefined;

  let rowsReturned: number | undefined;
  if (action === "query" || action === "sql_query") {
    if (parsed) {
      rowsReturned =
        nonNegativeInteger(parsed.rowsReturned) ??
        nonNegativeInteger(parsed.rowCount) ??
        (Array.isArray(parsed.rows) ? parsed.rows.length : undefined);
    } else {
      rowsReturned =
        extractJsonNumberField(tool.result, "rowsReturned") ??
        extractJsonNumberField(tool.result, "rowCount") ??
        undefined;
    }
  }

  return {
    toolCallId: tool.toolCallId ?? `${databaseId}:${canonicalTableId ?? "db"}`,
    databaseId,
    databaseName,
    tableId: canonicalTableId,
    tableName,
    tableSlug,
    action,
    rowsReturned,
  };
}

interface MutableCardGroup {
  key: string;
  firstToolCallId: string;
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
  actions: OrrenDatabaseCardAction[];
  rowsReturned?: number;
}

/**
 * Collects and deduplicates database cards for a single assistant turn.
 * Multiple operations targeting the same `(databaseId, tableId)` in the same turn
 * collapse into a single card, and bare database-level cards (e.g. `db_create_database`
 * or `db_sql_query`) are suppressed when a table-level card for that database is
 * already present in the same turn.
 */
export function collectTurnDatabaseCards(
  tools: readonly OrrenDatabaseToolCallLike[],
  sessionMetadata?: OrrenDatabaseMetadataIndex
): OrrenDatabaseCardSummary[] {
  if (tools.length === 0) return [];
  const index = cloneDatabaseMetadataIndex(sessionMetadata);
  for (const tool of tools) {
    ingestToolMetadata(index, tool);
  }

  const groups = new Map<string, MutableCardGroup>();
  const dbsWithTableCard = new Set<string>();

  for (const tool of tools) {
    const hit = parseSingleDatabaseCardHit(tool, index);
    if (!hit) continue;

    const key = hit.tableId
      ? `${hit.databaseId}\0${hit.tableId}`
      : `${hit.databaseId}\0`;
    if (hit.tableId) {
      dbsWithTableCard.add(hit.databaseId);
    }

    const existing = groups.get(key);
    if (existing) {
      existing.actions.push(hit.action);
      if (!existing.databaseName && hit.databaseName) {
        existing.databaseName = hit.databaseName;
      }
      if (!existing.tableName && hit.tableName) {
        existing.tableName = hit.tableName;
      }
      if (!existing.tableSlug && hit.tableSlug) {
        existing.tableSlug = hit.tableSlug;
      }
      if (hit.rowsReturned !== undefined) {
        existing.rowsReturned = hit.rowsReturned;
      }
    } else {
      groups.set(key, {
        key,
        firstToolCallId: hit.toolCallId,
        databaseId: hit.databaseId,
        databaseName: hit.databaseName,
        tableId: hit.tableId,
        tableName: hit.tableName,
        tableSlug: hit.tableSlug,
        actions: [hit.action],
        rowsReturned: hit.rowsReturned,
      });
    }
  }

  const summaries: OrrenDatabaseCardSummary[] = [];
  for (const group of groups.values()) {
    if (!group.tableId && dbsWithTableCard.has(group.databaseId)) {
      continue;
    }
    const primaryMutation = MUTATION_ACTION_ORDER.find((a) =>
      group.actions.includes(a)
    );
    const primaryAction =
      primaryMutation ??
      group.actions[group.actions.length - 1] ??
      "query";
    const subtitle = formatTurnDatabaseCardSubtitle(
      group.actions,
      group.rowsReturned
    );
    summaries.push({
      key: group.key,
      firstToolCallId: group.firstToolCallId,
      databaseId: group.databaseId,
      databaseName: group.databaseName ?? index.databaseNames.get(group.databaseId),
      tableId: group.tableId,
      tableName: group.tableName,
      tableSlug: group.tableSlug,
      action: primaryAction,
      actions: group.actions,
      operationCount: group.actions.length,
      rowsReturned: group.rowsReturned,
      subtitle,
    });
  }

  return summaries;
}

export interface OrrenSessionDatabaseTable {
  key: string;
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
  action?: OrrenDatabaseCardAction;
  actions: OrrenDatabaseCardAction[];
  subtitle: string;
  rowsReturned?: number;
  lastTouchedAt?: number;
  wasModified: boolean;
}

const MUTATION_ACTIONS_SET = new Set<OrrenDatabaseCardAction>(MUTATION_ACTION_ORDER);

function extractDeletionTarget(
  tool: OrrenDatabaseToolCallLike,
  index: OrrenDatabaseMetadataIndex
): { kind: "database" | "table"; databaseId: string; tableRefs: Set<string> } | null {
  if (tool.isError || !tool.result) return null;
  if (tool.toolName !== "db_delete_database" && tool.toolName !== "db_delete_table") {
    return null;
  }
  const parsed = parseJsonObject(tool.result);
  const rawArgs = parseJsonObject(tool.args) ?? {};
  const databaseId =
    (parsed
      ? nonEmptyString(parsed.databaseId)
      : extractJsonStringField(tool.result, "databaseId")) ??
    nonEmptyString(rawArgs.databaseId);
  if (!databaseId) return null;

  if (tool.toolName === "db_delete_database") {
    return { kind: "database", databaseId, tableRefs: new Set() };
  }

  const refs = new Set<string>();
  const rawTableId =
    (parsed
      ? nonEmptyString(parsed.tableId)
      : extractJsonStringField(tool.result, "tableId")) ??
    nonEmptyString(rawArgs.tableId);
  const rawTableSlug = parsed
    ? nonEmptyString(parsed.tableSlug) ?? nonEmptyString(parsed.slug)
    : extractJsonStringField(tool.result, "tableSlug") ??
      extractJsonStringField(tool.result, "slug");
  if (rawTableId) refs.add(rawTableId);
  if (rawTableSlug) refs.add(rawTableSlug);
  for (const ref of [...refs]) {
    const meta = index.tablesByKey.get(tableLookupKey(databaseId, ref));
    if (meta?.tableId) refs.add(meta.tableId);
    if (meta?.tableSlug) refs.add(meta.tableSlug);
  }
  return refs.size > 0 ? { kind: "table", databaseId, tableRefs: refs } : null;
}

interface MutableSessionTableEntry {
  key: string;
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
  actions: OrrenDatabaseCardAction[];
  lastAction?: OrrenDatabaseCardAction;
  rowsReturned?: number;
  lastTouchedAt?: number;
  touchOrder: number;
  wasModified: boolean;
}

function applySessionDeletion(
  entries: Map<string, MutableSessionTableEntry>,
  target: { kind: "database" | "table"; databaseId: string; tableRefs: Set<string> }
): void {
  for (const [key, entry] of entries.entries()) {
    if (entry.databaseId !== target.databaseId) continue;
    if (target.kind === "database") {
      entries.delete(key);
      continue;
    }
    if (
      (entry.tableId && target.tableRefs.has(entry.tableId)) ||
      (entry.tableSlug && target.tableRefs.has(entry.tableSlug))
    ) {
      entries.delete(key);
    }
  }
}

/**
 * Collects every database table touched across an entire chat session (both modified
 * and queried tables, matching `OrrenDatabaseCard` semantics), drops tables/databases
 * deleted later in the session, and optionally includes the currently open panel table.
 */
export function collectSessionDatabaseTables(
  tools: readonly OrrenDatabaseToolCallLike[],
  opts?: {
    activeDatabaseId?: string | null;
    activeTableId?: string | null;
  }
): OrrenSessionDatabaseTable[] {
  const index = buildDatabaseMetadataIndex(tools);
  const entries = new Map<string, MutableSessionTableEntry>();
  let order = 0;

  for (const tool of tools) {
    const deletion = extractDeletionTarget(tool, index);
    if (deletion) {
      applySessionDeletion(entries, deletion);
      continue;
    }
    const hit = parseSingleDatabaseCardHit(tool, index);
    if (!hit) continue;

    order += 1;
    const key = hit.tableId ? `${hit.databaseId}\0${hit.tableId}` : `${hit.databaseId}\0`;
    const ts =
      typeof tool.finishedAt === "number" && Number.isFinite(tool.finishedAt)
        ? tool.finishedAt
        : typeof tool.createdAt === "number" && Number.isFinite(tool.createdAt)
          ? tool.createdAt
          : undefined;
    const isMutation = MUTATION_ACTIONS_SET.has(hit.action);

    const existing = entries.get(key);
    if (existing) {
      existing.actions.push(hit.action);
      existing.lastAction = hit.action;
      existing.touchOrder = order;
      if (isMutation) existing.wasModified = true;
      if (ts !== undefined && (existing.lastTouchedAt === undefined || ts >= existing.lastTouchedAt)) {
        existing.lastTouchedAt = ts;
      }
      if (hit.databaseName) existing.databaseName = hit.databaseName;
      if (hit.tableName) existing.tableName = hit.tableName;
      if (hit.tableSlug) existing.tableSlug = hit.tableSlug;
      if (hit.rowsReturned !== undefined) existing.rowsReturned = hit.rowsReturned;
    } else {
      entries.set(key, {
        key,
        databaseId: hit.databaseId,
        databaseName: hit.databaseName ?? index.databaseNames.get(hit.databaseId),
        tableId: hit.tableId,
        tableName: hit.tableName,
        tableSlug: hit.tableSlug,
        actions: [hit.action],
        lastAction: hit.action,
        rowsReturned: hit.rowsReturned,
        lastTouchedAt: ts,
        touchOrder: order,
        wasModified: isMutation,
      });
    }
  }

  const activeDbId = nonEmptyString(opts?.activeDatabaseId);
  const activeTblRef = nonEmptyString(opts?.activeTableId);
  if (activeDbId) {
    const activeMeta = activeTblRef
      ? index.tablesByKey.get(tableLookupKey(activeDbId, activeTblRef))
      : undefined;
    const canonicalActiveTableId = activeMeta?.tableId ?? activeTblRef ?? undefined;
    const hasMatch = [...entries.values()].some(
      (e) =>
        e.databaseId === activeDbId &&
        (canonicalActiveTableId
          ? e.tableId === canonicalActiveTableId || e.tableSlug === activeTblRef
          : true)
    );
    if (!hasMatch) {
      const key = canonicalActiveTableId
        ? `${activeDbId}\0${canonicalActiveTableId}`
        : `${activeDbId}\0`;
      order += 1;
      entries.set(key, {
        key,
        databaseId: activeDbId,
        databaseName: index.databaseNames.get(activeDbId),
        tableId: canonicalActiveTableId,
        tableName: activeMeta?.tableName,
        tableSlug: activeMeta?.tableSlug,
        actions: [],
        lastAction: undefined,
        touchOrder: order,
        wasModified: false,
      });
    }
  }

  const dbsWithTables = new Set<string>();
  for (const entry of entries.values()) {
    if (entry.tableId) dbsWithTables.add(entry.databaseId);
  }

  const results: Array<{ item: OrrenSessionDatabaseTable; touchOrder: number }> = [];
  for (const entry of entries.values()) {
    if (!entry.tableId && dbsWithTables.has(entry.databaseId)) continue;
    const subtitle = entry.lastAction
      ? (formatDatabaseCardActionLabel(entry.lastAction, entry.rowsReturned) ??
          formatTurnDatabaseCardSubtitle(entry.actions, entry.rowsReturned))
      : "";
    results.push({
      touchOrder: entry.touchOrder,
      item: {
        key: entry.key,
        databaseId: entry.databaseId,
        databaseName: entry.databaseName ?? index.databaseNames.get(entry.databaseId),
        tableId: entry.tableId,
        tableName: entry.tableName,
        tableSlug: entry.tableSlug,
        action: entry.lastAction,
        actions: entry.actions,
        subtitle,
        rowsReturned: entry.rowsReturned,
        lastTouchedAt: entry.lastTouchedAt,
        wasModified: entry.wasModified,
      },
    });
  }

  results.sort((a, b) => {
    const ta = a.item.lastTouchedAt ?? 0;
    const tb = b.item.lastTouchedAt ?? 0;
    if (tb !== ta) return tb - ta;
    return b.touchOrder - a.touchOrder;
  });

  return results.map((r) => r.item);
}
