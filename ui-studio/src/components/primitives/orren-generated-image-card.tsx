"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  Sparkles,
} from "lucide-react";
import { isSafeImageDownloadUrl } from "@westinlet/orren-core";
import { useGalleryContext } from "../../context/orren-image-gallery";
import { useOptionalOrren } from "../../context/orren-provider";
import type { OrrenGalleryImage } from "./orren-image-gallery";
import { cn } from "../../lib/utils";

export interface OrrenGeneratedImageItem {
  fileId: string;
  /** Optional persisted Image Artifact ID (auto-set when Artifacts MCP is enabled). */
  artifactId?: string;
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

function isSafeOfflinePreviewSvgUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith("data:image/svg+xml;utf8,")) return false;
  try {
    const decoded = decodeURIComponent(
      trimmed.slice("data:image/svg+xml;utf8,".length)
    );
    if (/<script\b|javascript:|on[a-z]+\s*=/i.test(decoded)) return false;
    return true;
  } catch {
    return false;
  }
}

function isSafePreviewModeImageUrl(url: unknown): url is string {
  return isSafeImageDownloadUrl(url) || isSafeOfflinePreviewSvgUrl(url);
}

export function parseGeneratedImagesToolResult(
  result?: string,
  toolName?: string,
  options?: { allowPreviewUrl?: boolean }
): OrrenGeneratedImagesPayload | null {
  if (toolName !== "generate_image") return null;
  if (!result || typeof result !== "string") return null;
  const trimmed = result.trim();
  if (!trimmed.startsWith("{")) return null;
  const allowPreviewUrl = options?.allowPreviewUrl === true;
  try {
    const parsed = JSON.parse(trimmed) as Partial<OrrenGeneratedImagesPayload>;
    if (
      parsed.type !== "orren_generated_images" ||
      !Array.isArray(parsed.images) ||
      parsed.images.length === 0
    ) {
      return null;
    }
    const validImages: OrrenGeneratedImageItem[] = [];
    for (const raw of parsed.images) {
      if (!raw || typeof raw !== "object") {
        continue;
      }
      const img = raw as Partial<OrrenGeneratedImageItem> & { _id?: unknown };
      const fileId =
        typeof img.fileId === "string" && img.fileId.length > 0
          ? img.fileId
          : typeof img._id === "string" && img._id.length > 0
            ? img._id
            : "";
      if (fileId.length === 0) {
        continue;
      }
      const safePreviewUrl =
        allowPreviewUrl && isSafePreviewModeImageUrl(img.previewUrl)
          ? img.previewUrl.trim()
          : undefined;
      const item: OrrenGeneratedImageItem = {
        fileId,
        virtualPath:
          typeof img.virtualPath === "string" ? img.virtualPath : "",
        filename:
          typeof img.filename === "string" && img.filename.length > 0
            ? img.filename
            : "generated-image.png",
        mimeType:
          typeof img.mimeType === "string" && img.mimeType.length > 0
            ? img.mimeType
            : "image/png",
      };
      if (typeof img.artifactId === "string" && img.artifactId.length > 0) {
        item.artifactId = img.artifactId;
      }
      if (typeof img.width === "number" && Number.isFinite(img.width)) {
        item.width = img.width;
      }
      if (typeof img.height === "number" && Number.isFinite(img.height)) {
        item.height = img.height;
      }
      if (typeof img.sizeBytes === "number" && Number.isFinite(img.sizeBytes)) {
        item.sizeBytes = img.sizeBytes;
      }
      if (safePreviewUrl) {
        item.previewUrl = safePreviewUrl;
      }
      validImages.push(item);
    }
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

function formatElapsedSeconds(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

interface DiffusionFrameParams {
  width: number;
  height: number;
  compact: boolean;
  seed: number;
  tSec: number;
  primaryColor: string;
  highlightColor: string;
}

function drawDiffusionFrame(
  ctx: CanvasRenderingContext2D,
  {
    width,
    height,
    compact,
    seed,
    tSec,
    primaryColor,
    highlightColor,
  }: DiffusionFrameParams
) {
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
  timerLabel,
  compact = false,
}: {
  seed?: number;
  label?: string;
  timerLabel?: string;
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

    const draw = (tSec: number) =>
      drawDiffusionFrame(ctx, {
        width,
        height,
        compact,
        seed,
        tSec,
        primaryColor,
        highlightColor,
      });

    syncMetrics();
    draw(1.4 + seed);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            syncMetrics();
            if (reducedMotion || !visible) {
              draw(1.4 + seed);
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
        draw((now - startMs) / 1000);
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
      {(label || timerLabel) && (
        <div className="orren-diffusion-pill">
          <Sparkles
            size={11}
            className="orren-diffusion-sparkle"
            aria-hidden="true"
          />
          {label && <span>{label}</span>}
          {label && timerLabel && (
            <span className="orren-diffusion-sep" aria-hidden="true">
              ·
            </span>
          )}
          {timerLabel && (
            <span className="orren-diffusion-timer">{timerLabel}</span>
          )}
        </div>
      )}
    </div>
  );
}

function GeneratedImageTileActions({
  filename,
  canUseArtifacts,
  effectiveArtifactId,
  savingToArtifacts,
  onSaveOrOpenArtifact,
  onDownload,
}: {
  filename: string;
  canUseArtifacts: boolean;
  effectiveArtifactId: string | null;
  savingToArtifacts: boolean;
  onSaveOrOpenArtifact: (e: React.MouseEvent) => void;
  onDownload: (e: React.MouseEvent) => void;
}) {
  return (
    <>
      {canUseArtifacts && (
        <button
          type="button"
          className="orren-gen-image-dl-btn"
          style={{ right: 34 }}
          onClick={onSaveOrOpenArtifact}
          disabled={savingToArtifacts}
          aria-label={
            effectiveArtifactId ? "Open in Artifacts" : "Save to Artifacts"
          }
          title={
            effectiveArtifactId ? "Open in Artifacts" : "Save to Artifacts"
          }
        >
          {effectiveArtifactId ? (
            <FolderOpen size={12} />
          ) : (
            <BookmarkPlus size={12} />
          )}
        </button>
      )}
      <button
        type="button"
        className="orren-gen-image-dl-btn"
        onClick={onDownload}
        aria-label={`Download ${filename}`}
        title="Download"
      >
        <Download size={12} />
      </button>
    </>
  );
}

function isClientInvalidated(
  client: { isAuthInvalidated?: () => boolean } | null | undefined
): boolean {
  return Boolean(
    client &&
      typeof client.isAuthInvalidated === "function" &&
      client.isAuthInvalidated()
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function useGeneratedImageArtifactAction(
  image: OrrenGeneratedImageItem,
  prompt: string,
  orrenCtx: ReturnType<typeof useOptionalOrren>
) {
  const mountedRef = useRef(true);
  const authIdentityKey = orrenCtx?.authIdentityKey;
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);

  const [savedArtifactId, setSavedArtifactId] = useState<string | null>(
    image.artifactId ?? null
  );
  const [savingToArtifacts, setSavingToArtifacts] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setSavedArtifactId(image.artifactId ?? null);
    setSavingToArtifacts(false);
  }, [authIdentityKey, image.artifactId]);

  const effectiveArtifactId = savedArtifactId ?? image.artifactId ?? null;
  const canUseArtifacts =
    Boolean(orrenCtx?.client) &&
    !orrenCtx?.isAnonymousUser &&
    orrenCtx?.config.behavior.allowArtifacts !== false;

  const handleSaveOrOpenArtifact = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!orrenCtx) return;
    if (effectiveArtifactId) {
      orrenCtx.openArtifact(effectiveArtifactId);
      return;
    }
    const capturedClient = orrenCtx.client;
    if (
      !capturedClient ||
      savingToArtifacts ||
      isClientInvalidated(capturedClient)
    ) {
      return;
    }
    const expectedIdentity = authIdentityKeyRef.current;
    const isStale = () =>
      !mountedRef.current ||
      authIdentityKeyRef.current !== expectedIdentity ||
      isClientInvalidated(capturedClient);
    setSavingToArtifacts(true);
    try {
      const res = await capturedClient.saveSessionImageAsArtifact({
        sessionFileId: image.fileId,
        sessionId: orrenCtx.activeSessionId ?? undefined,
        title: prompt ? prompt.slice(0, 72) : image.filename,
      });
      if (isStale()) return;
      setSavedArtifactId(res.artifact._id);
      orrenCtx.openArtifact(res.artifact._id);
    } catch (err) {
      if (isStale() || isAbortError(err)) return;
      // ignore non-fatal save error
    } finally {
      if (!isStale()) {
        setSavingToArtifacts(false);
      }
    }
  };

  return {
    canUseArtifacts,
    effectiveArtifactId,
    savingToArtifacts,
    handleSaveOrOpenArtifact,
  };
}

