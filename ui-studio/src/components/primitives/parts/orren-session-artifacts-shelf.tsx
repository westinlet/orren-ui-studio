"use client";

import React, { useMemo, useState } from "react";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Table2,
  Users,
  X,
} from "lucide-react";
import type { OrrenArtifactSummary } from "../../../types";
import { cn } from "../../../lib/utils";
import {
  formatArtifactFolder,
  formatArtifactImageDims,
  formatDatabaseRowCount,
  formatRelativeArtifactTime,
  isArtifactInSession,
  type ArtifactPickerPartition,
  type ArtifactPickerScope,
  type PickerDatabaseTableItem,
} from "../../../lib/artifacts-picker";

export interface OrrenSessionArtifactsShelfProps {
  loading: boolean;
  partition: ArtifactPickerPartition;
  scope: ArtifactPickerScope;
  query: string;
  allowArtifacts?: boolean;
  allowDatabases?: boolean;
  activeSessionId: string | null;
  activeArtifactId: string | null;
  activeDatabaseId?: string | null;
  activeTableId?: string | null;
  referencedIds: ReadonlySet<string>;
  onScopeChange: (scope: ArtifactPickerScope) => void;
  onQueryChange: (query: string) => void;
  onSelect: (artifactId: string) => void;
  onSelectDatabaseTable?: (databaseId: string, tableId: string | null) => void;
  onCreatePage: () => void | Promise<void>;
  onClosePanel: () => void;
}

type PeekTarget =
  | { kind: "artifact"; item: OrrenArtifactSummary }
  | { kind: "table"; item: PickerDatabaseTableItem };

type HoverTarget =
  | { kind: "artifact"; id: string }
  | { kind: "table"; key: string }
  | null;

function isTableRowActive(
  table: PickerDatabaseTableItem,
  activeDatabaseId: string | null | undefined,
  activeTableId: string | null | undefined
): boolean {
  if (!activeDatabaseId || activeDatabaseId !== table.databaseId) return false;
  if (table.tableId === null || !activeTableId) return true;
  return activeTableId === table.tableId || activeTableId === table.tableSlug;
}

function ShelfImageThumb({
  item,
  failed,
  onFail,
  mini = false,
}: {
  item: OrrenArtifactSummary;
  failed: boolean;
  onFail: (id: string) => void;
  mini?: boolean;
}) {
  if (item.previewUrl && !failed) {
    return (
      <img
        src={item.previewUrl}
        alt={item.title}
        loading="lazy"
        onError={() => onFail(item._id)}
      />
    );
  }
  return (
    <span className="orren-artifacts-img-fallback" aria-hidden="true">
      <ImageIcon size={mini ? 12 : 20} />
    </span>
  );
}

