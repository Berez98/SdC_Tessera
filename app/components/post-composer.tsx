"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPost } from "../actions/posts.ts";
import { compressImage, ImageCompressionError } from "../../lib/media/compress-image.ts";
import { createClient } from "../../lib/supabase/client.ts";

type Props = {
  userId: string;
  onCreated: (postId: string) => void;
};

type SubmitPhase = "idle" | "compressing" | "uploading" | "publishing";

export function PostComposer({ userId, onCreated }: Props) {
  const [content, setContent] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const pending = phase !== "idle";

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
        linkUrl,
        imagePath,
      });
      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setContent("");
      setLinkUrl("");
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
    <section className="rounded-xl border bg-white p-4 shadow-sm" aria-labelledby="composer-heading">
      <h2 className="text-lg font-semibold" id="composer-heading">Condividi con il gruppo</h2>
      <form className="mt-3 space-y-3" onSubmit={submit}>
        <div>
          <label htmlFor="post-content">Testo</label>
          <textarea
            className="field min-h-24 resize-y"
            id="post-content"
            maxLength={2000}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            disabled={pending}
            aria-invalid={Boolean(fieldErrors.content)}
            aria-describedby={fieldErrors.content ? "post-content-error" : "post-content-help"}
            placeholder="Scrivi un aggiornamento..."
          />
          <p className="mt-1 text-right text-sm text-slate-600" id="post-content-help">
            {Array.from(content).length}/2000
          </p>
          {fieldErrors.content && (
            <p className="text-sm text-red-800" id="post-content-error">{fieldErrors.content}</p>
          )}
        </div>
        <div>
          <label htmlFor="post-link">Link a un articolo (facoltativo)</label>
          <input
            className="field"
            id="post-link"
            type="url"
            inputMode="url"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            disabled={pending}
            aria-invalid={Boolean(fieldErrors.linkUrl)}
            aria-describedby={fieldErrors.linkUrl ? "post-link-error" : undefined}
            placeholder="https://..."
          />
          {fieldErrors.linkUrl && (
            <p className="mt-1 text-sm text-red-800" id="post-link-error">{fieldErrors.linkUrl}</p>
          )}
        </div>
        <div>
          <label htmlFor="post-image">Foto (facoltativa, una sola)</label>
          <input
            className="field file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2"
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
          <p className="mt-1 text-sm text-slate-600" id="post-image-help">
            Massimo 10 MiB originale; la foto viene convertita in WebP sotto 1 MiB.
          </p>
          {fieldErrors.imagePath && (
            <p className="mt-1 text-sm text-red-800" id="post-image-error">{fieldErrors.imagePath}</p>
          )}
          {previewUrl && file && (
            <div className="mt-3 flex items-start gap-3">
              <img className="h-24 w-24 rounded-lg object-cover" src={previewUrl} alt="Anteprima della foto selezionata" />
              <div className="min-w-0">
                <p className="break-all text-sm">{file.name}</p>
                <button className="link mt-2" type="button" onClick={removeFile} disabled={pending}>
                  Rimuovi foto
                </button>
              </div>
            </div>
          )}
        </div>
        {phaseLabel && <p role="status" aria-live="polite">{phaseLabel}</p>}
        {notice && <p role="status" aria-live="polite" className="text-green-800">{notice}</p>}
        {errorMessage && <p role="alert" aria-live="polite" className="text-red-800">{errorMessage}</p>}
        <button className="button w-full sm:w-auto" type="submit" disabled={pending}>
          {pending ? "Attendi..." : "Pubblica"}
        </button>
      </form>
    </section>
  );
}
