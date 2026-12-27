import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Database, Plus, RefreshCw, RotateCcw, Table2, Trash2, X } from "lucide-react";
import type { OrrenRestClient } from "../../client/orren-client";
import { useOptionalOrren } from "../../context/orren-provider";
import type {
  OrrenDatabaseQueryResult,
  OrrenDatabaseSnapshot,
  OrrenDatabaseSummary,
  OrrenDatabaseTable,
} from "../../types";

export interface OrrenDatabaseCardProps {
  databaseId: string;
  databaseName: string;
  tableId?: string;
  tableName?: string;
  action?: string;
  rowsReturned?: number;
  onOpen?: (databaseId: string, tableId?: string) => void;
  className?: string;
}

export function OrrenDatabaseCard({
  databaseId,
  databaseName,
  tableId,
  tableName,
  action,
  rowsReturned,
  onOpen,
  className,
}: OrrenDatabaseCardProps) {
  const actionLabel =
    action === "table_created"
      ? "Created table"
      : action === "table_altered"
        ? "Updated schema"
        : action === "rows_changed"
          ? "Updated rows"
          : action === "sql_query"
            ? `SQL query${rowsReturned !== undefined ? ` · ${rowsReturned} rows` : ""}`
            : action === "query"
              ? `Queried${rowsReturned !== undefined ? ` · ${rowsReturned} rows` : ""}`
              : "Database";

  return (
    <button
      type="button"
      onClick={() => onOpen?.(databaseId, tableId)}
      className={
        className ??
        "flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition hover:opacity-90"
      }
      style={{
        borderColor: "var(--orren-border)",
        backgroundColor: "var(--orren-surface)",
        color: "var(--orren-text)",
      }}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Database className="size-4 shrink-0" style={{ color: "var(--orren-accent)" }} />
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold">
            {databaseName}
            {tableName ? ` / ${tableName}` : ""}
          </span>
          <span
            className="block truncate text-[11px]"
            style={{ color: "var(--orren-muted-text)" }}
          >
            {actionLabel}
          </span>
        </span>
      </span>
      <span
        className="shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium"
        style={{ borderColor: "var(--orren-border)" }}
      >
        Open
      </span>
    </button>
  );
}

export interface OrrenDatabaseTableGridProps {
  client: OrrenRestClient;
  databaseId: string;
  table: OrrenDatabaseTable;
  refreshSignal?: number;
  authIdentityKey?: string;
}

interface DatabaseGridToolbarProps {
  columns: OrrenDatabaseTable["columns"];
  searchCol: string;
  searchText: string;
  canInsert: boolean;
  onChangeSearchCol: (col: string) => void;
  onChangeSearchText: (text: string) => void;
  onRefresh: () => void;
  onToggleAddRow: () => void;
}

function DatabaseGridToolbar({
  columns,
  searchCol,
  searchText,
  canInsert,
  onChangeSearchCol,
  onChangeSearchText,
  onRefresh,
  onToggleAddRow,
}: DatabaseGridToolbarProps) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2"
      style={{ borderColor: "var(--orren-border)" }}
    >
      <div className="flex items-center gap-1.5">
        <select
          className="h-7 rounded border bg-transparent px-1.5 font-mono text-[11px]"
          style={{ borderColor: "var(--orren-border)" }}
          value={searchCol}
          onChange={(e) => onChangeSearchCol(e.target.value)}
        >
          {columns.map((c) => (
            <option key={c.columnId} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          className="h-7 w-36 rounded border bg-transparent px-2 text-xs"
          style={{ borderColor: "var(--orren-border)" }}
          placeholder="Filter…"
          value={searchText}
          onChange={(e) => onChangeSearchText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onRefresh();
          }}
        />
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-7 items-center rounded border px-2"
          style={{ borderColor: "var(--orren-border)" }}
        >
          <RefreshCw className="size-3" />
        </button>
      </div>

      {canInsert && (
        <button
          type="button"
          onClick={onToggleAddRow}
          className="inline-flex h-7 items-center gap-1 rounded border px-2 font-medium"
          style={{ borderColor: "var(--orren-border)" }}
        >
          <Plus className="size-3" /> Row
        </button>
      )}
    </div>
  );
}

