"use client";

import React, { useState } from "react";
import {
  Download,
  Filter,
  Hash,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { isSafeExternalUrl } from "@westinlet/orren-core";

export type OrrenDatabaseFilterOperator =
  | "eq"
  | "neq"
  | "icontains"
  | "starts_with"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "array_contains"
  | "is_null"
  | "is_not_null";

export interface OrrenDatabaseFilterRow {
  id: string;
  column: string;
  op: OrrenDatabaseFilterOperator;
  value: string;
}

export interface OrrenDatabaseEditingCell {
  rowId: string;
  column: string;
  value: string;
}

export interface OrrenDatabaseGridColumn {
  columnId: string;
  name: string;
  displayName: string;
  type: string;
  options?: string[];
}

export interface OrrenDatabaseGridPermissions {
  read?: boolean;
  insert?: boolean;
  update?: boolean;
  delete?: boolean;
}

export interface OrrenDatabaseGridRowsResult {
  rows: Array<Record<string, unknown>>;
  rowsReturned?: number;
  totalCount?: number;
  hasMore: boolean;
  nextCursor?: string | null;
  execMs?: number;
}

export const ORREN_DATABASE_FILTER_OPERATORS: ReadonlyArray<{
  value: OrrenDatabaseFilterOperator;
  label: string;
}> = [
  { value: "eq", label: "=" },
  { value: "neq", label: "!=" },
  { value: "icontains", label: "contains" },
  { value: "starts_with", label: "starts with" },
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" },
  { value: "array_contains", label: "has tag" },
  { value: "is_null", label: "is empty" },
  { value: "is_not_null", label: "is not empty" },
];

export function resolveDatabaseSortColumn(
  columns: ReadonlyArray<Pick<OrrenDatabaseGridColumn, "name">>,
  sortCol: string
): string {
  const validCols = new Set([
    "_id",
    "_created_at",
    "_updated_at",
    "_created_by",
    ...columns.map((c) => c.name),
  ]);
  return validCols.has(sortCol) ? sortCol : "_created_at";
}

export function buildDatabaseWhereClause(
  filters: readonly OrrenDatabaseFilterRow[],
  filterJoin: "and" | "or",
  columns: ReadonlyArray<Pick<OrrenDatabaseGridColumn, "name" | "type">>
): Record<string, unknown> | undefined {
  const valid = filters.filter(
    (f) =>
      f.column &&
      (f.op === "is_null" || f.op === "is_not_null" || f.value.trim() !== "")
  );
  if (valid.length === 0) return undefined;
  return {
    op: filterJoin,
    conditions: valid.map((f) => {
      const col = columns.find((c) => c.name === f.column);
      let parsedVal: unknown = f.value;
      if (col?.type === "integer" || col?.type === "number") {
        const n = Number(f.value);
        if (Number.isFinite(n)) parsedVal = n;
      } else if (col?.type === "boolean") {
        parsedVal = f.value.toLowerCase() === "true";
      }
      return {
        column: f.column,
        op: f.op,
        ...(f.op === "is_null" || f.op === "is_not_null"
          ? {}
          : { value: parsedVal }),
      };
    }),
  };
}

export interface OrrenDatabaseTextSegment {
  type: "text" | "link";
  text: string;
  href?: string;
}

const URL_TOKEN_REGEX = /https?:\/\/[^\s<>"]+[^\s<>"{}|\\^`[\]]*/gi;
const TRAILING_PUNCT_REGEX = /[.,;:!?'"\])}>]+$/;

function trimBalancedUrlSuffix(raw: string): string {
  let url = raw;
  while (url.length > 0) {
    const match = TRAILING_PUNCT_REGEX.exec(url);
    if (!match) break;
    const ch = url[url.length - 1]!;
    if (ch === ")") {
      const opens = (url.match(/\(/g) ?? []).length;
      const closes = (url.match(/\)/g) ?? []).length;
      if (closes <= opens) break;
    } else if (ch === "]") {
      const opens = (url.match(/\[/g) ?? []).length;
      const closes = (url.match(/\]/g) ?? []).length;
      if (closes <= opens) break;
    }
    url = url.slice(0, -1);
  }
  return url;
}

export function splitTextWithLinks(value: string): OrrenDatabaseTextSegment[] {
  if (!value || (!value.includes("http://") && !value.includes("https://"))) {
    return [{ type: "text", text: value }];
  }
  const segments: OrrenDatabaseTextSegment[] = [];
  let cursor = 0;
  URL_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_TOKEN_REGEX.exec(value)) !== null) {
    const start = match.index;
    const raw = match[0];
    const cleaned = trimBalancedUrlSuffix(raw);
    if (!cleaned || !isSafeExternalUrl(cleaned)) continue;
    if (start > cursor) {
      segments.push({ type: "text", text: value.slice(cursor, start) });
    }
    segments.push({ type: "link", text: cleaned, href: cleaned });
    cursor = start + cleaned.length;
  }
  if (cursor < value.length) {
    segments.push({ type: "text", text: value.slice(cursor) });
  }
  return segments.length > 0 ? segments : [{ type: "text", text: value }];
}

function renderCellDisplayValue(
  displayVal: string,
  colType: string
): React.ReactNode {
  if (!displayVal) {
    return <span className="opacity-40">—</span>;
  }
  if (colType !== "text" && colType !== "url") {
    return displayVal;
  }
  const segments = splitTextWithLinks(displayVal);
  if (segments.length === 1 && segments[0]?.type === "text") {
    return displayVal;
  }
  return segments.map((seg, idx) =>
    seg.type === "link" && seg.href ? (
      <a
        key={idx}
        href={seg.href}
        target="_blank"
        rel="noopener noreferrer"
        className="orren-db-grid-link text-primary underline underline-offset-2 hover:opacity-80"
        onClick={(e) => e.stopPropagation()}
      >
        {seg.text}
      </a>
    ) : (
      <React.Fragment key={idx}>{seg.text}</React.Fragment>
    )
  );
}

export interface OrrenDatabaseDataGridProps {
  columns: ReadonlyArray<OrrenDatabaseGridColumn>;
  permissions?: OrrenDatabaseGridPermissions;
  rowsResult: OrrenDatabaseGridRowsResult | null;
  loadingRows: boolean;
  filters: OrrenDatabaseFilterRow[];
  filterJoin: "and" | "or";
  sortCol: string;
  sortDir: "asc" | "desc";
  pageIdx: number;
  editingCell: OrrenDatabaseEditingCell | null;
  onChangeFilters: (next: OrrenDatabaseFilterRow[]) => void;
  onChangeFilterJoin: (join: "and" | "or") => void;
  onSortColumn: (colName: string) => void;
  onRunQuery: () => void;
  onRefresh: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onOpenAddRow?: () => void;
  onOpenImport?: () => void;
  onExportCsv?: () => void;
  onStartEdit?: (cell: OrrenDatabaseEditingCell) => void;
  onChangeEditValue?: (value: string) => void;
  onCommitEdit?: () => void;
  onCancelEdit?: () => void;
  onDeleteRow?: (rowId: string) => void;
  defaultShowRowId?: boolean;
  topSlot?: React.ReactNode;
}

function DatabaseDataFilterBar({
  columns,
  permissions,
  filters,
  filterJoin,
  showRowId,
  onToggleRowId,
  onChangeFilters,
  onChangeFilterJoin,
  onRunQuery,
  onRefresh,
  onOpenAddRow,
  onOpenImport,
  onExportCsv,
}: {
  columns: ReadonlyArray<OrrenDatabaseGridColumn>;
  permissions?: OrrenDatabaseGridPermissions;
  filters: OrrenDatabaseFilterRow[];
  filterJoin: "and" | "or";
  showRowId: boolean;
  onToggleRowId: () => void;
  onChangeFilters: (next: OrrenDatabaseFilterRow[]) => void;
  onChangeFilterJoin: (join: "and" | "or") => void;
  onRunQuery: () => void;
  onRefresh: () => void;
  onOpenAddRow?: () => void;
  onOpenImport?: () => void;
  onExportCsv?: () => void;
}) {
  return (
    <div className="orren-db-grid-toolbar space-y-2 border-b bg-muted/20 px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="orren-db-grid-btn orren-db-grid-btn-outline inline-flex h-7 items-center rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
            onClick={() =>
              onChangeFilters([
                ...filters,
                {
                  id: `${Date.now()}_${Math.random()}`,
                  column: columns[0]?.name ?? "_id",
                  op: "icontains",
                  value: "",
                },
              ])
            }
          >
            <Filter className="mr-1 size-3" /> Add Filter
          </button>
          {filters.length > 1 && (
            <select
              className="orren-db-grid-select h-7 rounded border bg-background px-1.5 text-xs"
              value={filterJoin}
              onChange={(e) =>
                onChangeFilterJoin(e.target.value === "or" ? "or" : "and")
              }
            >
              <option value="and">AND</option>
              <option value="or">OR</option>
            </select>
          )}
          {filters.length > 0 && (
            <button
              type="button"
              className="orren-db-grid-btn orren-db-grid-btn-primary inline-flex h-7 items-center rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition hover:opacity-90"
              onClick={onRunQuery}
            >
              Run Query
            </button>
          )}
          <button
            type="button"
            className="orren-db-grid-btn orren-db-grid-btn-ghost inline-flex h-7 items-center rounded-md px-2 text-xs transition hover:bg-muted"
            onClick={onRefresh}
            aria-label="Refresh rows"
            title="Refresh rows"
          >
            <RefreshCw className="size-3.5" />
          </button>
          <button
            type="button"
            className={
              showRowId
                ? "orren-db-grid-btn orren-db-grid-btn-outline inline-flex h-7 items-center gap-1 rounded-md border bg-muted px-2 font-mono text-[11px] font-medium transition"
                : "orren-db-grid-btn orren-db-grid-btn-ghost inline-flex h-7 items-center gap-1 rounded-md px-2 font-mono text-[11px] transition hover:bg-muted"
            }
            onClick={onToggleRowId}
            aria-pressed={showRowId}
            aria-label={showRowId ? "Hide row IDs" : "Show row IDs"}
            title={showRowId ? "Hide row IDs" : "Show row IDs"}
          >
            <Hash className="size-3" />
            <span>ID</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {permissions?.insert && onOpenAddRow && (
            <button
              type="button"
              className="orren-db-grid-btn orren-db-grid-btn-primary inline-flex h-7 items-center rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition hover:opacity-90"
              onClick={onOpenAddRow}
            >
              <Plus className="mr-1 size-3" /> Row
            </button>
          )}
          {permissions?.insert && onOpenImport && (
            <button
              type="button"
              className="orren-db-grid-btn orren-db-grid-btn-outline inline-flex h-7 items-center rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
              onClick={onOpenImport}
            >
              <Upload className="mr-1 size-3" /> Import
            </button>
          )}
          {onExportCsv && (
            <button
              type="button"
              className="orren-db-grid-btn orren-db-grid-btn-outline inline-flex h-7 items-center rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
              onClick={onExportCsv}
            >
              <Download className="mr-1 size-3" /> CSV
            </button>
          )}
        </div>
      </div>

      {filters.map((f, idx) => (
        <div key={f.id} className="flex flex-wrap items-center gap-1.5">
          <select
            className="orren-db-grid-select h-7 rounded border bg-background px-2 font-mono text-xs"
            value={f.column}
            onChange={(e) => {
              const next = [...filters];
              next[idx] = { ...f, column: e.target.value };
              onChangeFilters(next);
            }}
          >
            <option value="_id">_id</option>
            <option value="_created_by">_created_by</option>
            {columns.map((c) => (
              <option key={c.columnId} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="orren-db-grid-select h-7 rounded border bg-background px-2 text-xs"
            value={f.op}
            onChange={(e) => {
              const next = [...filters];
              next[idx] = {
                ...f,
                op: e.target.value as OrrenDatabaseFilterOperator,
              };
              onChangeFilters(next);
            }}
          >
            {ORREN_DATABASE_FILTER_OPERATORS.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </select>
          {f.op !== "is_null" && f.op !== "is_not_null" && (
            <input
              className="orren-db-grid-input h-7 w-44 rounded border bg-background px-2 text-xs"
              value={f.value}
              placeholder="Filter value…"
              onChange={(e) => {
                const next = [...filters];
                next[idx] = { ...f, value: e.target.value };
                onChangeFilters(next);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") onRunQuery();
              }}
            />
          )}
          <button
            type="button"
            className="orren-db-grid-btn orren-db-grid-btn-ghost inline-flex size-7 items-center justify-center rounded-md transition hover:bg-muted"
            aria-label="Remove filter"
            onClick={() => onChangeFilters(filters.filter((x) => x.id !== f.id))}
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

function DatabaseDataGridRow({
  row,
  columns,
  permissions,
  showRowId,
  editingCell,
  onStartEdit,
  onChangeEditValue,
  onCommitEdit,
  onCancelEdit,
  onDeleteRow,
}: {
  row: Record<string, unknown>;
  columns: ReadonlyArray<OrrenDatabaseGridColumn>;
  permissions?: OrrenDatabaseGridPermissions;
  showRowId: boolean;
  editingCell: OrrenDatabaseEditingCell | null;
  onStartEdit?: (cell: OrrenDatabaseEditingCell) => void;
  onChangeEditValue?: (value: string) => void;
  onCommitEdit?: () => void;
  onCancelEdit?: () => void;
  onDeleteRow?: (rowId: string) => void;
}) {
  const rowId = String(row._id);

  return (
    <tr className="orren-db-grid-row hover:bg-muted/30">
      {showRowId && (
        <td className="orren-db-grid-cell orren-db-grid-id-cell whitespace-nowrap border-r px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
          {rowId.slice(0, 14)}…
        </td>
      )}
      {columns.map((col) => {
        const rawVal = row[col.name];
        const displayVal =
          rawVal === null || rawVal === undefined
            ? ""
            : typeof rawVal === "object"
              ? JSON.stringify(rawVal)
              : String(rawVal);
        const isEditing =
          editingCell?.rowId === rowId && editingCell.column === col.name;

        return (
          <td
            key={col.columnId}
            className="orren-db-grid-cell max-w-[260px] truncate border-r px-3 py-1.5"
            onDoubleClick={() => {
              if (!permissions?.update || !onStartEdit) return;
              onStartEdit({
                rowId,
                column: col.name,
                value: displayVal,
              });
            }}
          >
            {isEditing ? (
              col.type === "select" && col.options && col.options.length > 0 ? (
                <select
                  autoFocus
                  className="orren-db-grid-select h-6 w-full rounded border bg-background px-1 text-xs"
                  value={editingCell.value}
                  onChange={(e) => onChangeEditValue?.(e.target.value)}
                  onBlur={() => onCommitEdit?.()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      onCommitEdit?.();
                    } else if (e.key === "Escape") {
                      onCancelEdit?.();
                    }
                  }}
                >
                  <option value="">—</option>
                  {col.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  autoFocus
                  className="orren-db-grid-input h-6 w-full rounded border bg-background px-1.5 text-xs"
                  value={editingCell.value}
                  onChange={(e) => onChangeEditValue?.(e.target.value)}
                  onBlur={() => onCommitEdit?.()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      onCommitEdit?.();
                    } else if (e.key === "Escape") {
                      onCancelEdit?.();
                    }
                  }}
                />
              )
            ) : (
              renderCellDisplayValue(displayVal, col.type)
            )}
          </td>
        );
      })}
      {permissions?.delete && onDeleteRow && (
        <td className="orren-db-grid-cell px-2 py-1 text-right">
          <button
            type="button"
            onClick={() => onDeleteRow(rowId)}
            aria-label="Delete row"
            className="orren-db-grid-delete-btn text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" />
          </button>
        </td>
      )}
    </tr>
  );
}

export function OrrenDatabaseDataGrid({
  columns,
  permissions,
  rowsResult,
  loadingRows,
  filters,
  filterJoin,
  sortCol,
  sortDir,
  pageIdx,
  editingCell,
  onChangeFilters,
  onChangeFilterJoin,
  onSortColumn,
  onRunQuery,
  onRefresh,
  onPrevPage,
  onNextPage,
  onOpenAddRow,
  onOpenImport,
  onExportCsv,
  onStartEdit,
  onChangeEditValue,
  onCommitEdit,
  onCancelEdit,
  onDeleteRow,
  defaultShowRowId = false,
  topSlot,
}: OrrenDatabaseDataGridProps) {
  const [showRowId, setShowRowId] = useState(defaultShowRowId);
  const rows = rowsResult?.rows ?? [];
  const rowsShown = rowsResult?.rowsReturned ?? rows.length;
  const totalColSpan =
    columns.length + (showRowId ? 1 : 0) + (permissions?.delete && onDeleteRow ? 1 : 0);

  return (
    <div className="orren-db-grid flex h-full min-h-0 flex-1 flex-col">
      <DatabaseDataFilterBar
        columns={columns}
        permissions={permissions}
        filters={filters}
        filterJoin={filterJoin}
        showRowId={showRowId}
        onToggleRowId={() => setShowRowId((v) => !v)}
        onChangeFilters={onChangeFilters}
        onChangeFilterJoin={onChangeFilterJoin}
        onRunQuery={onRunQuery}
        onRefresh={onRefresh}
        onOpenAddRow={onOpenAddRow}
        onOpenImport={onOpenImport}
        onExportCsv={onExportCsv}
      />

      {topSlot}

      <div className="orren-db-grid-scroll min-h-0 flex-1 overflow-auto">
        {loadingRows ? (
          <div className="orren-db-grid-empty flex items-center justify-center p-10 text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Loading rows…
          </div>
        ) : (
          <table className="orren-db-grid-table w-full border-collapse text-left text-xs">
            <thead className="orren-db-grid-thead sticky top-0 z-10 border-b bg-muted/60 backdrop-blur">
              <tr>
                {showRowId && (
                  <th
                    className="orren-db-grid-th cursor-pointer whitespace-nowrap border-r px-3 py-2 font-mono text-[11px] text-muted-foreground hover:bg-muted"
                    onClick={() => onSortColumn("_id")}
                    aria-sort={
                      sortCol === "_id"
                        ? sortDir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    _id
                    {sortCol === "_id" ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                  </th>
                )}
                {columns.map((col) => (
                  <th
                    key={col.columnId}
                    className="orren-db-grid-th cursor-pointer whitespace-nowrap border-r px-3 py-2 font-medium hover:bg-muted"
                    onClick={() => onSortColumn(col.name)}
                    aria-sort={
                      sortCol === col.name
                        ? sortDir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <span>{col.displayName}</span>
                    <span className="orren-db-grid-col-type ml-1.5 font-mono text-[10px] text-muted-foreground">
                      {col.type}
                      {sortCol === col.name
                        ? sortDir === "asc"
                          ? " ↑"
                          : " ↓"
                        : ""}
                    </span>
                  </th>
                ))}
                {permissions?.delete && onDeleteRow && (
                  <th className="orren-db-grid-th w-10 px-2 py-2" />
                )}
              </tr>
            </thead>
            <tbody className="orren-db-grid-tbody divide-y">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, totalColSpan)}
                    className="orren-db-grid-empty px-4 py-10 text-center text-muted-foreground"
                  >
                    No matching rows.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <DatabaseDataGridRow
                    key={String(row._id)}
                    row={row}
                    columns={columns}
                    permissions={permissions}
                    showRowId={showRowId}
                    editingCell={editingCell}
                    onStartEdit={onStartEdit}
                    onChangeEditValue={onChangeEditValue}
                    onCommitEdit={onCommitEdit}
                    onCancelEdit={onCancelEdit}
                    onDeleteRow={onDeleteRow}
                  />
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      <div className="orren-db-grid-footer flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
        <div>
          Showing {rowsShown}
          {rowsResult?.totalCount !== undefined
            ? ` of ${rowsResult.totalCount.toLocaleString()} rows`
            : " rows"}
          {typeof rowsResult?.execMs === "number"
            ? ` · ${Math.round(rowsResult.execMs)}ms`
            : ""}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="orren-db-grid-btn orren-db-grid-btn-outline inline-flex h-7 items-center rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
            disabled={pageIdx === 0 || loadingRows}
            onClick={onPrevPage}
          >
            Previous
          </button>
          <button
            type="button"
            className="orren-db-grid-btn orren-db-grid-btn-outline inline-flex h-7 items-center rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
            disabled={!rowsResult?.hasMore || loadingRows}
            onClick={onNextPage}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
