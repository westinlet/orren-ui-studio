import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Database, RotateCcw, Table2, X } from "lucide-react";
import { formatDatabaseCardActionLabel } from "@westinlet/orren-core";
import type { OrrenRestClient } from "../../client/orren-client";
import { useOptionalOrren } from "../../context/orren-provider";
import { cn } from "../../lib/utils";
import type {
  OrrenDatabaseQueryResult,
  OrrenDatabaseSnapshot,
  OrrenDatabaseSummary,
  OrrenDatabaseTable,
} from "../../types";
import {
  OrrenDatabaseDataGrid,
  buildDatabaseWhereClause,
  resolveDatabaseSortColumn,
  type OrrenDatabaseEditingCell,
  type OrrenDatabaseFilterRow,
} from "./orren-database-data-grid";

interface CachedDatabaseMeta {
  databaseName?: string;
  tables: Array<{ _id: string; name: string; slug: string }>;
}

const dbMetaCacheByClient = new WeakMap<
  OrrenRestClient,
  Map<string, Promise<CachedDatabaseMeta | null>>
>();

function fetchCachedDatabaseMeta(
  client: OrrenRestClient,
  authIdentityKey: string,
  databaseId: string
): Promise<CachedDatabaseMeta | null> {
  let byKey = dbMetaCacheByClient.get(client);
  if (!byKey) {
    byKey = new Map();
    dbMetaCacheByClient.set(client, byKey);
  }
  const cacheKey = `${authIdentityKey}\0${databaseId}`;
  const existing = byKey.get(cacheKey);
  if (existing) return existing;

  const promise = client
    .getDatabase(databaseId)
    .then((res) => ({
      databaseName: res.database?.name,
      tables: (res.tables ?? []).map((t) => ({
        _id: t._id,
        name: t.name,
        slug: t.slug,
      })),
    }))
    .catch(() => {
      byKey?.delete(cacheKey);
      return null;
    });
  byKey.set(cacheKey, promise);
  return promise;
}

export interface OrrenDatabaseCardProps {
  databaseId: string;
  databaseName?: string;
  tableId?: string;
  tableName?: string;
  tableSlug?: string;
  action?: string;
  subtitle?: string;
  rowsReturned?: number;
  onOpen?: (databaseId: string, tableId?: string) => void;
  className?: string;
}