interface DatabaseGridTableProps {
  table: OrrenDatabaseTable;
  loading: boolean;
  rows: Array<Record<string, unknown>>;
  onDeleteRow: (rowId: string) => void;
}

function DatabaseGridTable({
  table,
  loading,
  rows,
  onDeleteRow,
}: DatabaseGridTableProps) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr
            className="border-b"
            style={{ borderColor: "var(--orren-border)" }}
          >
            <th className="px-2.5 py-1.5 font-mono text-[10px] opacity-60">
              _id
            </th>
            {table.columns.map((col) => (
              <th key={col.columnId} className="whitespace-nowrap px-2.5 py-1.5 font-medium">
                {col.displayName}
              </th>
            ))}
            {table.permissions?.delete && <th className="w-8" />}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={table.columns.length + 2} className="p-6 text-center opacity-60">
                Loading…
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={table.columns.length + 2} className="p-6 text-center opacity-60">
                No rows
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const id = String(row._id);
              return (
                <tr
                  key={id}
                  className="border-b"
                  style={{ borderColor: "var(--orren-border)" }}
                >
                  <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] opacity-60">
                    {id.slice(0, 12)}…
                  </td>
                  {table.columns.map((col) => {
                    const val = row[col.name];
                    return (
                      <td
                        key={col.columnId}
                        className="max-w-[200px] truncate px-2.5 py-1.5"
                      >
                        {val === null || val === undefined
                          ? "—"
                          : typeof val === "object"
                            ? JSON.stringify(val)
                            : String(val)}
                      </td>
                    );
                  })}
                  {table.permissions?.delete && (
                    <td className="px-2 py-1 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRow(id)}
                        className="opacity-60 hover:opacity-100"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function DatabaseInsertRowForm({
  columns,
  draftRow,
  onChangeField,
  onSubmit,
}: {
  columns: OrrenDatabaseTable["columns"];
  draftRow: Record<string, string>;
  onChangeField: (columnName: string, value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-2 border-b p-2.5"
      style={{ borderColor: "var(--orren-border)" }}
    >
      {columns.slice(0, 6).map((c) => (
        <label key={c.columnId} className="flex flex-col gap-0.5">
          <span className="font-mono text-[10px] opacity-70">{c.name}</span>
          <input
            className="h-7 w-28 rounded border bg-transparent px-1.5 text-xs"
            style={{ borderColor: "var(--orren-border)" }}
            value={draftRow[c.name] ?? ""}
            onChange={(e) => onChangeField(c.name, e.target.value)}
          />
        </label>
      ))}
      <button
        type="submit"
        className="h-7 rounded px-2.5 font-medium text-white"
        style={{ backgroundColor: "var(--orren-accent)" }}
      >
        Add
      </button>
    </form>
  );
}

const EMPTY_TABLES: OrrenDatabaseTable[] = [];
const EMPTY_SNAPSHOTS: OrrenDatabaseSnapshot[] = [];
const EMPTY_DRAFT_ROW: Record<string, string> = {};
const EMPTY_DATABASES: OrrenDatabaseSummary[] = [];

function isClientAuthInvalidated(
  client: OrrenRestClient | null | undefined
): boolean {
  return (
    Boolean(client) &&
    typeof client?.isAuthInvalidated === "function" &&
    client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === "AbortError") ||
    (typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name?: unknown }).name === "AbortError")
  );
}

function isPreviewContext(
  orrenCtx: ReturnType<typeof useOptionalOrren>
): boolean {
  if (!orrenCtx) return false;
  if (orrenCtx.mode === "preview") return true;
  return Boolean((orrenCtx as { designPreview?: boolean }).designPreview);
}

