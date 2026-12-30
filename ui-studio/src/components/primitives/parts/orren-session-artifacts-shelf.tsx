"use client";

import React, { useMemo, useState } from "react";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import type { OrrenArtifactSummary } from "../../../types";
import { cn } from "../../../lib/utils";
import {
  formatArtifactFolder,
  formatArtifactImageDims,
  formatRelativeArtifactTime,
  isArtifactInSession,
  type ArtifactPickerPartition,
  type ArtifactPickerScope,
} from "../../../lib/artifacts-picker";

export interface OrrenSessionArtifactsShelfProps {
  loading: boolean;
  partition: ArtifactPickerPartition;
  scope: ArtifactPickerScope;
  query: string;
  activeSessionId: string | null;
  activeArtifactId: string | null;
  referencedIds: ReadonlySet<string>;
  onScopeChange: (scope: ArtifactPickerScope) => void;
  onQueryChange: (query: string) => void;
  onSelect: (artifactId: string) => void;
  onCreatePage: () => void | Promise<void>;
  onClosePanel: () => void;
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
  item,
  failedImages,
  onImageFail,
}: {
  item: OrrenArtifactSummary | null;
  failedImages: ReadonlySet<string>;
  onImageFail: (id: string) => void;
}) {
  if (!item) return null;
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
  allTotalCount,
  onScopeChange,
  onQueryChange,
  onCreatePage,
}: {
  scope: ArtifactPickerScope;
  query: string;
  allTotalCount: number;
  onScopeChange: (scope: ArtifactPickerScope) => void;
  onQueryChange: (query: string) => void;
  onCreatePage: () => void;
}) {
  const hasQuery = query.trim().length > 0;
  const heading = hasQuery
    ? "No matching artifacts"
    : scope === "session"
      ? "No artifacts in this chat yet"
      : "No artifacts yet";

  return (
    <div className="orren-artifacts-empty-box" data-testid="artifacts-shelf-empty">
      <span className="orren-artifacts-type-badge is-page is-lg" aria-hidden="true">
        <FileText size={16} />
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
        ) : (
          <button
            type="button"
            className="orren-primary-btn"
            onClick={onCreatePage}
          >
            <Plus size={12} /> New Page
          </button>
        )}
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

function ShelfPagesColumn({
  pages,
  shared,
  activeSessionId,
  activeArtifactId,
  referencedIds,
  failedImages,
  onHover,
  onSelect,
  onImageFail,
}: {
  pages: OrrenArtifactSummary[];
  shared: OrrenArtifactSummary[];
  activeSessionId: string | null;
  activeArtifactId: string | null;
  referencedIds: ReadonlySet<string>;
  failedImages: ReadonlySet<string>;
  onHover: (id: string) => void;
  onSelect: (id: string) => void;
  onImageFail: (id: string) => void;
}) {
  return (
    <div className="orren-artifacts-shelf-col is-pages">
      <div className="orren-artifacts-col-head">
        <FileText size={12} aria-hidden="true" />
        <span>Pages</span>
        <span className="orren-artifacts-col-count">{pages.length}</span>
      </div>
      <div className="orren-artifacts-col-scroll">
        {pages.length === 0 ? (
          <div className="orren-artifacts-col-empty">No Pages in this view.</div>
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
                onMouseEnter={() => onHover(p._id)}
                onFocus={() => onHover(p._id)}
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
        )}

        {shared.length > 0 && (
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
                  onMouseEnter={() => onHover(s._id)}
                  onFocus={() => onHover(s._id)}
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

export function OrrenSessionArtifactsShelf({
  loading,
  partition,
  scope,
  query,
  activeSessionId,
  activeArtifactId,
  referencedIds,
  onScopeChange,
  onQueryChange,
  onSelect,
  onCreatePage,
  onClosePanel,
}: OrrenSessionArtifactsShelfProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());

  const handleImageFail = (id: string) => {
    setFailedImages((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const { pages, images, shared, allTotalCount } = partition;
  const visibleCount = pages.length + images.length + shared.length;

  const peekItem = useMemo(() => {
    const allVisible = [...pages, ...images, ...shared];
    if (allVisible.length === 0) return null;
    if (hoveredId) {
      const hovered = allVisible.find((a) => a._id === hoveredId);
      if (hovered) return hovered;
    }
    if (activeArtifactId) {
      const active = allVisible.find((a) => a._id === activeArtifactId);
      if (active) return active;
    }
    return allVisible[0] ?? null;
  }, [activeArtifactId, hoveredId, images, pages, shared]);

  const showLoading = loading && visibleCount === 0 && allTotalCount === 0;

  return (
    <>
      <div className="orren-artifacts-picker-head">
        <strong>Artifacts</strong>
        <div className="orren-artifacts-picker-actions">
          <button
            type="button"
            className="orren-primary-btn orren-artifacts-new-page-btn"
            onClick={onCreatePage}
          >
            <Plus size={12} /> New Page
          </button>
          {activeArtifactId && (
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

      <div className="orren-artifacts-search-bar">
        <label className="orren-artifacts-search-field">
          <Search size={13} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search pages & images…"
            aria-label="Search artifacts"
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

      {showLoading ? (
        <div className="orren-artifact-empty">
          <Loader2 size={14} className="orren-spin" /> Loading…
        </div>
      ) : visibleCount === 0 ? (
        <ShelfEmptyState
          scope={scope}
          query={query}
          allTotalCount={allTotalCount}
          onScopeChange={onScopeChange}
          onQueryChange={onQueryChange}
          onCreatePage={onCreatePage}
        />
      ) : (
        <>
          <div className="orren-artifacts-shelf-cols">
            <ShelfPagesColumn
              pages={pages}
              shared={shared}
              activeSessionId={activeSessionId}
              activeArtifactId={activeArtifactId}
              referencedIds={referencedIds}
              failedImages={failedImages}
              onHover={setHoveredId}
              onSelect={onSelect}
              onImageFail={handleImageFail}
            />
            <ShelfImagesColumn
              images={images}
              activeArtifactId={activeArtifactId}
              failedImages={failedImages}
              onHover={setHoveredId}
              onSelect={onSelect}
              onImageFail={handleImageFail}
            />
          </div>
          <ShelfPeekFooter
            item={peekItem}
            failedImages={failedImages}
            onImageFail={handleImageFail}
          />
        </>
      )}
    </>
  );
}