export function OrrenDatabaseCard({
  databaseId,
  databaseName,
  tableId,
  tableName,
  tableSlug,
  action,
  subtitle,
  rowsReturned,
  onOpen,
  className,
}: OrrenDatabaseCardProps) {
  const orrenCtx = useOptionalOrren();
  const client = orrenCtx?.client ?? null;
  const authIdentityKey = orrenCtx?.authIdentityKey ?? "";
  const designPreview = isPreviewContext(orrenCtx);

  const trimmedDbName = databaseName?.trim() || "";
  const hasExplicitDbName =
    Boolean(trimmedDbName) && trimmedDbName !== "Database";
  const trimmedTableName = tableName?.trim() || "";
  const needsMetaLookup =
    !hasExplicitDbName || (Boolean(tableId) && !trimmedTableName);

  const lookupScopeKey = `${authIdentityKey}\0${databaseId}`;
  const [fetchedMeta, setFetchedMeta] = useScopedState<CachedDatabaseMeta | null>(
    lookupScopeKey,
    null
  );

  useEffect(() => {
    if (
      !needsMetaLookup ||
      !client ||
      designPreview ||
      isClientAuthInvalidated(client)
    ) {
      return;
    }
    let cancelled = false;
    void fetchCachedDatabaseMeta(client, authIdentityKey, databaseId).then(
      (meta) => {
        if (cancelled || !meta || isClientAuthInvalidated(client)) return;
        setFetchedMeta(meta);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [
    authIdentityKey,
    client,
    databaseId,
    designPreview,
    needsMetaLookup,
    setFetchedMeta,
  ]);

  const matchedTable = useMemo(() => {
    if (!tableId || !fetchedMeta) return null;
    return (
      fetchedMeta.tables.find((t) => t._id === tableId || t.slug === tableId) ??
      null
    );
  }, [fetchedMeta, tableId]);

  const resolvedDbName =
    (hasExplicitDbName ? trimmedDbName : fetchedMeta?.databaseName?.trim()) ||
    trimmedDbName ||
    "";
  const resolvedTableName =
    trimmedTableName || matchedTable?.name?.trim() || tableSlug?.trim() || "";
  const resolvedTableId = matchedTable?._id ?? tableId;

  const titleLabel =
    resolvedDbName && resolvedTableName
      ? `${resolvedDbName} / ${resolvedTableName}`
      : resolvedDbName || resolvedTableName || "Database";

  const actionLabel =
    subtitle?.trim() ||
    formatDatabaseCardActionLabel(action, rowsReturned) ||
    null;

  return (
    <button
      type="button"
      onClick={() => onOpen?.(databaseId, resolvedTableId)}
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
            {titleLabel}
          </span>
          {actionLabel && (
            <span
              className="block truncate text-[11px]"
              style={{ color: "var(--orren-muted-text)" }}
            >
              {actionLabel}
            </span>
          )}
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
const EMPTY_FILTERS: OrrenDatabaseFilterRow[] = [];
const INITIAL_CURSORS: Array<string | undefined> = [undefined];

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

function useDatabaseTableGridMutations(params: {
  client: OrrenRestClient;
  databaseId: string;
  table: OrrenDatabaseTable;
  draftRow: Record<string, string>;
  editingCell: OrrenDatabaseEditingCell | null;
  cursorHistory: Array<string | undefined>;
  pageIdx: number;
  setAddingRow: React.Dispatch<React.SetStateAction<boolean>>;
  setDraftRow: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setCursorHistory: React.Dispatch<React.SetStateAction<Array<string | undefined>>>;
  setPageIdx: React.Dispatch<React.SetStateAction<number>>;
  setEditingCell: React.Dispatch<React.SetStateAction<OrrenDatabaseEditingCell | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  load: (cursor?: string) => Promise<void>;
  mountedRef: React.RefObject<boolean>;
  authIdentityKeyRef: React.RefObject<string>;
  scopeSeqRef: React.RefObject<number>;
  tableScopeRef: React.RefObject<{ databaseId: string; tableId: string }>;
  designPreviewRef: React.RefObject<boolean>;
}) {
  const {
    client, databaseId, table, draftRow, editingCell, cursorHistory, pageIdx,
    setAddingRow, setDraftRow, setCursorHistory, setPageIdx, setEditingCell, setError,
    load, mountedRef, authIdentityKeyRef, scopeSeqRef, tableScopeRef, designPreviewRef,
  } = params;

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
      setCursorHistory(INITIAL_CURSORS);
      setPageIdx(0);
      await load(undefined);
    } catch (err) {
      if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId) || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to insert row.");
    }
  };

  const handleCommitEdit = async () => {
    if (!editingCell) return;
    const capturedClient = client;
    if (!capturedClient || designPreviewRef.current || isClientAuthInvalidated(capturedClient)) return;
    const { rowId, column, value } = editingCell;
    setEditingCell(null);
    const expectedIdentity = authIdentityKeyRef.current;
    const capturedScopeSeq = scopeSeqRef.current;
    const capturedDbId = databaseId;
    const capturedTableId = table._id;
    try {
      await capturedClient.updateDatabaseRow(capturedDbId, capturedTableId, rowId, {
        [column]: value === "" ? null : value,
      });
      if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId)) return;
      await load(cursorHistory[pageIdx]);
    } catch (err) {
      if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId) || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to update cell.");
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
        return load(cursorHistory[pageIdx]);
      })
      .catch((err) => {
        if (isMutationStale(capturedClient, expectedIdentity, capturedScopeSeq, capturedDbId, capturedTableId) || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Failed to delete row.");
      });
  };

  return { handleInsert, handleCommitEdit, handleDeleteRow };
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
  const [filters, setFilters] = useScopedState<OrrenDatabaseFilterRow[]>(gridScopeKey, EMPTY_FILTERS);
  const [filterJoin, setFilterJoin] = useScopedState<"and" | "or">(gridScopeKey, "and");
  const [appliedFilters, setAppliedFilters] = useScopedState<OrrenDatabaseFilterRow[]>(gridScopeKey, EMPTY_FILTERS);
  const [appliedFilterJoin, setAppliedFilterJoin] = useScopedState<"and" | "or">(gridScopeKey, "and");
  const [sortCol, setSortCol] = useScopedState<string>(gridScopeKey, "_created_at");
  const [sortDir, setSortDir] = useScopedState<"asc" | "desc">(gridScopeKey, "desc");
  const [cursorHistory, setCursorHistory] = useScopedState<Array<string | undefined>>(gridScopeKey, INITIAL_CURSORS);
  const [pageIdx, setPageIdx] = useScopedState<number>(gridScopeKey, 0);
  const [editingCell, setEditingCell] = useScopedState<OrrenDatabaseEditingCell | null>(gridScopeKey, null);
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
  const tableColumnsRef = useRef(table.columns);
  tableColumnsRef.current = table.columns;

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

  const effectiveSortCol = useMemo(
    () => resolveDatabaseSortColumn(table.columns, sortCol),
    [table.columns, sortCol]
  );

  const load = useCallback(
    async (
      cursor?: string,
      overrides?: {
        filters?: OrrenDatabaseFilterRow[];
        filterJoin?: "and" | "or";
        sortCol?: string;
        sortDir?: "asc" | "desc";
      }
    ) => {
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
        const cols = tableColumnsRef.current;
        const activeFilters = overrides?.filters ?? appliedFilters;
        const activeJoin = overrides?.filterJoin ?? appliedFilterJoin;
        const activeSortCol = resolveDatabaseSortColumn(
          cols,
          overrides?.sortCol ?? effectiveSortCol
        );
        const activeSortDir = overrides?.sortDir ?? sortDir;
        const where = buildDatabaseWhereClause(activeFilters, activeJoin, cols);
        const res = await capturedClient.queryDatabaseTable(capturedDbId, capturedTableId, {
          where,
          orderBy: [{ column: activeSortCol, direction: activeSortDir }],
          limit: 50,
          cursor,
          includeTotalCount: true,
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
    [
      appliedFilterJoin, appliedFilters, client, databaseId, effectiveSortCol,
      setError, setLoading, setResult, sortDir, table._id,
    ]
  );

  useEffect(() => {
    if (!client || designPreview || isClientAuthInvalidated(client)) {
      setLoading(false);
      return;
    }
    void load(undefined);
    return () => { loadSeqRef.current += 1; };
  }, [authIdentityKey, client, designPreview, load, refreshSignal, setLoading]);

  const handleSortColumn = (colName: string) => {
    const nextDir: "asc" | "desc" =
      sortCol === colName ? (sortDir === "asc" ? "desc" : "asc") : "asc";
    setSortCol(colName);
    setSortDir(nextDir);
    setCursorHistory(INITIAL_CURSORS);
    setPageIdx(0);
  };

  const handleRunQuery = () => {
    setAppliedFilters(filters);
    setAppliedFilterJoin(filterJoin);
    setCursorHistory(INITIAL_CURSORS);
    setPageIdx(0);
    void load(undefined, { filters, filterJoin });
  };

  const handlePrevPage = () => {
    const prevIdx = Math.max(0, pageIdx - 1);
    setPageIdx(prevIdx);
    void load(cursorHistory[prevIdx]);
  };

  const handleNextPage = () => {
    if (!result?.nextCursor) return;
    const nextHist = [...cursorHistory.slice(0, pageIdx + 1), result.nextCursor];
    setCursorHistory(nextHist);
    setPageIdx(nextHist.length - 1);
    void load(result.nextCursor);
  };

  const { handleInsert, handleCommitEdit, handleDeleteRow } =
    useDatabaseTableGridMutations({
      client, databaseId, table, draftRow, editingCell, cursorHistory, pageIdx,
      setAddingRow, setDraftRow, setCursorHistory, setPageIdx, setEditingCell, setError,
      load, mountedRef, authIdentityKeyRef, scopeSeqRef, tableScopeRef, designPreviewRef,
    });

  return {
    result, loading, error, filters, setFilters, filterJoin, setFilterJoin,
    sortCol, sortDir, pageIdx, cursorHistory, editingCell, setEditingCell,
    addingRow, setAddingRow, draftRow, setDraftRow, load,
    handleSortColumn, handleRunQuery, handlePrevPage, handleNextPage,
    handleInsert, handleCommitEdit, handleDeleteRow,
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
    filters,
    setFilters,
    filterJoin,
    setFilterJoin,
    sortCol,
    sortDir,
    pageIdx,
    cursorHistory,
    editingCell,
    setEditingCell,
    addingRow,
    setAddingRow,
    draftRow,
    setDraftRow,
    load,
    handleSortColumn,
    handleRunQuery,
    handlePrevPage,
    handleNextPage,
    handleInsert,
    handleCommitEdit,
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
    <OrrenDatabaseDataGrid
      columns={table.columns}
      permissions={table.permissions}
      rowsResult={result}
      loadingRows={loading}
      filters={filters}
      filterJoin={filterJoin}
      sortCol={sortCol}
      sortDir={sortDir}
      pageIdx={pageIdx}
      editingCell={editingCell}
      onChangeFilters={setFilters}
      onChangeFilterJoin={setFilterJoin}
      onSortColumn={handleSortColumn}
      onRunQuery={handleRunQuery}
      onRefresh={() => void load(cursorHistory[pageIdx])}
      onPrevPage={handlePrevPage}
      onNextPage={handleNextPage}
      onOpenAddRow={() => setAddingRow((v) => !v)}
      onStartEdit={setEditingCell}
      onChangeEditValue={(value) =>
        setEditingCell((prev) => (prev ? { ...prev, value } : null))
      }
      onCommitEdit={() => void handleCommitEdit()}
      onCancelEdit={() => setEditingCell(null)}
      onDeleteRow={handleDeleteRow}
      topSlot={
        <>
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
            <div className="border-b px-3 py-2 text-xs text-red-500" style={{ borderColor: "var(--orren-border)" }}>
              {error}
            </div>
          )}
        </>
      }
    />
  );
}