function GeneratedImageTile({
  image,
  prompt,
  seed,
  onOpen,
}: {
  image: OrrenGeneratedImageItem;
  prompt: string;
  seed: number;
  onOpen: () => void;
}) {
  const { filePreviewUrls, filePreviewErrors, requestFilePreviewUrl } =
    useGalleryContext();
  const tileRef = useRef<HTMLButtonElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [underlayMounted, setUnderlayMounted] = useState(true);

  const orrenCtx = useOptionalOrren();
  const isPreviewMode = orrenCtx?.mode === "preview";
  const safePreviewUrl =
    isPreviewMode && isSafePreviewModeImageUrl(image.previewUrl)
      ? image.previewUrl
      : undefined;
  const resolvedUrl = safePreviewUrl || filePreviewUrls[image.fileId];
  const hasError = !safePreviewUrl && Boolean(filePreviewErrors[image.fileId]);

  useEffect(() => {
    const alreadyReady = Boolean(
      imgRef.current?.complete && imgRef.current?.naturalWidth
    );
    setImgLoaded(alreadyReady);
    setUnderlayMounted(!alreadyReady);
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

  const {
    canUseArtifacts,
    effectiveArtifactId,
    savingToArtifacts,
    handleSaveOrOpenArtifact,
  } = useGeneratedImageArtifactAction(image, prompt, orrenCtx);

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isSafeImageDownloadUrl(resolvedUrl)) return;
    const a = document.createElement("a");
    a.href = resolvedUrl;
    a.download = image.filename || "generated-image.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="orren-gen-image-tile">
      <button
        ref={tileRef}
        type="button"
        className="orren-gen-image-btn"
        onClick={() => {
          if (hasError) {
            void requestFilePreviewUrl(image.fileId, { force: true });
            return;
          }
          onOpen();
        }}
        aria-label={
          hasError
            ? `Retry loading generated image: ${image.filename}`
            : `Inspect generated image: ${image.filename}`
        }
      >
        {!hasError && underlayMounted && (
          <div
            className={cn(
              "orren-gen-image-underlay",
              imgLoaded && "orren-gen-image-underlay-hidden"
            )}
            aria-hidden="true"
          >
            <LatentDiffusionField seed={seed} compact />
          </div>
        )}
        {resolvedUrl ? (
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
            onError={() => {
              setImgLoaded(false);
              setUnderlayMounted(false);
            }}
          />
        ) : hasError ? (
          <div className="orren-gen-image-fallback">
            <ImageIcon size={18} />
            <span>{image.filename}</span>
          </div>
        ) : null}
        {resolvedUrl && imgLoaded && (
          <span className="orren-gen-image-hover-badge" aria-hidden="true">
            <Maximize2 size={12} />
          </span>
        )}
      </button>
      {resolvedUrl && imgLoaded && (
        <GeneratedImageTileActions
          filename={image.filename}
          canUseArtifacts={canUseArtifacts}
          effectiveArtifactId={effectiveArtifactId}
          savingToArtifacts={savingToArtifacts}
          onSaveOrOpenArtifact={(e) => void handleSaveOrOpenArtifact(e)}
          onDownload={handleDownload}
        />
      )}
    </div>
  );
}

