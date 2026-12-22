"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  Image as ImageIcon,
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

function fillRoundedCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  radius: number
) {
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
    ctx.fill();
  } else {
    ctx.fillRect(x, y, size, size);
  }
}

/** Deterministic per-cell hash in [0, 1) for organic denoising shimmer. */
function cellHash(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Procedural Latent Diffusion Field:
 * Renders layered theme-tinted aurora clouds beneath a live coalescing
 * pixel/halftone matrix, subtle specular sweep, and precision viewfinder corners.
 * Automatically pauses when offscreen or under prefers-reduced-motion.
 */
function LatentDiffusionField({
  seed = 0,
  label,
  compact = false,
}: {
  seed?: number;
  label?: string;
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let visible = true;
    let lastFrameMs = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let primaryColor = "rgba(134, 239, 172, 1)";
    let highlightColor = "rgba(255, 255, 255, 1)";

    const syncMetrics = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const canvasStyle = window.getComputedStyle(canvas);
      if (canvasStyle.color) {
        primaryColor = canvasStyle.color;
      }
      const containerStyle = window.getComputedStyle(container);
      if (containerStyle.color) {
        highlightColor = containerStyle.color;
      }
    };

    const drawFrame = (tSec: number) => {
      if (width <= 1 || height <= 1) return;
      ctx.clearRect(0, 0, width, height);

      const pitch = compact ? 11 : 13;
      const cols = Math.ceil(width / pitch);
      const rows = Math.ceil(height / pitch);
      const offsetX = (width - (cols - 1) * pitch) / 2;
      const offsetY = (height - (rows - 1) * pitch) / 2;

      const phase = seed * 2.137;
      // Moving latent cluster centers (irrational ratios prevent visible looping)
      const cx1 = 0.5 + 0.28 * Math.sin(tSec * 0.61 + phase);
      const cy1 = 0.5 + 0.26 * Math.cos(tSec * 0.47 + phase * 1.3);
      const cx2 = 0.5 + 0.32 * Math.cos(tSec * 0.43 + phase + 2.1);
      const cy2 = 0.5 + 0.24 * Math.sin(tSec * 0.69 + phase + 0.9);
      const cx3 = 0.5 + 0.22 * Math.sin(tSec * 0.37 + phase + 4.2);
      const cy3 = 0.5 + 0.3 * Math.sin(tSec * 0.53 + phase + 1.7);

      const invCols = 1 / Math.max(1, cols - 1);
      const invRows = 1 / Math.max(1, rows - 1);

      for (let gy = 0; gy < rows; gy++) {
        const ny = gy * invRows;
        for (let gx = 0; gx < cols; gx++) {
          const nx = gx * invCols;

          const d1 = Math.hypot(nx - cx1, ny - cy1);
          const d2 = Math.hypot(nx - cx2, ny - cy2);
          const d3 = Math.hypot(nx - cx3, ny - cy3);

          // Multi-cluster latent density + organic wave interference
          const blob =
            Math.exp(-d1 * d1 * 6.5) * 0.72 +
            Math.exp(-d2 * d2 * 5.8) * 0.58 +
            Math.exp(-d3 * d3 * 8.0) * 0.52;

          const wave =
            0.5 +
            0.5 *
              Math.sin(
                nx * 7.2 +
                  ny * 5.4 -
                  tSec * 1.15 +
                  phase +
                  Math.cos(ny * 6.1 + tSec * 0.8) * 0.9
              );

          // Per-cell asynchronous micro-shimmer (denoising grain)
          const h = cellHash(gx, gy, seed);
          const sparkle = 0.5 + 0.5 * Math.sin(tSec * (1.7 + h * 2.4) + h * 18.0);

          // Gentle edge vignette so pixels bloom organically inside the frame
          const edgeDist = Math.hypot((nx - 0.5) * 1.35, (ny - 0.5) * 1.35);
          const vignette = Math.max(0.18, 1 - edgeDist * edgeDist * 0.72);

          const energy = (blob * 0.65 + wave * 0.22 + sparkle * 0.28) * vignette;
          if (energy < 0.22) continue;

          const norm = Math.min(1, (energy - 0.22) / 0.78);
          const size = 2.1 + norm * (compact ? 3.2 : 4.2);
          const x = offsetX + gx * pitch - size / 2;
          const y = offsetY + gy * pitch - size / 2;
          const r = Math.min(size * 0.34, 2);

          ctx.globalAlpha = 0.08 + norm * 0.38;
          ctx.fillStyle = primaryColor;
          fillRoundedCell(ctx, x, y, size, r);

          // Luminous specular core on peak coalescing cells
          if (norm > 0.66) {
            const coreSize = size * 0.48;
            const cx = offsetX + gx * pitch - coreSize / 2;
            const cy = offsetY + gy * pitch - coreSize / 2;
            ctx.globalAlpha = (norm - 0.66) * 0.68;
            ctx.fillStyle = highlightColor;
            fillRoundedCell(ctx, cx, cy, coreSize, coreSize * 0.4);
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    syncMetrics();
    drawFrame(1.4 + seed);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            syncMetrics();
            if (reducedMotion || !visible) {
              drawFrame(1.4 + seed);
            }
          })
        : null;
    resizeObserver?.observe(container);

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entries) => {
            visible = entries.some((e) => e.isIntersecting);
          })
        : null;
    io?.observe(container);

    if (!reducedMotion) {
      const startMs = performance.now();
      const tick = (now: number) => {
        rafId = window.requestAnimationFrame(tick);
        if (!visible || document.visibilityState === "hidden") return;
        // ~28fps gives a crisp, tactile generative pulse with minimal CPU cost
        if (now - lastFrameMs < 35) return;
        lastFrameMs = now;
        drawFrame((now - startMs) / 1000);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      io?.disconnect();
    };
  }, [seed, compact]);

  return (
    <div
      ref={containerRef}
      className="orren-diffusion-field"
      style={{ ["--orren-diffusion-delay" as string]: `${-(seed * 2.3)}s` }}
    >
      {/* Layer 1: Drifting latent aurora light blobs */}
      <div className="orren-diffusion-orbs" aria-hidden="true">
        <span className="orren-diffusion-orb orren-diffusion-orb-1" />
        <span className="orren-diffusion-orb orren-diffusion-orb-2" />
        <span className="orren-diffusion-orb orren-diffusion-orb-3" />
      </div>

      {/* Layer 2: Procedural coalescing pixel/halftone matrix */}
      <canvas
        ref={canvasRef}
        className="orren-diffusion-canvas"
        aria-hidden="true"
      />

      {/* Layer 3: Subtle diagonal light sweep */}
      <div className="orren-diffusion-sweep" aria-hidden="true" />

      {/* Layer 4: Precision corner viewfinder marks */}
      <div className="orren-diffusion-corners" aria-hidden="true">
        <span className="orren-diffusion-corner orren-diffusion-corner-tl" />
        <span className="orren-diffusion-corner orren-diffusion-corner-tr" />
        <span className="orren-diffusion-corner orren-diffusion-corner-bl" />
        <span className="orren-diffusion-corner orren-diffusion-corner-br" />
      </div>

      {/* Layer 5: Minimal floating status pill */}
      {label && (
        <div className="orren-diffusion-pill">
          <Sparkles
            size={12}
            className="orren-diffusion-sparkle"
            aria-hidden="true"
          />
          <span>{label}</span>
        </div>
      )}
    </div>
  );
}