function useScopedState<T>(
  scopeKey: string,
  initialValue: T | (() => T)
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;
  const initialRef = useRef(initialValue);
  initialRef.current = initialValue;
  const resolveInitial = useCallback(
    () =>
      typeof initialRef.current === "function"
        ? (initialRef.current as () => T)()
        : initialRef.current,
    []
  );
  const [state, setState] = useState<{ scopeKey: string; value: T }>(() => ({
    scopeKey,
    value: resolveInitial(),
  }));
  const value = state.scopeKey === scopeKey ? state.value : resolveInitial();
  const setScopedValue = useCallback<React.Dispatch<React.SetStateAction<T>>>(
    (next) => {
      setState((prev) => {
        const currentScope = scopeKeyRef.current;
        const currentVal =
          prev.scopeKey === currentScope ? prev.value : resolveInitial();
        const resolved =
          typeof next === "function"
            ? (next as (p: T) => T)(currentVal)
            : next;
        return { scopeKey: currentScope, value: resolved };
      });
    },
    [resolveInitial]
  );
  return [value, setScopedValue];
}

function useDatabaseTableGridState(params: {
  client: OrrenRestClient;
  databaseId: string;
  table: OrrenDatabaseTable;
  refreshSignal: number;
  authIdentityKey: string;
  designPreview: boolean;
}) {
  const { client, databaseId, table, refreshSignal, authIdentityKey, designPreview } = params;
  const gridScopeKey = `${authIdentityKey}\0${databaseId}\0${table._id}`;
  const [result, setResult] = useScopedState<OrrenDatabaseQueryResult | null>(gridScopeKey, null);
  const [loading, setLoading] = useScopedState<boolean>(gridScopeKey, false);
  const [error, setError] = useScopedState<string | null>(gridScopeKey, null);
  const [searchText, setSearchText] = useScopedState<string>(gridScopeKey, "");
  const [debouncedSearchText, setDebouncedSearchText] = useScopedState<string>(gridScopeKey, "");
  const [searchCol, setSearchCol] = useScopedState<string>(gridScopeKey, () => table.columns[0]?.name ?? "_id");
  const [addingRow, setAddingRow] = useScopedState<boolean>(gridScopeKey, false);
  const [draftRow, setDraftRow] = useScopedState<Record<string, string>>(gridScopeKey, EMPTY_DRAFT_ROW);
  const loadSeqRef = useRef(0);
  const scopeSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const tableScopeRef = useRef({ databaseId, tableId: table._id });
  tableScopeRef.current = { databaseId, tableId: table._id };

  const validColumnNames = useMemo(
    () => new Set(["_id", ...table.columns.map((c) => c.name)]),
    [table.columns]
  );
  const effectiveSearchCol = validColumnNames.has(searchCol)
    ? searchCol
    : (table.columns[0]?.name ?? "_id");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeSeqRef.current += 1;
      loadSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    scopeSeqRef.current += 1;
    loadSeqRef.current += 1;
  }, [authIdentityKey, databaseId, table._id, designPreview]);

  useEffect(() => {
    const trimmed = searchText.trim();
    if (!trimmed) { setDebouncedSearchText(""); return; }
    const timer = setTimeout(() => setDebouncedSearchText(trimmed), 250);
    return () => clearTimeout(timer);
  }, [searchText, setDebouncedSearchText]);

  const load = useCallback(
    async (cursor?: string) => {
      const capturedClient = client;
      if (!capturedClient || designPreviewRef.current || isClientAuthInvalidated(capturedClient)) {
        setLoading(false);
        return;
      }
      const seq = ++loadSeqRef.current;
      const expectedIdentity = authIdentityKeyRef.current;
      const capturedScopeSeq = scopeSeqRef.current;
      const capturedDbId = databaseId;
      const capturedTableId = table._id;
      const isStale = () =>
        !mountedRef.current ||
        loadSeqRef.current !== seq ||
        scopeSeqRef.current !== capturedScopeSeq ||
        expectedIdentity !== authIdentityKeyRef.current ||
        tableScopeRef.current.databaseId !== capturedDbId ||
        tableScopeRef.current.tableId !== capturedTableId ||
        designPreviewRef.current ||
        isClientAuthInvalidated(capturedClient);
      setLoading(true);
      setError(null);
      try {
        const where = debouncedSearchText.length > 0
          ? { column: effectiveSearchCol, op: "icontains", value: debouncedSearchText }
          : undefined;
        const res = await capturedClient.queryDatabaseTable(capturedDbId, capturedTableId, {
          where, limit: 50, cursor, includeTotalCount: true,
        });
        if (isStale()) return;
        setResult(res);
      } catch (err) {
        if (isStale() || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Failed to load rows.");
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    [client, databaseId, table._id, effectiveSearchCol, debouncedSearchText, setError, setLoading, setResult]
  );

  useEffect(() => {
    if (!client || designPreview || isClientAuthInvalidated(client)) {
      setLoading(false);
      return;
    }
    void load(undefined);
    return () => { loadSeqRef.current += 1; };
  }, [authIdentityKey, client, designPreview, load, refreshSignal, setLoading]);

  const isMutationStale = (
    capturedClient: OrrenRestClient,
    expectedIdentity: string,
    capturedScopeSeq: number,
    capturedDbId: string,
    capturedTableId: string
  ) =>
    !mountedRef.current ||
    authIdentityKeyRef.current !== expectedIdentity ||
    scopeSeqRef.current !== capturedScopeSeq ||
    tableScopeRef.current.databaseId !== capturedDbId ||
    tableScopeRef.current.tableId !== capturedTableId ||
    designPreviewRef.current ||
    isClientAuthInvalidated(capturedClient);

  const handleInsert = async (e: React.FormEvent) => {
    e.preventDefault();
    const capturedClient = client;
    if (!capturedClient || designPreviewRef.current || isClientAuthInvalidated(capturedClient)) return;
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedScopeSeq = scopeSeqRef.current;
    const capturedDbId = databaseId;
    const capturedTableId = table._id;
    try {
      const data: Record<string, unknown> = {};
      for (const col of table.columns) {
        if (draftRow[col.name]) data[col.name] = draftRow[col.name];
      }
      await capturedClient.insertDatabaseRow(capturedDbId, capturedTableId, data);
      if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId)) return;
      setAddingRow(false);
      setDraftRow(EMPTY_DRAFT_ROW);
      await load(undefined);
    } catch (err) {
      if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId) || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to insert row.");
    }
  };

  const handleDeleteRow = (id: string) => {
    const capturedClient = client;
    if (!capturedClient || designPreviewRef.current || isClientAuthInvalidated(capturedClient)) return;
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedScopeSeq = scopeSeqRef.current;
    const capturedDbId = databaseId;
    const capturedTableId = table._id;
    void capturedClient
      .deleteDatabaseRow(capturedDbId, capturedTableId, id)
      .then(() => {
        if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId)) return;
        return load(undefined);
      })
      .catch((err) => {
        if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId) || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Failed to delete row.");
      });
  };

  return {
    result, loading, error, searchText, setSearchText, searchCol, setSearchCol,
    addingRow, setAddingRow, draftRow, setDraftRow, load, handleInsert, handleDeleteRow,
  };
}