export interface OrrenGeneratedImageCall {
  toolCallId?: string;
  toolName?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  done?: boolean;
  startedAt?: number;
}

export interface OrrenGeneratedImageCardProps {
  toolCallId?: string;
  toolName?: string;
  args?: string | Record<string, unknown>;
  result?: string;
  isError?: boolean;
  done?: boolean;
  startedAt?: number;
  /** Optional grouped generate_image calls for a single agent turn rendered in one unified grid. */
  calls?: OrrenGeneratedImageCall[];
  className?: string;
}

function aggregateGeneratedImageCalls(
  effectiveCalls: OrrenGeneratedImageCall[],
  allowPreviewUrl: boolean
) {
  const completed: Array<{
    key: string;
    image: OrrenGeneratedImageItem;
    prompt: string;
  }> = [];
  const pending: Array<{
    key: string;
    callKey: string;
    label: string;
    startedAt?: number;
  }> = [];
  const errors: string[] = [];
  const modelNames: string[] = [];
  const seenModelNames = new Set<string>();
  const seenFileIds = new Set<string>();

  for (let callIdx = 0; callIdx < effectiveCalls.length; callIdx++) {
    const call = effectiveCalls[callIdx];
    const payload = parseGeneratedImagesToolResult(
      call.result,
      call.toolName ?? "generate_image",
      { allowPreviewUrl }
    );
    const callDone = call.done ?? call.result !== undefined;

    if (payload && !call.isError) {
      if (payload.modelName && !seenModelNames.has(payload.modelName)) {
        seenModelNames.add(payload.modelName);
        modelNames.push(payload.modelName);
      }
      for (const img of payload.images) {
        if (seenFileIds.has(img.fileId)) continue;
        seenFileIds.add(img.fileId);
        completed.push({
          key: img.fileId,
          image: img,
          prompt: payload.prompt,
        });
      }
    } else if (!callDone && !payload) {
      const pendingArgs = parsePendingArgs(call.args);
      const callKey = call.toolCallId ?? `call-${callIdx}`;
      for (let i = 0; i < pendingArgs.count; i++) {
        pending.push({
          key: `${callKey}-pending-${i}`,
          callKey,
          label:
            pendingArgs.count > 1
              ? `${i + 1}/${pendingArgs.count}`
              : "Generating",
          startedAt: call.startedAt,
        });
      }
    } else {
      const errText =
        (call.result && call.result.trim()) ||
        "Image generation did not produce an image.";
      errors.push(errText);
    }
  }

  return { completed, pending, errors, modelNames };
}

