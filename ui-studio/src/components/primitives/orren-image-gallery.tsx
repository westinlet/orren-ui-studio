"use client";

import React, { useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  X,
} from "lucide-react";
import { isSafeImageDownloadUrl } from "@westinlet/orren-core";
import { useGalleryContext } from "../../context/orren-image-gallery";
import type { OrrenStepAttachment } from "../../types";
import { cn } from "../../lib/utils";

export interface OrrenGalleryImage {
  fileId: string;
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  previewUrl?: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif|svg|bmp)$/i;

function isSafeDisplayPreviewUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const safeDownload: boolean = isSafeImageDownloadUrl(url);
  if (safeDownload) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith("data:image/svg+xml;utf8,")) {
    try {
      const decoded = decodeURIComponent(
        trimmed.slice("data:image/svg+xml;utf8,".length)
      );
      return !/<script\b|javascript:|on[a-z]+\s*=/i.test(decoded);
    } catch {
      return false;
    }
  }
  return false;
}

export function isImageAttachment(att: {
  mimeType?: string;
  kind?: string;
  filename?: string;
}): boolean {
  if (att.kind === "image") return true;
  if (att.mimeType && att.mimeType.toLowerCase().startsWith("image/")) {
    return true;
  }
  if (att.filename && IMAGE_EXT_RE.test(att.filename)) {
    return true;
  }
  return false;
}

