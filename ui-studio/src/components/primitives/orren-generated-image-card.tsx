"use client";

import React, { useEffect, useMemo, useRef } from "react";
import {
  AlertTriangle,
  Download,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Sparkles,
} from "lucide-react";
import { useGalleryContext } from "../../context/orren-image-gallery";
import type { OrrenGalleryImage } from "./orren-image-gallery";
import { cn } from "../../lib/utils";

export interface OrrenGeneratedImageItem {
  fileId: string;
  virtualPath: string;
  filename: string;
  mimeType: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  /** Optional direct preview URL (used in offline Design Preview mode). */
  previewUrl?: string;
}

export interface OrrenGeneratedImagesPayload {
  type: "orren_generated_images";
  prompt: string;
  aspectRatio?: string;
  model?: string;
  modelName?: string;
  images: OrrenGeneratedImageItem[];
}

export function parseGeneratedImagesToolResult(
  result?: string
): OrrenGeneratedImagesPayload | null {
  if (!result || typeof result !== "string") return null;
  const trimmed = result.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<OrrenGeneratedImagesPayload>;
    if (
      parsed.type !== "orren_generated_images" ||
      !Array.isArray(parsed.images) ||
      parsed.images.length === 0
    ) {
      return null;
    }
    const validImages = parsed.images.filter(
      (img): img is OrrenGeneratedImageItem =>
        Boolean(img && typeof img.fileId === "string" && img.fileId.length > 0)
    );
    if (validImages.length === 0) return null;
    return {
      type: "orren_generated_images",
      prompt: typeof parsed.prompt === "string" ? parsed.prompt : "",
      aspectRatio:
        typeof parsed.aspectRatio === "string" ? parsed.aspectRatio : undefined,
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      modelName:
        typeof parsed.modelName === "string" ? parsed.modelName : undefined,
      images: validImages,
    };
  } catch {
    return null;
  }
}

function parsePendingArgs(args?: string | Record<string, unknown>): {
  prompt?: string;
  count: number;
  aspectRatio?: string;
} {
  if (!args) return { count: 1 };
  try {
    const parsed = (
      typeof args === "string" ? JSON.parse(args) : args
    ) as {
      prompt?: unknown;
      count?: unknown;
      aspectRatio?: unknown;
    };
    const countNum = Number(parsed.count);
    const count =
      Number.isFinite(countNum) && countNum >= 1
        ? Math.min(Math.floor(countNum), 4)
        : 1;
    return {
      prompt: typeof parsed.prompt === "string" ? parsed.prompt : undefined,
      count,
      aspectRatio:
        typeof parsed.aspectRatio === "string" ? parsed.aspectRatio : undefined,
    };
  } catch {
    return { count: 1 };
  }
}

function aspectRatioToCss(aspectRatio?: string): string {
  switch (aspectRatio) {
    case "16:9":
      return "16 / 9";
    case "9:16":
      return "9 / 16";
    case "4:3":
      return "4 / 3";
    case "3:4":
      return "3 / 4";
    case "3:2":
      return "3 / 2";
    case "2:3":
      return "2 / 3";
    case "1:1":
    default:
      return "1 / 1";
  }
}