function ShelfPeekFooter({
  target,
  failedImages,
  onImageFail,
}: {
  target: PeekTarget | null;
  failedImages: ReadonlySet<string>;
  onImageFail: (id: string) => void;
}) {
  if (!target) return null;

  if (target.kind === "table") {
    const t = target.item;
    const title =
      t.tableId && t.databaseName && t.databaseName !== t.tableName
        ? `${t.databaseName} / ${t.tableName}`
        : t.tableName;
    const rowLabel = formatDatabaseRowCount(t.rowCountEstimate);
    const scopeLabel =
      t.databaseScope === "organization"
        ? "Organization"
        : t.databaseScope === "personal"
          ? "Personal"
          : null;
    const rel = formatRelativeArtifactTime(t.updatedAt);
    const subtitle =
      [t.sessionSubtitle, rowLabel, scopeLabel, rel]
        .filter(Boolean)
        .join(" · ") || t.databaseName;
    const badge =
      typeof t.schemaVersion === "number" && t.schemaVersion > 0
        ? `v${t.schemaVersion}`
        : t.databaseScope === "organization"
          ? "Org"
          : null;

    return (
      <div className="orren-artifacts-peek" data-testid="artifacts-shelf-peek">
        <span className="orren-artifacts-type-badge is-table" aria-hidden="true">
          <Table2 size={12} />
        </span>
        <div className="orren-artifacts-peek-text">
          <span className="orren-artifacts-peek-title orren-truncate">
            {title}
          </span>
          <span className="orren-artifacts-peek-sub orren-truncate">
            {subtitle}
          </span>
        </div>
        {badge && <span className="orren-artifact-rev-badge">{badge}</span>}
      </div>
    );
  }

  const item = target.item;
  const isPage = item.type !== "image";
  const dims = !isPage ? formatArtifactImageDims(item) : null;
  const subtitle = isPage
    ? item.snippet?.trim() || formatArtifactFolder(item.path)
    : [dims, item.imagePrompt?.trim() || item.imageModel]
        .filter(Boolean)
        .join(" · ") || formatArtifactFolder(item.path);
  const badge = isPage ? `v${item.revision}` : item.aspectRatio || dims;

  return (
    <div className="orren-artifacts-peek" data-testid="artifacts-shelf-peek">
      {isPage ? (
        <span className="orren-artifacts-type-badge is-page" aria-hidden="true">
          <FileText size={12} />
        </span>
      ) : (
        <span className="orren-artifacts-thumb-mini">
          <ShelfImageThumb
            item={item}
            failed={failedImages.has(item._id)}
            onFail={onImageFail}
            mini
          />
        </span>
      )}
      <div className="orren-artifacts-peek-text">
        <span className="orren-artifacts-peek-title orren-truncate">
          {item.title}
        </span>
        <span className="orren-artifacts-peek-sub orren-truncate">
          {subtitle}
        </span>
      </div>
      {badge && <span className="orren-artifact-rev-badge">{badge}</span>}
    </div>
  );
}

function ShelfEmptyState({
  scope,
  query,
  allowArtifacts,
  allTotalCount,
  onScopeChange,
  onQueryChange,
  onCreatePage,
}: {
  scope: ArtifactPickerScope;
  query: string;
  allowArtifacts: boolean;
  allTotalCount: number;
  onScopeChange: (scope: ArtifactPickerScope) => void;
  onQueryChange: (query: string) => void;
  onCreatePage: () => void;
}) {
  const hasQuery = query.trim().length > 0;
  const heading = hasQuery
    ? allowArtifacts
      ? "No matching artifacts"
      : "No matching tables"
    : scope === "session"
      ? allowArtifacts
        ? "No artifacts in this chat yet"
        : "No tables in this chat yet"
      : allowArtifacts
        ? "No artifacts yet"
        : "No tables yet";

  return (
    <div className="orren-artifacts-empty-box" data-testid="artifacts-shelf-empty">
      <span
        className={cn(
          "orren-artifacts-type-badge is-lg",
          allowArtifacts ? "is-page" : "is-table"
        )}
        aria-hidden="true"
      >
        {allowArtifacts ? <FileText size={16} /> : <Table2 size={16} />}
      </span>
      <div className="orren-artifacts-empty-title">{heading}</div>
      <div className="orren-artifacts-empty-actions">
        {hasQuery ? (
          <button
            type="button"
            className="orren-subtle-btn"
            onClick={() => onQueryChange("")}
          >
            Clear search
          </button>
        ) : allowArtifacts ? (
          <button
            type="button"
            className="orren-primary-btn"
            onClick={onCreatePage}
          >
            <Plus size={12} /> New Page
          </button>
        ) : null}
        {scope === "session" && allTotalCount > 0 && (
          <button
            type="button"
            className="orren-subtle-btn"
            data-testid="artifacts-show-all-btn"
            onClick={() => onScopeChange("all")}
          >
            Show all ({allTotalCount})
          </button>
        )}
      </div>
    </div>
  );
}