export function OrrenGeneratedImageCard({
  toolCallId,
  toolName,
  args,
  result,
  isError = false,
  done = true,
  startedAt,
  calls,
  className,
}: OrrenGeneratedImageCardProps) {
  const { openImageGallery } = useGalleryContext();
  const orrenCtx = useOptionalOrren();
  const isPreviewMode = orrenCtx?.mode === "preview";
  const fallbackStartMapRef = useRef<Map<string, number>>(new Map());

  const aggregated = useMemo(() => {
    const effectiveCalls: OrrenGeneratedImageCall[] =
      calls && calls.length > 0
        ? calls
        : [{ toolCallId, toolName, args, result, isError, done, startedAt }];
    return aggregateGeneratedImageCalls(effectiveCalls, isPreviewMode);
  }, [calls, toolCallId, toolName, args, result, isError, done, startedAt, isPreviewMode]);

  const isGenerating = aggregated.pending.length > 0;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isGenerating) return;
    const now = Date.now();
    for (const item of aggregated.pending) {
      if (!item.startedAt && !fallbackStartMapRef.current.has(item.callKey)) {
        fallbackStartMapRef.current.set(item.callKey, now);
      }
    }
    setNowMs(now);
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isGenerating, aggregated.pending]);

  const galleryImages: OrrenGalleryImage[] = useMemo(
    () =>
      aggregated.completed.map(({ image }) => ({
        fileId: image.fileId,
        filename: image.filename,
        mimeType: image.mimeType || "image/png",
        sizeBytes: image.sizeBytes,
        previewUrl: image.previewUrl,
      })),
    [aggregated.completed]
  );

  const hasTiles =
    aggregated.completed.length > 0 || aggregated.pending.length > 0;

  if (!hasTiles && aggregated.errors.length > 0) {
    return (
      <div
        data-slot="generated-images"
        data-status="error"
        className={cn("orren-gen-image-error", className)}
        role="status"
      >
        <AlertTriangle size={14} />
        <span>{aggregated.errors[0]}</span>
      </div>
    );
  }

  const status =
    aggregated.pending.length > 0
      ? "generating"
      : aggregated.completed.length > 0
        ? "complete"
        : "error";

  return (
    <div
      data-slot="generated-images"
      data-status={status}
      data-completed-count={aggregated.completed.length}
      data-pending-count={aggregated.pending.length}
      className={cn("orren-gen-image-card", className)}
    >
      <div className="orren-gen-image-grid">
        {aggregated.completed.map(({ key, image, prompt }, idx) => (
          <GeneratedImageTile
            key={key}
            image={image}
            prompt={prompt}
            seed={idx}
            onOpen={() => openImageGallery(galleryImages, idx)}
          />
        ))}
        {aggregated.pending.map((item, idx) => {
          const started =
            item.startedAt ??
            fallbackStartMapRef.current.get(item.callKey) ??
            nowMs;
          const timerLabel = formatElapsedSeconds(nowMs - started);
          return (
            <div
              key={item.key}
              className="orren-gen-image-skeleton"
              role="status"
              aria-live="polite"
            >
              <LatentDiffusionField
                seed={aggregated.completed.length + idx}
                compact
                label={item.label}
                timerLabel={timerLabel}
              />
            </div>
          );
        })}
      </div>
      {aggregated.errors.map((errText, idx) => (
        <div
          key={`err-${idx}`}
          className="orren-gen-image-error"
          role="status"
        >
          <AlertTriangle size={14} />
          <span>{errText}</span>
        </div>
      ))}
      {aggregated.modelNames.length > 0 && (
        <div className="orren-gen-image-meta">
          <Sparkles size={11} aria-hidden="true" />
          <span>{aggregated.modelNames.join(" · ")}</span>
        </div>
      )}
    </div>
  );
}