export function OrrenDatabaseTableGrid({
  client,
  databaseId,
  table,
  refreshSignal = 0,
  authIdentityKey: propAuthIdentityKey,
}: OrrenDatabaseTableGridProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = isPreviewContext(orrenCtx);
  const {
    result,
    loading,
    error,
    searchText,
    setSearchText,
    searchCol,
    setSearchCol,
    addingRow,
    setAddingRow,
    draftRow,
    setDraftRow,
    load,
    handleInsert,
    handleDeleteRow,
  } = useDatabaseTableGridState({
    client,
    databaseId,
    table,
    refreshSignal,
    authIdentityKey,
    designPreview,
  });

  return (
    <div className="flex h-full min-h-0 flex-col text-xs">
      <DatabaseGridToolbar
        columns={table.columns}
        searchCol={searchCol}
        searchText={searchText}
        canInsert={Boolean(table.permissions?.insert)}
        onChangeSearchCol={setSearchCol}
        onChangeSearchText={setSearchText}
        onRefresh={() => void load(undefined)}
        onToggleAddRow={() => setAddingRow((v) => !v)}
      />

      {addingRow && (
        <DatabaseInsertRowForm
          columns={table.columns}
          draftRow={draftRow}
          onChangeField={(name, value) =>
            setDraftRow((prev) => ({ ...prev, [name]: value }))
          }
          onSubmit={handleInsert}
        />
      )}

      {error && (
        <div className="px-3 py-2 text-xs text-red-500">{error}</div>
      )}

      <DatabaseGridTable
        table={table}
        loading={loading}
        rows={result?.rows ?? []}
        onDeleteRow={handleDeleteRow}
      />

      <div
        className="flex items-center justify-between border-t px-3 py-1.5 text-[11px] opacity-70"
        style={{ borderColor: "var(--orren-border)" }}
      >
        <span>
          {result?.rowsReturned ?? 0}
          {result?.totalCount !== undefined ? ` / ${result.totalCount}` : ""} rows
        </span>
        {result?.hasMore && result.nextCursor && (
          <button
            type="button"
            onClick={() => void load(result.nextCursor ?? undefined)}
            className="underline"
          >
            Next page
          </button>
        )}
      </div>
    </div>
  );
}

