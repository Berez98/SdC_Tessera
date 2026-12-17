"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { createPost } from "../actions/posts.ts";
import { compressImage, ImageCompressionError } from "../../lib/media/compress-image.ts";
import { createClient } from "../../lib/supabase/client.ts";
import { AutoResizeTextarea } from "./auto-resize-textarea.tsx";
import { LinkPreviewCard, useDynamicLinkPreview } from "./link-preview-card.tsx";

type Props = {
  userId: string;
  onCreated: (postId: string) => void;
};

type SubmitPhase = "idle" | "compressing" | "uploading" | "publishing";

export function PostComposer({ userId, onCreated }: Props) {
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const pending = phase !== "idle";

  const linkPreview = useDynamicLinkPreview(content);

  useEffect(() => {
    if (!file) return setPreviewUrl(null);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setErrorMessage("");
    setFieldErrors({});
    setNotice("");

    try {
      let imagePath: string | null = null;
      if (file) {
        setPhase("compressing");
        const compressed = await compressImage(file);
        imagePath = `${userId}/${crypto.randomUUID()}.webp`;
        setPhase("uploading");
        const { error } = await createClient()
          .storage
          .from("post-images")
          .upload(imagePath, compressed, {
            contentType: "image/webp",
            cacheControl: "3600",
            upsert: false,
          });
        if (error) {
          console.error("Post image upload failed", { code: error.name });
          setErrorMessage("Impossibile caricare la foto. Riprova.");
          return;
        }
      }

      setPhase("publishing");
      const result = await createPost({
        content,
        linkUrl: linkPreview.activeLinkUrl,
        imagePath,
      });
      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setContent("");
      linkPreview.reset();
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setNotice("Post pubblicato.");
      onCreated(result.postId);
    } catch (error) {
      setErrorMessage(error instanceof ImageCompressionError
        ? error.message
        : "Impossibile pubblicare il post. Riprova.");
    } finally {
      setPhase("idle");
      pendingRef.current = false;
    }
  }

  function removeFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  const phaseLabel = phase === "compressing"
    ? "Compressione foto in corso..."
    : phase === "uploading"
      ? "Caricamento foto in corso..."
      : phase === "publishing"
        ? "Pubblicazione in corso..."
        : "";

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="post-content">Testo</label>
        <AutoResizeTextarea
          className="field min-h-24"
          id="post-content"
          maxLength={2000}
          value={content}
          onPaste={() => linkPreview.markPaste()}
          onChange={(event) => setContent(event.target.value)}
          disabled={pending}
          aria-invalid={Boolean(fieldErrors.content || fieldErrors.linkUrl)}
          aria-describedby={fieldErrors.content
            ? "post-content-error"
            : fieldErrors.linkUrl
              ? "post-link-error"
              : "post-content-help"}
          placeholder="Scrivi un aggiornamento o incolla un link..."
        />
        <div className="mt-1 flex items-center justify-between gap-2 font-body text-label-sm text-on-surface-variant">
          <span>I link incollati generano automaticamente un&apos;anteprima.</span>
          <span id="post-content-help">{Array.from(content).length}/2000</span>
        </div>
        {fieldErrors.content && (
          <p className="mt-1 font-body text-body-md text-on-error" id="post-content-error">{fieldErrors.content}</p>
        )}
        {fieldErrors.linkUrl && (
          <p className="mt-1 font-body text-body-md text-on-error" id="post-link-error">{fieldErrors.linkUrl}</p>
        )}
      </div>

      {linkPreview.activeLinkUrl && (
        <LinkPreviewCard
          url={linkPreview.activeLinkUrl}
          loading={linkPreview.loading}
          preview={linkPreview.preview}
          disabled={pending}
          onRemove={linkPreview.dismiss}
        />
      )}

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="post-image">Foto (facoltativa, una sola)</label>
        <input
          className="field file:mr-3 file:rounded-md file:border-0 file:bg-surface-container-high file:px-3 file:py-1.5 file:font-label file:text-label-sm file:text-on-surface"
          id="post-image"
          ref={fileInput}
          type="file"
          accept="image/*"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setErrorMessage("");
            setFieldErrors({});
          }}
          disabled={pending}
          aria-invalid={Boolean(fieldErrors.imagePath)}
          aria-describedby={fieldErrors.imagePath ? "post-image-error" : "post-image-help"}
        />
        <p className="mt-1 font-body text-label-sm text-on-surface-variant" id="post-image-help">
          Massimo 10 MiB originale; la foto viene convertita in WebP sotto 1 MiB.
        </p>
        {fieldErrors.imagePath && (
          <p className="mt-1 font-body text-body-md text-on-error" id="post-image-error">{fieldErrors.imagePath}</p>
        )}
        {previewUrl && file && (
          <div className="mt-3 flex items-start gap-3 rounded-md border border-outline-variant bg-surface-container p-3">
            <img className="h-20 w-20 rounded-md object-cover" src={previewUrl} alt="Anteprima della foto selezionata" />
            <div className="min-w-0 flex-1">
              <p className="break-all font-body text-body-md font-medium text-on-surface">{file.name}</p>
              <button className="link mt-2 font-body text-body-md" type="button" onClick={removeFile} disabled={pending}>
                Rimuovi foto
              </button>
            </div>
          </div>
        )}
      </div>
      {phaseLabel && <p role="status" aria-live="polite" className="font-body text-body-md text-on-surface-variant">{phaseLabel}</p>}
      {notice && <p role="status" aria-live="polite" className="font-body text-body-md font-medium text-on-success-container">{notice}</p>}
      {errorMessage && <p role="alert" aria-live="polite" className="font-body text-body-md font-medium text-on-error">{errorMessage}</p>}
      <button className="button w-full sm:w-auto" type="submit" disabled={pending}>
        <Send className="h-4 w-4" aria-hidden="true" />
        <span>{pending ? "Attendi..." : "Pubblica"}</span>
      </button>
    </form>
  );
}