function ShelfTablesList({
  tables,
  showSectionDivider,
  activeDatabaseId,
  activeTableId,
  onHoverTable,
  onSelectDatabaseTable,
}: {
  tables: PickerDatabaseTableItem[];
  showSectionDivider: boolean;
  activeDatabaseId?: string | null;
  activeTableId?: string | null;
  onHoverTable: (key: string) => void;
  onSelectDatabaseTable?: (databaseId: string, tableId: string | null) => void;
}) {
  if (tables.length === 0) return null;

  return (
    <>
      {showSectionDivider && (
        <div
          className="orren-artifacts-picker-divider"
          data-testid="artifacts-shelf-tables-heading"
        >
          <Table2 size={11} aria-hidden="true" />
          <span>Tables</span>
          <span className="orren-artifacts-col-count">{tables.length}</span>
        </div>
      )}
      {tables.map((t) => {
        const isActive = isTableRowActive(t, activeDatabaseId, activeTableId);
        const rowBadge =
          formatDatabaseRowCount(t.rowCountEstimate) ??
          (t.databaseScope === "organization" ? "Org" : null);
        const rel = formatRelativeArtifactTime(t.updatedAt);
        const metaParts: string[] = [];
        if (t.tableId !== null || t.databaseName !== t.tableName) {
          metaParts.push(t.databaseName);
        }
        if (t.sessionSubtitle) {
          metaParts.push(t.sessionSubtitle);
        } else if (rel) {
          metaParts.push(rel);
        }

        return (
          <button
            key={t.key}
            type="button"
            className={cn("orren-artifacts-page-row", isActive && "is-active")}
            data-testid="artifacts-shelf-table-row"
            data-database-id={t.databaseId}
            data-table-id={t.tableId ?? ""}
            onMouseEnter={() => onHoverTable(t.key)}
            onFocus={() => onHoverTable(t.key)}
            onClick={() => onSelectDatabaseTable?.(t.databaseId, t.tableId)}
          >
            <span
              className="orren-artifacts-type-badge is-table"
              aria-hidden="true"
            >
              <Table2 size={12} />
            </span>
            <span className="orren-artifacts-row-info">
              <span className="orren-artifacts-row-title orren-truncate">
                {t.tableName}
              </span>
              <span className="orren-artifacts-row-meta orren-truncate">
                {t.inSession && (
                  <span
                    className="orren-artifacts-session-dot"
                    title="In this chat"
                  />
                )}
                {metaParts.map((part, idx) => (
                  <React.Fragment key={`${t.key}-meta-${idx}`}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{part}</span>
                  </React.Fragment>
                ))}
              </span>
            </span>
            {rowBadge && (
              <span className="orren-artifact-rev-badge">{rowBadge}</span>
            )}
          </button>
        );
      })}
    </>
  );
}