export interface OrrenDatabasePanelProps {
  client: OrrenRestClient;
  databaseId: string;
  initialTableId?: string | null;
  refreshSignal?: number;
  authIdentityKey?: string;
  onClose?: () => void;
  className?: string;
}

function DatabaseSnapshotsTab({
  snapshots,
  onRestore,
}: {
  snapshots: OrrenDatabaseSnapshot[];
  onRestore: (snapshotId: string) => void;
}) {
  return (
    <div className="h-full space-y-2 overflow-auto p-3 text-xs">
      {snapshots.length === 0 ? (
        <div className="opacity-60">No snapshots yet.</div>
      ) : (
        snapshots.map((s) => (
          <div
            key={s.snapshotId}
            className="flex items-center justify-between rounded-lg border p-2"
            style={{ borderColor: "var(--orren-border)" }}
          >
            <div>
              <div className="font-mono text-[11px] font-medium">
                {s.snapshotId}
              </div>
              <div className="text-[11px] opacity-70">
                {s.rowCount} rows · {s.reason}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRestore(s.snapshotId)}
              className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]"
              style={{ borderColor: "var(--orren-border)" }}
            >
              <RotateCcw className="size-3" /> Restore
            </button>
          </div>
        ))
      )}
    </div>
  );
}

function useDatabasePanelState(params: {
  client: OrrenRestClient;
  databaseId: string;
  initialTableId?: string | null;
  refreshSignal: number;
  authIdentityKey: string;
  designPreview: boolean;
}) {
  const { client, databaseId, initialTableId, refreshSignal, authIdentityKey, designPreview } = params;
  const panelScopeKey = `${authIdentityKey}\0${databaseId}`;
  const [database, setDatabase] = useScopedState<OrrenDatabaseSummary | null>(panelScopeKey, null);
  const [tables, setTables] = useScopedState<OrrenDatabaseTable[]>(panelScopeKey, EMPTY_TABLES);
  const [selectedTableId, setSelectedTableId] = useScopedState<string | null>(panelScopeKey, () => initialTableId ?? null);
  const [tab, setTab] = useScopedState<"data" | "schema" | "snapshots">(panelScopeKey, "data");
  const [snapshots, setSnapshots] = useScopedState<OrrenDatabaseSnapshot[]>(panelScopeKey, EMPTY_SNAPSHOTS);
  const [error, setError] = useScopedState<string | null>(panelScopeKey, null);
  const [liveTick, setLiveTick] = useScopedState<number>(panelScopeKey, 0);
  const dbReqSeqRef = useRef(0);
  const snapshotReqSeqRef = useRef(0);
  const panelScopeSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;
  const databaseIdRef = useRef(databaseId);
  databaseIdRef.current = databaseId;
  const initialTableIdRef = useRef(initialTableId);
  initialTableIdRef.current = initialTableId;

  const isPanelStale = useCallback(
    (
      capturedClient: OrrenRestClient,
      expectedIdentity: string,
      capturedDatabaseId: string,
      capturedScopeSeq: number
    ) =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      databaseIdRef.current !== capturedDatabaseId ||
      panelScopeSeqRef.current !== capturedScopeSeq ||
      designPreviewRef.current ||
      isClientAuthInvalidated(capturedClient),
    []
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      panelScopeSeqRef.current += 1;
      dbReqSeqRef.current += 1;
      snapshotReqSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    panelScopeSeqRef.current += 1;
    dbReqSeqRef.current += 1;
    snapshotReqSeqRef.current += 1;
    setDatabase(null);
    setTables(EMPTY_TABLES);
    setSelectedTableId(initialTableIdRef.current ?? null);
    setSnapshots(EMPTY_SNAPSHOTS);
    setError(null);
    setLiveTick(0);
  }, [authIdentityKey, databaseId, setDatabase, setError, setLiveTick, setSelectedTableId, setSnapshots, setTables]);

  const loadDb = useCallback(async () => {
    const capturedClient = client;
    if (!capturedClient || designPreviewRef.current || isClientAuthInvalidated(capturedClient)) return;
    const seq = ++dbReqSeqRef.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedDbId = databaseId;
    const capturedScopeSeq = panelScopeSeqRef.current;
    const isStale = () =>
      dbReqSeqRef.current !== seq ||
      isPanelStale(capturedClient, expectedIdentity, capturedDbId, capturedScopeSeq);
    setError(null);
    try {
      const res = await capturedClient.getDatabase(capturedDbId);
      if (isStale()) return;
      setDatabase(res.database);
      setTables(res.tables);
      setSelectedTableId((curr) =>
        curr && res.tables.some((t) => t._id === curr) ? curr : (res.tables[0]?._id ?? null)
      );
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to load database.");
    }
  }, [client, databaseId, isPanelStale, setDatabase, setError, setSelectedTableId, setTables]);

  useEffect(() => {
    if (!client || designPreview || isClientAuthInvalidated(client)) return;
    void loadDb();
    return () => { dbReqSeqRef.current += 1; };
  }, [authIdentityKey, client, designPreview, loadDb, refreshSignal, liveTick]);

  useEffect(() => {
    if (initialTableId) setSelectedTableId(initialTableId);
  }, [initialTableId, setSelectedTableId]);

  useEffect(() => {
    const capturedClient = client;
    if (!capturedClient || designPreview || isClientAuthInvalidated(capturedClient)) return;
    const ac = new AbortController();
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedDatabaseId = databaseId;
    const capturedScopeSeq = panelScopeSeqRef.current;
    void capturedClient
      .subscribeDatabaseStream(
        capturedDatabaseId,
        () => {
          if (ac.signal.aborted || isPanelStale(capturedClient, expectedIdentity, capturedDatabaseId, capturedScopeSeq)) {
            return;
          }
          setLiveTick((n) => n + 1);
        },
        ac.signal
      )
      .catch(() => {});
    return () => ac.abort();
  }, [authIdentityKey, client, databaseId, designPreview, isPanelStale, setLiveTick]);

  useEffect(() => {
    const capturedClient = client;
    if (tab !== "snapshots" || !capturedClient || designPreview || isClientAuthInvalidated(capturedClient)) return;
    const seq = ++snapshotReqSeqRef.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedDatabaseId = databaseId;
    const capturedScopeSeq = panelScopeSeqRef.current;
    const isStale = () =>
      snapshotReqSeqRef.current !== seq ||
      isPanelStale(capturedClient, expectedIdentity, capturedDatabaseId, capturedScopeSeq);
    void capturedClient
      .listDatabaseSnapshots(capturedDatabaseId, selectedTableId ?? undefined)
      .then((res) => {
        if (isStale()) return;
        setSnapshots(res.snapshots);
      })
      .catch((err) => {
        if (isStale() || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Failed to load snapshots.");
      });
    return () => { snapshotReqSeqRef.current += 1; };
  }, [authIdentityKey, client, databaseId, designPreview, isPanelStale, selectedTableId, tab, liveTick, setError, setSnapshots]);

  const restoreSnapshot = useCallback(
    (snapshotId: string) => {
      const capturedClient = client;
      if (!capturedClient || designPreviewRef.current || isClientAuthInvalidated(capturedClient)) return;
      const expectedIdentity = authIdentityKeyRef.current;
      const capturedDatabaseId = databaseId;
      const capturedScopeSeq = panelScopeSeqRef.current;
      const isRestoreStale = () =>
        isPanelStale(capturedClient, expectedIdentity, capturedDatabaseId, capturedScopeSeq);
      void capturedClient
        .restoreDatabaseSnapshot(capturedDatabaseId, snapshotId)
        .then(() => {
          if (isRestoreStale()) return;
          setLiveTick((n) => n + 1);
        })
        .catch((err) => {
          if (isRestoreStale() || isAbortError(err)) return;
          setError(err instanceof Error ? err.message : "Failed to restore snapshot.");
        });
    },
    [client, databaseId, isPanelStale, setError, setLiveTick]
  );

  return {
    database, tables, selectedTableId, setSelectedTableId, tab, setTab,
    snapshots, error, liveTick, restoreSnapshot,
  };
}