export function OrrenMessageAttachments({ attachments, showImageThumbnails }: {
  attachments: readonly OrrenStepAttachment[];
  showImageThumbnails: boolean;
}) {
  const { openImageGallery } = useGalleryContext();
  const images = attachments.filter(isImageAttachment);
  const files = showImageThumbnails ? attachments.filter(file => !isImageAttachment(file)) : attachments;
  return (
    <>
      {showImageThumbnails && images.length > 0 && (
        <div className="orren-image-thumbs-grid">
          {images.map((image, index) => (
            <OrrenImageAttachmentThumb
              key={image.fileId}
              image={image}
              single={images.length === 1}
              onOpen={() => openImageGallery(images, index)}
            />
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="orren-attachments-row">
          {files.map(file => {
            const index = images.indexOf(file);
            return index >= 0 ? (
              <button
                key={file.fileId}
                type="button"
                className="orren-attachment-chip orren-attachment-chip-clickable"
                onClick={() => openImageGallery(images, index)}
                title={`View ${file.filename}`}
              >
                <ImageIcon size={11} />
                <span className="orren-truncate">{file.filename}</span>
              </button>
            ) : (
              <span key={file.fileId} className="orren-attachment-chip">
                <Paperclip size={11} />
                <span className="orren-truncate" title={file.filename}>{file.filename}</span>
              </span>
            );
          })}
        </div>
      )}
    </>
  );
}

export interface OrrenImageAttachmentThumbProps {
  image: OrrenGalleryImage;
  onOpen: () => void;
  onRemove?: () => void;
  size?: "md" | "sm";
  single?: boolean;
  className?: string;
}

export function OrrenImageAttachmentThumb({
  image,
  onOpen,
  onRemove,
  size = "md",
  single = false,
  className,
}: OrrenImageAttachmentThumbProps) {
  const { filePreviewUrls, filePreviewErrors, requestFilePreviewUrl } =
    useGalleryContext();

  const thumb = useRef<HTMLButtonElement>(null);
  const safePreview = isSafeDisplayPreviewUrl(image.previewUrl)
    ? image.previewUrl
    : undefined;
  const resolvedUrl = safePreview || filePreviewUrls[image.fileId];
  const hasError = !safePreview && Boolean(filePreviewErrors[image.fileId]);

  useEffect(() => {
    if (resolvedUrl || hasError || !thumb.current) return;
    // The authenticated fetch happens before <img loading="lazy"> can help.
    const load = () => { void requestFilePreviewUrl(image.fileId); };
    if (typeof IntersectionObserver === "undefined") return load();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    }, { rootMargin: "200px" });
    observer.observe(thumb.current);
    return () => observer.disconnect();
  }, [image.fileId, resolvedUrl, hasError, requestFilePreviewUrl]);

  return (
    <div
      className={cn(
        "orren-image-thumb-wrap",
        size === "sm" && "orren-image-thumb-wrap-sm",
        single && size === "md" && "orren-image-thumb-wrap-single",
        className
      )}
    >
      <button
        type="button"
        ref={thumb}
        className="orren-image-thumb-btn"
        onClick={onOpen}
        aria-label={`View ${image.filename}`}
        title={image.filename}
      >
        {resolvedUrl ? (
          <img
            src={resolvedUrl}
            alt={image.filename}
            className="orren-image-thumb-img"
            loading="lazy"
          />
        ) : hasError ? (
          <span className="orren-image-thumb-fallback">
            <ImageIcon size={size === "sm" ? 16 : 20} />
            <span className="orren-truncate">{image.filename}</span>
          </span>
        ) : (
          <span className="orren-image-thumb-loading" aria-label="Loading image">
            <Loader2 size={16} className="orren-spin" />
          </span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          className="orren-image-thumb-remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${image.filename}`}
        >
          <X size={11} />
        </button>
      )}
    </div>
  );
}

const EMPTY_IMAGES: OrrenGalleryImage[] = [];

interface GalleryTopBarProps {
  filename: string;
  index: number;
  total: number;
  onDownload: () => void;
  onClose: () => void;
}

function GalleryTopBar({
  filename,
  index,
  total,
  onDownload,
  onClose,
}: GalleryTopBarProps) {
  return (
    <div className="orren-gallery-topbar">
      <div className="orren-gallery-meta">
        <span className="orren-gallery-filename" title={filename}>
          {filename}
        </span>
        {total > 1 && (
          <span className="orren-gallery-counter">
            {index + 1} / {total}
          </span>
        )}
      </div>
      <div className="orren-gallery-actions">
        <button
          type="button"
          className="orren-gallery-btn"
          onClick={onDownload}
          aria-label={`Download ${filename}`}
          title="Download"
        >
          <Download size={16} />
        </button>
        <button
          type="button"
          className="orren-gallery-btn"
          onClick={onClose}
          aria-label="Close gallery"
          title="Close (Esc)"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

interface GalleryThumbStripProps {
  images: OrrenGalleryImage[];
  index: number;
  filePreviewUrls: Record<string, string>;
  onSelect: (index: number) => void;
}

function GalleryThumbStrip({
  images,
  index,
  filePreviewUrls,
  onSelect,
}: GalleryThumbStripProps) {
  return (
    <div className="orren-gallery-strip" role="tablist" aria-label="Message images">
      {images.map((img, i) => {
        const safePreview = isSafeDisplayPreviewUrl(img.previewUrl)
          ? img.previewUrl
          : undefined;
        const thumbUrl = safePreview || filePreviewUrls[img.fileId];
        return (
          <button
            key={`${img.fileId}-${i}`}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={cn(
              "orren-gallery-strip-item",
              i === index && "orren-gallery-strip-item-active"
            )}
            onClick={() => onSelect(i)}
            aria-label={`View ${img.filename}`}
          >
            {thumbUrl ? (
              <img src={thumbUrl} alt="" />
            ) : (
              <ImageIcon size={14} />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function OrrenImageGallery({ inDialog = false }: { inDialog?: boolean } = {}) {
  const {
    galleryState,
    closeImageGallery,
    setGalleryIndex,
    filePreviewUrls,
    filePreviewErrors,
    requestFilePreviewUrl,
    downloadSessionFile,
  } = useGalleryContext();

  const touchStartX = useRef<number | null>(null);

  const images = galleryState?.images ?? EMPTY_IMAGES;
  const index = galleryState?.index ?? 0;
  const active = images[index];

  // Prefetch current and adjacent images cleanly
  useEffect(() => {
    if (!galleryState || images.length === 0) return;
    const indicesToLoad = [index, index - 1, index + 1].filter(
      (i) => i >= 0 && i < images.length
    );
    for (const i of indicesToLoad) {
      const img = images[i];
      if (img && !img.previewUrl && !filePreviewUrls[img.fileId] && !filePreviewErrors[img.fileId]) {
        void requestFilePreviewUrl(img.fileId);
      }
    }
  }, [galleryState, images, index, filePreviewUrls, filePreviewErrors, requestFilePreviewUrl]);

  // Keyboard navigation & Escape close
  useEffect(() => {
    if (!galleryState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeImageGallery();
      } else if (e.key === "ArrowLeft" && images.length > 1) {
        e.preventDefault();
        setGalleryIndex((index - 1 + images.length) % images.length);
      } else if (e.key === "ArrowRight" && images.length > 1) {
        e.preventDefault();
        setGalleryIndex((index + 1) % images.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [galleryState, images.length, index, closeImageGallery, setGalleryIndex]);

  if (!galleryState || !active) return null;

  const activePreview = isSafeDisplayPreviewUrl(active.previewUrl)
    ? active.previewUrl
    : undefined;
  const activeUrl = activePreview || filePreviewUrls[active.fileId];
  const activeError = !activePreview && Boolean(filePreviewErrors[active.fileId]);
  const hasMultiple = images.length > 1;

  const goPrev = () => {
    if (!hasMultiple) return;
    setGalleryIndex((index - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    setGalleryIndex((index + 1) % images.length);
  };

  const handleDownload = () => {
    const candidate = active.previewUrl || activeUrl;
    if (isSafeImageDownloadUrl(candidate)) {
      const a = document.createElement("a");
      a.href = candidate;
      a.download = active.filename || "image";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    if (active.previewUrl) {
      return;
    }
    void downloadSessionFile(active.fileId, active.filename);
  };

  return (
    <div
      className="orren-gallery-backdrop"
      role={inDialog ? undefined : "dialog"}
      aria-modal={inDialog ? undefined : true}
      aria-label={inDialog ? undefined : active.filename}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeImageGallery();
      }}
    >
      <GalleryTopBar
        filename={active.filename}
        index={index}
        total={images.length}
        onDownload={handleDownload}
        onClose={closeImageGallery}
      />

      <div
        className="orren-gallery-stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeImageGallery();
        }}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null || !hasMultiple) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
          const delta = endX - touchStartX.current;
          touchStartX.current = null;
          if (Math.abs(delta) > 45) {
            if (delta < 0) goNext();
            else goPrev();
          }
        }}
      >
        {hasMultiple && (
          <button
            type="button"
            className="orren-gallery-nav orren-gallery-nav-prev"
            onClick={goPrev}
            aria-label="Previous image"
          >
            <ChevronLeft size={22} />
          </button>
        )}

        <div className="orren-gallery-frame">
          {activeUrl ? (
            <img
              src={activeUrl}
              alt={active.filename}
              className="orren-gallery-img"
            />
          ) : activeError ? (
            <div className="orren-gallery-empty">
              <ImageIcon size={28} />
              <span>Image preview unavailable</span>
            </div>
          ) : (
            <div className="orren-gallery-empty">
              <Loader2 size={24} className="orren-spin" />
            </div>
          )}
        </div>

        {hasMultiple && (
          <button
            type="button"
            className="orren-gallery-nav orren-gallery-nav-next"
            onClick={goNext}
            aria-label="Next image"
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>

      {hasMultiple && (
        <GalleryThumbStrip
          images={images}
          index={index}
          filePreviewUrls={filePreviewUrls}
          onSelect={setGalleryIndex}
        />
      )}
    </div>
  );
}
