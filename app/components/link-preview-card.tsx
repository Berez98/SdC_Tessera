"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link.js";
import { ExternalLink, Link2, Loader2, X } from "lucide-react";
import { previewPostLink } from "../actions/posts.ts";
import type { LinkPreviewData } from "../../lib/feed/action-types.ts";
import { extractFirstHttpUrl, parseClientHttpUrl } from "../../lib/feed/link-detection.ts";
import { InternalLinkBody } from "./internal-link-card.tsx";

export function useDynamicLinkPreview(content: string) {
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  const detectedUrl = extractFirstHttpUrl(content, origin);
  const [dismissedUrl, setDismissedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<LinkPreviewData | null>(null);
  const requestIdRef = useRef(0);
  const immediateRef = useRef(false);
  const previewUrlRef = useRef<string | null>(null);

  previewUrlRef.current = preview?.url ?? null;

  useEffect(() => {
    if (!detectedUrl) {
      requestIdRef.current++;
      setLoading(false);
      setPreview(null);
      setDismissedUrl(null);
      return;
    }

    if (dismissedUrl && dismissedUrl !== detectedUrl) {
      setDismissedUrl(null);
      return;
    }

    if (dismissedUrl === detectedUrl) {
      requestIdRef.current++;
      setLoading(false);
      setPreview(null);
      return;
    }

    if (previewUrlRef.current === detectedUrl) {
      setLoading(false);
      return;
    }

    const delayMs = immediateRef.current ? 0 : 400;
    immediateRef.current = false;

    const timer = setTimeout(async () => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      try {
        const result = await previewPostLink(detectedUrl);
        if (requestId !== requestIdRef.current) return;
        if (result.ok) {
          setPreview(result.data);
        } else if (result.code === "validation") {
          setPreview(null);
          setDismissedUrl(detectedUrl);
        } else {
          setPreview({
            url: detectedUrl,
            title: null,
            description: null,
            imageUrl: null,
            metadataAvailable: false,
          });
        }
      } catch {
        if (requestId !== requestIdRef.current) return;
        setPreview({
          url: detectedUrl,
          title: null,
          description: null,
          imageUrl: null,
          metadataAvailable: false,
        });
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [detectedUrl, dismissedUrl]);

  const markPaste = useCallback(() => {
    immediateRef.current = true;
  }, []);

  const dismiss = useCallback(() => {
    requestIdRef.current++;
    setLoading(false);
    setPreview(null);
    setDismissedUrl(detectedUrl);
  }, [detectedUrl]);

  const reset = useCallback((initialPreview: LinkPreviewData | null = null) => {
    requestIdRef.current++;
    immediateRef.current = false;
    setLoading(false);
    setDismissedUrl(null);
    setPreview(initialPreview);
  }, []);

  const activeLinkUrl = detectedUrl && dismissedUrl !== detectedUrl ? detectedUrl : null;
  const resolvedPreview = activeLinkUrl && preview?.url === activeLinkUrl ? preview : null;

  return {
    activeLinkUrl,
    loading: Boolean(activeLinkUrl) && (loading || !resolvedPreview),
    preview: resolvedPreview,
    markPaste,
    dismiss,
    reset,
  };
}

type CardProps = {
  url: string;
  loading: boolean;
  preview: LinkPreviewData | null;
  disabled?: boolean;
  onRemove: () => void;
};

export function LinkPreviewCard({
  url,
  loading,
  preview,
  disabled = false,
  onRemove,
}: CardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [preview?.imageUrl, url]);

  const parsed = parseClientHttpUrl(url);
  const safeHref = parsed?.href ?? url;
  const internalHref = parsed?.pathname ?? url;
  const hostname = parsed?.hostname.replace(/^www\./, "") ?? url;
  const safeImage = preview?.imageUrl ? parseClientHttpUrl(preview.imageUrl)?.href ?? null : null;
  const displayTitle = preview?.title || hostname;
  const isInternal = Boolean(preview?.internal);

  return (
    <div
      className="relative overflow-hidden rounded-md border border-outline-variant bg-surface-container"
      aria-label="Anteprima del link rilevato"
    >
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant bg-surface-container-high px-3 py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-body text-label-sm font-medium text-on-surface-variant">
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            {loading ? "Caricamento anteprima link..." : "Anteprima link"}
          </span>
        </span>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          className="inline-flex min-h-8 items-center gap-1 rounded-sm px-2 py-1 font-body text-label-sm font-medium text-on-surface-variant transition-colors hover:bg-surface-container-lowest hover:text-on-surface disabled:opacity-50"
          aria-label="Rimuovi anteprima"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Rimuovi anteprima</span>
        </button>
      </div>

      {!loading && isInternal && preview?.internal ? (
        <Link
          href={internalHref}
          className="block p-3 transition-colors hover:bg-surface-container-high"
        >
          <InternalLinkBody target={preview.internal} />
        </Link>
      ) : (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="block transition-colors hover:bg-surface-container-high"
        >
          {!loading && safeImage && !imageFailed && (
            <img
              src={safeImage}
              alt=""
              className="max-h-48 w-full object-cover"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
            />
          )}
          <span className="block space-y-1 p-3">
            <span className="flex items-start justify-between gap-2 font-title text-title-lg text-on-surface">
              <span className="break-words">{loading ? hostname : displayTitle}</span>
              <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
            </span>
            {!loading && preview?.description && (
              <span className="block break-words font-body text-label-sm text-on-surface-variant">
                {preview.description}
              </span>
            )}
            <span className="block break-all font-body text-label-sm font-medium text-primary">
              {safeHref}
            </span>
          </span>
        </a>
      )}
    </div>
  );
}