function ShelfPagesColumn({
  pages,
  tables,
  shared,
  allowArtifacts,
  allowDatabases,
  activeSessionId,
  activeArtifactId,
  activeDatabaseId,
  activeTableId,
  referencedIds,
  failedImages,
  onHoverArtifact,
  onHoverTable,
  onSelect,
  onSelectDatabaseTable,
  onImageFail,
}: {
  pages: OrrenArtifactSummary[];
  tables: PickerDatabaseTableItem[];
  shared: OrrenArtifactSummary[];
  allowArtifacts: boolean;
  allowDatabases: boolean;
  activeSessionId: string | null;
  activeArtifactId: string | null;
  activeDatabaseId?: string | null;
  activeTableId?: string | null;
  referencedIds: ReadonlySet<string>;
  failedImages: ReadonlySet<string>;
  onHoverArtifact: (id: string) => void;
  onHoverTable: (key: string) => void;
  onSelect: (id: string) => void;
  onSelectDatabaseTable?: (databaseId: string, tableId: string | null) => void;
  onImageFail: (id: string) => void;
}) {
  const tablesOnly = !allowArtifacts && allowDatabases;
  return (
    <div className="orren-artifacts-shelf-col is-pages">
      <div className="orren-artifacts-col-head">
        {tablesOnly ? (
          <>
            <Table2 size={12} aria-hidden="true" />
            <span>Tables</span>
            <span className="orren-artifacts-col-count">{tables.length}</span>
          </>
        ) : (
          <>
            <FileText size={12} aria-hidden="true" />
            <span>Pages</span>
            <span className="orren-artifacts-col-count">{pages.length}</span>
          </>
        )}
      </div>
      <div className="orren-artifacts-col-scroll">
        {allowArtifacts &&
          (pages.length === 0 ? (
            tables.length === 0 && shared.length === 0 ? (
              <div className="orren-artifacts-col-empty">
                No Pages in this view.
              </div>
            ) : null
          ) : (
            pages.map((p) => {
              const inSession = isArtifactInSession(
                p,
                activeSessionId,
                referencedIds
              );
              const folder = formatArtifactFolder(p.path);
              const rel = formatRelativeArtifactTime(p.updatedAt);
              return (
                <button
                  key={p._id}
                  type="button"
                  className={cn(
                    "orren-artifacts-page-row",
                    activeArtifactId === p._id && "is-active"
                  )}
                  onMouseEnter={() => onHoverArtifact(p._id)}
                  onFocus={() => onHoverArtifact(p._id)}
                  onClick={() => onSelect(p._id)}
                >
                  <span
                    className="orren-artifacts-type-badge is-page"
                    aria-hidden="true"
                  >
                    <FileText size={12} />
                  </span>
                  <span className="orren-artifacts-row-info">
                    <span className="orren-artifacts-row-title orren-truncate">
                      {p.title}
                    </span>
                    <span className="orren-artifacts-row-meta orren-truncate">
                      {inSession && (
                        <span
                          className="orren-artifacts-session-dot"
                          title="In this chat"
                        />
                      )}
                      <span>{folder}</span>
                      {rel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rel}</span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="orren-artifact-rev-badge">v{p.revision}</span>
                </button>
              );
            })
          ))}

        {allowDatabases && (
          <ShelfTablesList
            tables={tables}
            showSectionDivider={!tablesOnly}
            activeDatabaseId={activeDatabaseId}
            activeTableId={activeTableId}
            onHoverTable={onHoverTable}
            onSelectDatabaseTable={onSelectDatabaseTable}
          />
        )}

        {allowArtifacts && shared.length > 0 && (
          <>
            <div className="orren-artifacts-picker-divider">
              <Users size={11} aria-hidden="true" />
              <span>Shared with me</span>
              <span className="orren-artifacts-col-count">{shared.length}</span>
            </div>
            {shared.map((s) => {
              const isPage = s.type !== "image";
              const rel = formatRelativeArtifactTime(s.updatedAt);
              return (
                <button
                  key={s._id}
                  type="button"
                  className={cn(
                    "orren-artifacts-page-row",
                    activeArtifactId === s._id && "is-active"
                  )}
                  onMouseEnter={() => onHoverArtifact(s._id)}
                  onFocus={() => onHoverArtifact(s._id)}
                  onClick={() => onSelect(s._id)}
                >
                  {isPage ? (
                    <span
                      className="orren-artifacts-type-badge is-page"
                      aria-hidden="true"
                    >
                      <FileText size={12} />
                    </span>
                  ) : (
                    <span className="orren-artifacts-thumb-mini">
                      <ShelfImageThumb
                        item={s}
                        failed={failedImages.has(s._id)}
                        onFail={onImageFail}
                        mini
                      />
                    </span>
                  )}
                  <span className="orren-artifacts-row-info">
                    <span className="orren-artifacts-row-title orren-truncate">
                      {s.title}
                    </span>
                    <span className="orren-artifacts-row-meta orren-truncate">
                      <span>{s.ownerName || "Shared"}</span>
                      {rel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rel}</span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="orren-share-role-pill">
                    {s.effectiveRole}
                  </span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function ShelfImagesColumn({
  images,
  activeArtifactId,
  failedImages,
  onHover,
  onSelect,
  onImageFail,
}: {
  images: OrrenArtifactSummary[];
  activeArtifactId: string | null;
  failedImages: ReadonlySet<string>;
  onHover: (id: string) => void;
  onSelect: (id: string) => void;
  onImageFail: (id: string) => void;
}) {
  return (
    <div className="orren-artifacts-shelf-col is-images">
      <div className="orren-artifacts-col-head">
        <ImageIcon size={12} aria-hidden="true" />
        <span>Images</span>
        <span className="orren-artifacts-col-count">{images.length}</span>
      </div>
      <div className="orren-artifacts-col-scroll">
        {images.length === 0 ? (
          <div className="orren-artifacts-col-empty">No Images in this view.</div>
        ) : (
          <div className="orren-artifacts-img-wall">
            {images.map((img) => {
              const ratio = img.aspectRatio || formatArtifactImageDims(img);
              return (
                <button
                  key={img._id}
                  type="button"
                  className={cn(
                    "orren-artifacts-img-tile",
                    activeArtifactId === img._id && "is-active"
                  )}
                  title={img.title}
                  onMouseEnter={() => onHover(img._id)}
                  onFocus={() => onHover(img._id)}
                  onClick={() => onSelect(img._id)}
                >
                  <span className="orren-artifacts-img-frame">
                    <ShelfImageThumb
                      item={img}
                      failed={failedImages.has(img._id)}
                      onFail={onImageFail}
                    />
                    {ratio && (
                      <span className="orren-artifacts-img-dims">{ratio}</span>
                    )}
                  </span>
                  <span className="orren-artifacts-img-cap">{img.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function resolveShelfPeekTarget(params: {
  hovered: HoverTarget;
  pages: OrrenArtifactSummary[];
  tables: PickerDatabaseTableItem[];
  images: OrrenArtifactSummary[];
  shared: OrrenArtifactSummary[];
  activeArtifactId: string | null;
  activeDatabaseId?: string | null;
  activeTableId?: string | null;
}): PeekTarget | null {
  const {
    hovered,
    pages,
    tables,
    images,
    shared,
    activeArtifactId,
    activeDatabaseId,
    activeTableId,
  } = params;
  const allArtifacts = [...pages, ...images, ...shared];
  if (hovered?.kind === "table") {
    const matched = tables.find((t) => t.key === hovered.key);
    if (matched) return { kind: "table", item: matched };
  }
  if (hovered?.kind === "artifact") {
    const matched = allArtifacts.find((a) => a._id === hovered.id);
    if (matched) return { kind: "artifact", item: matched };
  }
  if (activeArtifactId) {
    const active = allArtifacts.find((a) => a._id === activeArtifactId);
    if (active) return { kind: "artifact", item: active };
  }
  if (activeDatabaseId) {
    const activeTbl = tables.find((t) =>
      isTableRowActive(t, activeDatabaseId, activeTableId)
    );
    if (activeTbl) return { kind: "table", item: activeTbl };
  }
  if (pages[0]) return { kind: "artifact", item: pages[0] };
  if (tables[0]) return { kind: "table", item: tables[0] };
  if (images[0]) return { kind: "artifact", item: images[0] };
  if (shared[0]) return { kind: "artifact", item: shared[0] };
  return null;
}

function ShelfSearchBar({
  query,
  scope,
  allowArtifacts,
  allowDatabases,
  onQueryChange,
  onScopeChange,
}: {
  query: string;
  scope: ArtifactPickerScope;
  allowArtifacts: boolean;
  allowDatabases: boolean;
  onQueryChange: (query: string) => void;
  onScopeChange: (scope: ArtifactPickerScope) => void;
}) {
  const searchPlaceholder =
    allowArtifacts && allowDatabases
      ? "Search pages, tables & images…"
      : allowArtifacts
        ? "Search pages & images…"
        : "Search tables…";

  return (
    <div className="orren-artifacts-search-bar">
      <label className="orren-artifacts-search-field">
        <Search size={13} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={allowArtifacts ? "Search artifacts" : "Search tables"}
          data-testid="artifacts-shelf-search"
        />
        {query && (
          <button
            type="button"
            className="orren-artifacts-search-clear"
            aria-label="Clear search"
            onClick={() => onQueryChange("")}
          >
            <X size={12} />
          </button>
        )}
      </label>
      <div
        className="orren-artifacts-scope-toggle"
        role="group"
        aria-label="Artifact scope"
      >
        <button
          type="button"
          aria-pressed={scope === "session"}
          data-testid="artifacts-scope-session"
          onClick={() => onScopeChange("session")}
        >
          This chat
        </button>
        <button
          type="button"
          aria-pressed={scope === "all"}
          data-testid="artifacts-scope-all"
          onClick={() => onScopeChange("all")}
        >
          All
        </button>
      </div>
    </div>
  );
}

export function OrrenSessionArtifactsShelf({
  loading,
  partition,
  scope,
  query,
  allowArtifacts = true,
  allowDatabases = true,
  activeSessionId,
  activeArtifactId,
  activeDatabaseId,
  activeTableId,
  referencedIds,
  onScopeChange,
  onQueryChange,
  onSelect,
  onSelectDatabaseTable,
  onCreatePage,
  onClosePanel,
}: OrrenSessionArtifactsShelfProps) {
  const [hovered, setHovered] = useState<HoverTarget>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());

  const handleImageFail = (id: string) => {
    setFailedImages((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const { pages, tables, images, shared, allTotalCount } = partition;
  const visibleCount =
    pages.length + tables.length + images.length + shared.length;

  const peekTarget = useMemo(
    () =>
      resolveShelfPeekTarget({
        hovered,
        pages,
        tables,
        images,
        shared,
        activeArtifactId,
        activeDatabaseId,
        activeTableId,
      }),
    [
      activeArtifactId,
      activeDatabaseId,
      activeTableId,
      hovered,
      images,
      pages,
      shared,
      tables,
    ]
  );

  const showLoading = loading && visibleCount === 0 && allTotalCount === 0;
  const hasOpenPanel = Boolean(activeArtifactId || activeDatabaseId);

  return (
    <>
      <div className="orren-artifacts-picker-head">
        <strong>{allowArtifacts ? "Artifacts" : "Tables"}</strong>
        <div className="orren-artifacts-picker-actions">
          {allowArtifacts && (
            <button
              type="button"
              className="orren-primary-btn orren-artifacts-new-page-btn"
              onClick={onCreatePage}
            >
              <Plus size={12} /> New Page
            </button>
          )}
          {hasOpenPanel && (
            <button
              type="button"
              className="orren-subtle-btn"
              onClick={onClosePanel}
            >
              Close panel
            </button>
          )}
        </div>
      </div>

      <ShelfSearchBar
        query={query}
        scope={scope}
        allowArtifacts={allowArtifacts}
        allowDatabases={allowDatabases}
        onQueryChange={onQueryChange}
        onScopeChange={onScopeChange}
      />

      {showLoading ? (
        <div className="orren-artifact-empty">
          <Loader2 size={14} className="orren-spin" /> Loading…
        </div>
      ) : visibleCount === 0 ? (
        <ShelfEmptyState
          scope={scope}
          query={query}
          allowArtifacts={allowArtifacts}
          allTotalCount={allTotalCount}
          onScopeChange={onScopeChange}
          onQueryChange={onQueryChange}
          onCreatePage={onCreatePage}
        />
      ) : (
        <>
          <div
            className={cn(
              "orren-artifacts-shelf-cols",
              !allowArtifacts && "is-single-col"
            )}
          >
            <ShelfPagesColumn
              pages={pages}
              tables={tables}
              shared={shared}
              allowArtifacts={allowArtifacts}
              allowDatabases={allowDatabases}
              activeSessionId={activeSessionId}
              activeArtifactId={activeArtifactId}
              activeDatabaseId={activeDatabaseId}
              activeTableId={activeTableId}
              referencedIds={referencedIds}
              failedImages={failedImages}
              onHoverArtifact={(id) => setHovered({ kind: "artifact", id })}
              onHoverTable={(key) => setHovered({ kind: "table", key })}
              onSelect={onSelect}
              onSelectDatabaseTable={onSelectDatabaseTable}
              onImageFail={handleImageFail}
            />
            {allowArtifacts && (
              <ShelfImagesColumn
                images={images}
                activeArtifactId={activeArtifactId}
                failedImages={failedImages}
                onHover={(id) => setHovered({ kind: "artifact", id })}
                onSelect={onSelect}
                onImageFail={handleImageFail}
              />
            )}
          </div>
          <ShelfPeekFooter
            target={peekTarget}
            failedImages={failedImages}
            onImageFail={handleImageFail}
          />
        </>
      )}
    </>
  );
}