function GeneratedImageTile({
  image,
  prompt,
  single,
  aspectRatio,
  seed,
  onOpen,
}: {
  image: OrrenGeneratedImageItem;
  prompt: string;
  single: boolean;
  aspectRatio?: string;
  seed: number;
  onOpen: () => void;
}) {
  const { filePreviewUrls, filePreviewErrors, requestFilePreviewUrl } =
    useGalleryContext();
  const tileRef = useRef<HTMLButtonElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [underlayMounted, setUnderlayMounted] = useState(true);

  const resolvedUrl = image.previewUrl || filePreviewUrls[image.fileId];
  const hasError = !image.previewUrl && Boolean(filePreviewErrors[image.fileId]);

  useEffect(() => {
    const alreadyReady = Boolean(
      imgRef.current?.complete && imgRef.current?.naturalWidth
    );
    setImgLoaded(alreadyReady);
    if (alreadyReady) {
      setUnderlayMounted(false);
    } else {
      setUnderlayMounted(true);
    }
  }, [resolvedUrl]);

  useEffect(() => {
    if (!imgLoaded) return;
    const timer = window.setTimeout(() => setUnderlayMounted(false), 620);
    return () => window.clearTimeout(timer);
  }, [imgLoaded]);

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
        {!hasError && underlayMounted && (
          <div
            className={cn(
              "orren-gen-image-underlay",
              imgLoaded && "orren-gen-image-underlay-hidden"
            )}
            aria-hidden="true"
          >
            <LatentDiffusionField seed={seed} compact={!single} />
          </div>
        )}
        {resolvedUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            ref={imgRef}
            src={resolvedUrl}
            alt={prompt || image.filename}
            className={cn(
              "orren-gen-image-img",
              imgLoaded
                ? "orren-gen-image-img-revealed"
                : "orren-gen-image-img-pending"
            )}
            loading="lazy"
            onLoad={() => setImgLoaded(true)}
          />
        ) : hasError ? (
          <div className="orren-gen-image-fallback">
            <ImageIcon size={20} />
            <span>{image.filename}</span>
          </div>
        ) : null}
        {resolvedUrl && imgLoaded && (
          <span className="orren-gen-image-hover-badge" aria-hidden="true">
            <Maximize2 size={13} />
          </span>
        )}
      </button>
      {resolvedUrl && imgLoaded && (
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
              role="status"
              aria-live="polite"
            >
              <LatentDiffusionField
                seed={idx}
                compact={count > 1}
                label={
                  count > 1 ? `Generating ${idx + 1} of ${count}` : "Generating image"
                }
              />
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
            seed={idx}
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
