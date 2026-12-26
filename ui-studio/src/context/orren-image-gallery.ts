"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { OrrenGalleryImage } from "../components/primitives/orren-image-gallery";

function revokeBlobUrls(urls: Record<string, string>) {
  for (const url of Object.values(urls)) {
    if (url.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
  }
}

async function fetchBlobWithRetries(
  loadFile: (fileId: string) => Promise<Blob | null>,
  fileId: string,
  isCurrent: () => boolean
): Promise<{ blob: Blob | null; failed: boolean }> {
  const retryDelaysMs = [350, 1000];
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    try {
      const blob = await loadFile(fileId);
      if (!blob || !isCurrent()) return { blob: null, failed: false };
      return { blob, failed: false };
    } catch (err) {
      lastErr = err;
      if (!isCurrent()) return { blob: null, failed: false };
      if (attempt < retryDelaysMs.length) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
        if (!isCurrent()) return { blob: null, failed: false };
      }
    }
  }
  return { blob: null, failed: Boolean(lastErr) };
}

/** Image previews and a message-scoped gallery, independent of live chat transport. */
export function useOrrenImageGallery(
  sessionId: string | null,
  loadFile: ((fileId: string) => Promise<Blob | null>) | null,
  onError?: (message: string) => void,
  authIdentityKey?: string
) {
  const [filePreviewUrls, setFilePreviewUrls] = useState<Record<string, string>>({});
  const [filePreviewErrors, setFilePreviewErrors] = useState<Record<string, boolean>>({});
  const filePreviewUrlsRef = useRef<Record<string, string>>({});
  const filePreviewInflightRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const [galleryState, setGalleryState] = useState<{
    images: OrrenGalleryImage[];
    index: number;
  } | null>(null);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const urlsRef = filePreviewUrlsRef;
    const inflightRef = filePreviewInflightRef;
    return () => {
      mounted.current = false;
      revokeBlobUrls(urlsRef.current);
      urlsRef.current = {};
      inflightRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setGalleryState(null);
    revokeBlobUrls(filePreviewUrlsRef.current);
    filePreviewUrlsRef.current = {};
    filePreviewInflightRef.current.clear();
    setFilePreviewUrls({});
    setFilePreviewErrors({});
  }, [authIdentityKey]);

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
      const capturedAuthKey = authIdentityKeyRef.current;
      const capturedSessionId = sessionId;
      const cacheKey = `${capturedAuthKey ?? ""}:${capturedSessionId}:${fileId}`;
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

      const isCurrent = () =>
        mounted.current &&
        authIdentityKeyRef.current === capturedAuthKey &&
        sessionIdRef.current === capturedSessionId;

      const promise = (async () => {
        try {
          const { blob, failed } = await fetchBlobWithRetries(loadFile, fileId, isCurrent);
          if (!blob) {
            if (failed && isCurrent()) {
              setFilePreviewErrors((prev) => ({ ...prev, [fileId]: true }));
            }
            return null;
          }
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
      const capturedAuthKey = authIdentityKeyRef.current;
      const capturedSessionId = sessionId;
      try {
        const blob = await loadFile(fileId);
        if (
          !blob ||
          !mounted.current ||
          authIdentityKeyRef.current !== capturedAuthKey ||
          sessionIdRef.current !== capturedSessionId
        ) {
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (err) {
        if (authIdentityKeyRef.current !== capturedAuthKey) return;
        onError?.(
          err instanceof Error ? err.message : "Failed to download file."
        );
      }
    },
    [loadFile, onError, sessionId]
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