export function OrrenDatabasePanel({
  client,
  databaseId,
  initialTableId,
  refreshSignal = 0,
  authIdentityKey: propAuthIdentityKey,
  onClose,
  className,
}: OrrenDatabasePanelProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = isPreviewContext(orrenCtx);
  const {
    database,
    tables,
    selectedTableId,
    setSelectedTableId,
    tab,
    setTab,
    snapshots,
    error,
    liveTick,
    restoreSnapshot,
  } = useDatabasePanelState({
    client,
    databaseId,
    initialTableId,
    refreshSignal,
    authIdentityKey,
    designPreview,
  });

  const activeTable =
    tables.find((t) => t._id === selectedTableId) ?? tables[0] ?? null;

  return (
    <div
      className={
        className ??
        "flex h-full min-h-0 flex-col border-l"
      }
      style={{
        borderColor: "var(--orren-border)",
        backgroundColor: "var(--orren-bg)",
        color: "var(--orren-text)",
      }}
    >
      <div
        className="flex items-center justify-between gap-2 border-b px-3 py-2.5"
        style={{ borderColor: "var(--orren-border)" }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Database className="size-4 shrink-0" style={{ color: "var(--orren-accent)" }} />
          <span className="truncate text-xs font-semibold">
            {database?.name ?? "Database"}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {(["data", "schema", "snapshots"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className="rounded px-2 py-1 text-[11px] capitalize"
              style={{
                backgroundColor:
                  tab === t ? "var(--orren-surface)" : "transparent",
                fontWeight: tab === t ? 600 : 400,
              }}
            >
              {t}
            </button>
          ))}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="ml-1 rounded p-1 opacity-70 hover:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border-b px-3 py-1.5 text-xs text-red-500" style={{ borderColor: "var(--orren-border)" }}>
          {error}
        </div>
      )}

      {tables.length > 1 && (
        <div
          className="flex gap-1 overflow-x-auto border-b px-3 py-1.5"
          style={{ borderColor: "var(--orren-border)" }}
        >
          {tables.map((t) => (
            <button
              key={t._id}
              type="button"
              onClick={() => setSelectedTableId(t._id)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px]"
              style={{
                borderColor:
                  t._id === activeTable?._id
                    ? "var(--orren-accent)"
                    : "var(--orren-border)",
              }}
            >
              <Table2 className="size-3" /> {t.name}
            </button>
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {!activeTable ? (
          <div className="p-6 text-center text-xs opacity-60">
            No tables in this database.
          </div>
        ) : tab === "data" ? (
          <OrrenDatabaseTableGrid
            key={`${authIdentityKey}:${databaseId}:${activeTable._id}`}
            client={client}
            databaseId={databaseId}
            table={activeTable}
            refreshSignal={refreshSignal + liveTick}
            authIdentityKey={authIdentityKey}
          />
        ) : tab === "schema" ? (
          <div className="h-full overflow-auto p-3 text-xs">
            {activeTable.columns.map((c) => (
              <div
                key={c.columnId}
                className="flex items-center justify-between border-b py-1.5"
                style={{ borderColor: "var(--orren-border)" }}
              >
                <span className="font-mono">{c.name}</span>
                <span className="font-mono opacity-70">{c.type}</span>
              </div>
            ))}
          </div>
        ) : (
          <DatabaseSnapshotsTab
            snapshots={snapshots}
            onRestore={restoreSnapshot}
          />
        )}
      </div>
    </div>
  );
}

export interface OrrenDatabaseCollectionProps {
  client: OrrenRestClient;
  scope?: "all" | "personal" | "organization";
  authIdentityKey?: string;
  className?: string;
}

export function OrrenDatabaseCollection({
  client,
  scope = "all",
  authIdentityKey: propAuthIdentityKey,
  className,
}: OrrenDatabaseCollectionProps) {
  const orrenCtx = useOptionalOrren();
  const authIdentityKey = propAuthIdentityKey ?? orrenCtx?.authIdentityKey ?? "";
  const designPreview = isPreviewContext(orrenCtx);
  const [databases, setDatabases] = useScopedState<OrrenDatabaseSummary[]>(
    authIdentityKey,
    EMPTY_DATABASES
  );
  const [selectedState, setSelectedState] = useState<{
    authIdentityKey: string;
    id: string | null;
  }>(() => ({ authIdentityKey, id: null }));
  const [error, setError] = useScopedState<string | null>(
    authIdentityKey,
    null
  );
  const listReqSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const designPreviewRef = useRef(designPreview);
  designPreviewRef.current = designPreview;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      listReqSeqRef.current += 1;
    };
  }, []);

  const selectedId =
    selectedState.authIdentityKey === authIdentityKey
      ? selectedState.id
      : null;

  const setSelectedId = useCallback<
    React.Dispatch<React.SetStateAction<string | null>>
  >((next) => {
    setSelectedState((prev) => {
      const currentIdentity = authIdentityKeyRef.current;
      const currentId =
        prev.authIdentityKey === currentIdentity ? prev.id : null;
      const resolved = typeof next === "function" ? next(currentId) : next;
      return { authIdentityKey: currentIdentity, id: resolved };
    });
  }, []);

  useEffect(() => {
    const seq = ++listReqSeqRef.current;
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedClient = client;
    setDatabases(EMPTY_DATABASES);
    setSelectedId(null);
    setError(null);
    if (!capturedClient || designPreview || isClientAuthInvalidated(capturedClient)) {
      return () => {
        listReqSeqRef.current += 1;
      };
    }
    const isStale = () =>
      !mountedRef.current ||
      listReqSeqRef.current !== seq ||
      expectedIdentity !== authIdentityKeyRef.current ||
      designPreviewRef.current ||
      isClientAuthInvalidated(capturedClient);
    void capturedClient
      .listDatabases({ scope })
      .then((res) => {
        if (isStale()) return;
        setDatabases(res.databases);
        setSelectedId((prev) =>
          prev && res.databases.some((db) => db._id === prev)
            ? prev
            : (res.databases[0]?._id ?? null)
        );
      })
      .catch((err) => {
        if (isStale() || isAbortError(err)) return;
        setError(
          err instanceof Error ? err.message : "Failed to load databases."
        );
      });
    return () => {
      listReqSeqRef.current += 1;
    };
  }, [authIdentityKey, client, designPreview, scope, setDatabases, setError, setSelectedId]);

  return (
    <div
      className={
        className ??
        "grid h-full min-h-[480px] grid-cols-[220px_1fr] overflow-hidden rounded-xl border"
      }
      style={{
        borderColor: "var(--orren-border)",
        backgroundColor: "var(--orren-bg)",
      }}
    >
      <div
        className="space-y-1 overflow-auto border-r p-2"
        style={{ borderColor: "var(--orren-border)" }}
      >
        {error && (
          <div className="px-2 py-1 text-xs text-red-500">{error}</div>
        )}
        {databases.map((db) => (
          <button
            key={db._id}
            type="button"
            onClick={() => setSelectedId(db._id)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs"
            style={{
              backgroundColor:
                selectedId === db._id ? "var(--orren-surface)" : "transparent",
              fontWeight: selectedId === db._id ? 600 : 400,
            }}
          >
            <Database className="size-3.5 shrink-0" />
            <span className="truncate">{db.name}</span>
          </button>
        ))}
      </div>
      {selectedId ? (
        <OrrenDatabasePanel
          key={`${authIdentityKey}:${selectedId}`}
          client={client}
          databaseId={selectedId}
          authIdentityKey={authIdentityKey}
        />
      ) : (
        <div className="flex items-center justify-center text-xs opacity-60">
          Select a database
        </div>
      )}
    </div>
  );
}
