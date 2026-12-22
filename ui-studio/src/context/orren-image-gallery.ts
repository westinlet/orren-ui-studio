"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { OrrenGalleryImage } from "../components/primitives/orren-image-gallery";

/** Image previews and a message-scoped gallery, independent of live chat transport. */
export function useOrrenImageGallery(
  sessionId: string | null,
  loadFile: ((fileId: string) => Promise<Blob | null>) | null,
  onError?: (message: string) => void
) {
  const [filePreviewUrls, setFilePreviewUrls] = useState<Record<string, string>>({});
  const [filePreviewErrors, setFilePreviewErrors] = useState<Record<string, boolean>>({});
  const filePreviewUrlsRef = useRef<Record<string, string>>({});
  const filePreviewInflightRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const [galleryState, setGalleryState] = useState<{
    images: OrrenGalleryImage[];
    index: number;
  } | null>(null);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const urlsRef = filePreviewUrlsRef;
    return () => {
      mounted.current = false;
      for (const url of Object.values(urlsRef.current)) {
        if (url.startsWith("blob:")) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore
          }
        }
      }
      urlsRef.current = {};
    };
  }, []);

  const registerLocalPreviewUrl = useCallback((fileId: string, file: File) => {
    if (typeof URL === "undefined" || !file.type.startsWith("image/")) return;
    try {
      const objectUrl = URL.createObjectURL(file);
      filePreviewUrlsRef.current[fileId] = objectUrl;
      setFilePreviewUrls((prev) => ({ ...prev, [fileId]: objectUrl }));
    } catch {
      // ignore object URL creation errors
    }
  }, []);

  useEffect(() => {
    setFilePreviewErrors({});
  }, [sessionId, loadFile]);

  const requestFilePreviewUrl = useCallback(
    async (
      fileId: string,
      options?: { force?: boolean }
    ): Promise<string | null> => {
      if (!fileId) return null;
      const cached = filePreviewUrlsRef.current[fileId];
      if (cached && !options?.force) return cached;
      if (!loadFile) return null;
      const cacheKey = `${sessionId}:${fileId}`;
      const existingPromise = filePreviewInflightRef.current.get(cacheKey);
      if (existingPromise) return existingPromise;

      if (options?.force) {
        setFilePreviewErrors((prev) => {
          if (!prev[fileId]) return prev;
          const next = { ...prev };
          delete next[fileId];
          return next;
        });
      }

      const promise = (async () => {
        const retryDelaysMs = [350, 1000];
        let lastErr: unknown = null;
        try {
          for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
            try {
              const blob = await loadFile(fileId);
              // A transcript may have closed or switched sessions while fetching.
              if (!blob || !mounted.current) return null;
              const prevUrl = filePreviewUrlsRef.current[fileId];
              if (prevUrl && prevUrl.startsWith("blob:")) {
                try {
                  URL.revokeObjectURL(prevUrl);
                } catch {
                  // ignore
                }
              }
              const objectUrl = URL.createObjectURL(blob);
              filePreviewUrlsRef.current[fileId] = objectUrl;
              setFilePreviewUrls((prev) => ({ ...prev, [fileId]: objectUrl }));
              setFilePreviewErrors((prev) => {
                if (!prev[fileId]) return prev;
                const next = { ...prev };
                delete next[fileId];
                return next;
              });
              return objectUrl;
            } catch (err) {
              lastErr = err;
              if (!mounted.current) return null;
              if (attempt < retryDelaysMs.length) {
                await new Promise((resolve) =>
                  setTimeout(resolve, retryDelaysMs[attempt])
                );
                if (!mounted.current) return null;
              }
            }
          }
          if (lastErr && mounted.current) {
            setFilePreviewErrors((prev) => ({ ...prev, [fileId]: true }));
          }
          return null;
        } finally {
          filePreviewInflightRef.current.delete(cacheKey);
        }
      })();

      filePreviewInflightRef.current.set(cacheKey, promise);
      return promise;
    },
    [sessionId, loadFile]
  );

  const openImageGallery = useCallback(
    (images: OrrenGalleryImage[], initialIndex = 0) => {
      if (!images || images.length === 0) return;
      const clamped = Math.max(0, Math.min(initialIndex, images.length - 1));
      setGalleryState({ images, index: clamped });
    },
    []
  );

  const closeImageGallery = useCallback(() => {
    setGalleryState(null);
  }, []);

  const setGalleryIndex = useCallback((nextIndex: number) => {
    setGalleryState((prev) => {
      if (!prev || prev.images.length === 0) return prev;
      const clamped = Math.max(0, Math.min(nextIndex, prev.images.length - 1));
      return { ...prev, index: clamped };
    });
  }, []);

  const downloadSessionFile = useCallback(
    async (fileId: string, filename: string) => {
      if (!loadFile) return;
      try {
        const blob = await loadFile(fileId);
        if (!blob || !mounted.current) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (err) {
        onError?.(
          err instanceof Error ? err.message : "Failed to download file."
        );
      }
    },
    [loadFile, onError]
  );

  return useMemo(() => ({
    filePreviewUrls, filePreviewErrors, requestFilePreviewUrl, registerLocalPreviewUrl,
    galleryState, openImageGallery, closeImageGallery, setGalleryIndex, downloadSessionFile,
  }), [
    filePreviewUrls, filePreviewErrors, requestFilePreviewUrl, registerLocalPreviewUrl,
    galleryState, openImageGallery, closeImageGallery, setGalleryIndex, downloadSessionFile,
  ]);
}

const GalleryContext = createContext<ReturnType<typeof useOrrenImageGallery> | null>(null);
export const OrrenImageGalleryProvider = GalleryContext.Provider;

export function useGalleryContext() {
  const gallery = useContext(GalleryContext);
  if (!gallery) throw new Error("Image attachments require an OrrenProvider or OrrenImageGalleryProvider.");
  return gallery;
}