function GeneratedImageTile({
  image,
  prompt,
  single,
  aspectRatio,
  onOpen,
}: {
  image: OrrenGeneratedImageItem;
  prompt: string;
  single: boolean;
  aspectRatio?: string;
  onOpen: () => void;
}) {
  const { filePreviewUrls, filePreviewErrors, requestFilePreviewUrl } =
    useGalleryContext();
  const tileRef = useRef<HTMLButtonElement>(null);

  const resolvedUrl = image.previewUrl || filePreviewUrls[image.fileId];
  const hasError = !image.previewUrl && Boolean(filePreviewErrors[image.fileId]);

  useEffect(() => {
    if (resolvedUrl || hasError || !tileRef.current) return;
    const load = () => {
      void requestFilePreviewUrl(image.fileId);
    };
    if (typeof IntersectionObserver === "undefined") {
      load();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        load();
      },
      { rootMargin: "240px" }
    );
    observer.observe(tileRef.current);
    return () => observer.disconnect();
  }, [image.fileId, resolvedUrl, hasError, requestFilePreviewUrl]);

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!resolvedUrl) return;
    const a = document.createElement("a");
    a.href = resolvedUrl;
    a.download = image.filename || "generated-image.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const ratioStyle =
    image.width && image.height
      ? `${image.width} / ${image.height}`
      : aspectRatioToCss(aspectRatio);

  return (
    <div
      className={cn(
        "orren-gen-image-tile",
        single && "orren-gen-image-tile-single"
      )}
      style={{ aspectRatio: ratioStyle }}
    >
      <button
        ref={tileRef}
        type="button"
        className="orren-gen-image-btn"
        onClick={onOpen}
        aria-label={`Inspect generated image: ${image.filename}`}
      >
        {resolvedUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={resolvedUrl}
            alt={prompt || image.filename}
            className="orren-gen-image-img"
            loading="lazy"
          />
        ) : hasError ? (
          <div className="orren-gen-image-fallback">
            <ImageIcon size={20} />
            <span>{image.filename}</span>
          </div>
        ) : (
          <div className="orren-gen-image-loading">
            <Loader2 size={18} className="orren-spin" />
          </div>
        )}
        {resolvedUrl && (
          <span className="orren-gen-image-hover-badge" aria-hidden="true">
            <Maximize2 size={13} />
          </span>
        )}
      </button>
      {resolvedUrl && (
        <button
          type="button"
          className="orren-gen-image-dl-btn"
          onClick={handleDownload}
          aria-label={`Download ${image.filename}`}
          title="Download"
        >
          <Download size={13} />
        </button>
      )}
    </div>
  );
}

export interface OrrenGeneratedImageCardProps {
  toolCallId?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  done?: boolean;
  className?: string;
}

export function OrrenGeneratedImageCard({
  args,
  result,
  isError = false,
  done = true,
  className,
}: OrrenGeneratedImageCardProps) {
  const { openImageGallery } = useGalleryContext();
  const payload = useMemo(
    () => parseGeneratedImagesToolResult(result),
    [result]
  );
  const pending = useMemo(() => parsePendingArgs(args), [args]);

  const galleryImages: OrrenGalleryImage[] = useMemo(
    () =>
      (payload?.images ?? []).map((img) => ({
        fileId: img.fileId,
        filename: img.filename,
        mimeType: img.mimeType || "image/png",
        sizeBytes: img.sizeBytes,
        previewUrl: img.previewUrl,
      })),
    [payload]
  );

  // Actively generating state
  if (!done && !payload) {
    const count = pending.count;
    return (
      <div
        data-slot="generated-images"
        data-status="generating"
        className={cn("orren-gen-image-card", className)}
      >
        <div
          className={cn(
            "orren-gen-image-grid",
            count === 1 && "orren-gen-image-grid-single"
          )}
        >
          {Array.from({ length: count }).map((_, idx) => (
            <div
              key={idx}
              className={cn(
                "orren-gen-image-skeleton",
                count === 1 && "orren-gen-image-tile-single"
              )}
              style={{ aspectRatio: aspectRatioToCss(pending.aspectRatio) }}
            >
              <Loader2 size={18} className="orren-spin" />
              <span>
                {count > 1
                  ? `Generating ${idx + 1} of ${count}…`
                  : "Generating image…"}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Error state
  if (isError || !payload) {
    const errText =
      (result && result.trim()) || "Image generation did not produce an image.";
    return (
      <div
        data-slot="generated-images"
        data-status="error"
        className={cn("orren-gen-image-error", className)}
        role="status"
      >
        <AlertTriangle size={14} />
        <span>{errText}</span>
      </div>
    );
  }

  const single = payload.images.length === 1;
  return (
    <div
      data-slot="generated-images"
      data-status="complete"
      className={cn("orren-gen-image-card", className)}
    >
      <div
        className={cn(
          "orren-gen-image-grid",
          single && "orren-gen-image-grid-single"
        )}
      >
        {payload.images.map((img, idx) => (
          <GeneratedImageTile
            key={img.fileId}
            image={img}
            prompt={payload.prompt}
            single={single}
            aspectRatio={payload.aspectRatio}
            onOpen={() => openImageGallery(galleryImages, idx)}
          />
        ))}
      </div>
      {payload.modelName && (
        <div className="orren-gen-image-meta">
          <Sparkles size={11} aria-hidden="true" />
          <span>{payload.modelName}</span>
        </div>
      )}
    </div>
  );
}