export interface OrrenDatabasePanelSummary {
  databaseId: string;
  databaseName: string;
  tableName?: string;
}

export interface OrrenDatabasePanelProps {
  client: OrrenRestClient;
  databaseId: string;
  initialTableId?: string | null;
  refreshSignal?: number;
  authIdentityKey?: string;
  onClose?: () => void;
  /** Controls supplied by a host that can minimize or expand this panel. */
  windowControls?: React.ReactNode;
  onSummaryChange?: (summary: OrrenDatabasePanelSummary) => void;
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
      setSelectedTableId((curr) => {
        if (curr) {
          const match = res.tables.find((t) => t._id === curr || t.slug === curr);
          if (match) return match._id;
        }
        return res.tables[0]?._id ?? null;
      });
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
  windowControls,
  onSummaryChange,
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
    tables.find((t) => t._id === selectedTableId || t.slug === selectedTableId) ??
    tables[0] ??
    null;

  useEffect(() => {
    if (!onSummaryChange) return;
    onSummaryChange({
      databaseId,
      databaseName: database?.name ?? "Database",
      tableName: activeTable?.name,
    });
  }, [activeTable?.name, database?.name, databaseId, onSummaryChange]);

  return (
    <div className={cn("orren-database-panel", className)}>
      <div className="orren-artifact-panel-header orren-database-panel-header">
        <div className="orren-artifact-panel-title-row">
          <div className="orren-artifact-panel-type-icon">
            <Database size={15} />
          </div>
          <h2 className="orren-artifact-title-static">
            {database?.name ?? "Database"}
          </h2>
          {activeTable && tables.length <= 1 && (
            <span className="orren-artifact-rev-badge">{activeTable.name}</span>
          )}
        </div>

        <div className="orren-artifact-panel-controls">
          <div className="orren-artifact-mode-switch" role="tablist">
            {(["data", "schema", "snapshots"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  "orren-artifact-mode-btn capitalize",
                  tab === t && "is-active"
                )}
              >
                {t}
              </button>
            ))}
          </div>

          {(windowControls || onClose) && (
            <div className="orren-artifact-window-controls">
              {windowControls}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="orren-icon-btn"
                  aria-label="Close database panel"
                  title="Close database panel"
                >
                  <X size={15} />
                </button>
              )}
            </div>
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
          className="orren-database-table-tabs flex gap-1 overflow-x-auto border-b px-3 py-1.5"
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
                    ? "var(--orren-primary, var(--orren-accent))"
                    : "var(--orren-border)",
              }}
            >
              <Table2 className="size-3" /> {t.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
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
