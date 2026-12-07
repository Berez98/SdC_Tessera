"use client";

import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  cleanupOldPosts,
  getOldPostsCleanupPreview,
} from "../actions/post-cleanup.ts";
import type {
  CleanupExecutionResult,
  CleanupPreviewResult,
} from "../../lib/feed/action-types.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";

type Preview = Extract<CleanupPreviewResult, { ok: true }>["data"];
type Threshold = "30" | "90" | "180" | "custom";

function formatDate(value: string) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Data non disponibile";
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  }).format(timestamp);
}

export function CleanupPanel() {
  const [threshold, setThreshold] = useState<Threshold>("30");
  const [customDays, setCustomDays] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const [pendingPaths, setPendingPaths] = useState<string[]>([]);
  const pendingRef = useRef(false);
  const days = threshold === "custom" ? Number(customDays) : Number(threshold);
  const validDays = Number.isSafeInteger(days) && days > 0;

  function invalidatePreview() {
    setPreview(null);
    setConfirmOpen(false);
    setErrorMessage("");
    setFeedback("");
    setPendingPaths([]);
  }

  async function requestPreview() {
    if (pendingRef.current || !validDays) return;
    pendingRef.current = true;
    setPending(true);
    setErrorMessage("");
    setFeedback("");
    setPendingPaths([]);
    try {
      const result = await getOldPostsCleanupPreview(days);
      if (!result.ok) {
        setPreview(null);
        setErrorMessage(result.message);
        return;
      }
      setPreview(result.data);
    } catch {
      setPreview(null);
      setErrorMessage("Impossibile creare l'anteprima. Riprova.");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  async function executeCleanup() {
    if (pendingRef.current || !preview || !validDays) return;
    pendingRef.current = true;
    setPending(true);
    setErrorMessage("");
    setFeedback("");
    setPendingPaths([]);
    try {
      const result: CleanupExecutionResult = await cleanupOldPosts(
        days,
        preview.confirmationToken,
      );
      setConfirmOpen(false);
      setPreview(null);
      if (result.ok) {
        setFeedback(
          `Pulizia completata: ${result.data.deletedPosts} post e ` +
          `${result.data.deletedFiles} file rimossi.`,
        );
        return;
      }
      setErrorMessage(result.message);
      setPendingPaths(result.pendingPaths ?? []);
      if (result.code === "partial") {
        setFeedback(
          `Esito parziale: ${result.deletedPosts ?? 0} post e ` +
          `${result.deletedFiles ?? 0} file rimossi.`,
        );
      }
    } catch {
      setConfirmOpen(false);
      setPreview(null);
      setErrorMessage("Esito della pulizia non verificato. Richiedi una nuova anteprima.");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <section className="card space-y-5" aria-labelledby="cleanup-options">
      <div>
        <h2 className="text-lg font-semibold text-ink" id="cleanup-options">Soglia di conservazione</h2>
        <label className="mt-3 block text-sm font-medium text-ink" htmlFor="cleanup-days-choice">Post piu vecchi di</label>
        <select
          className="field max-w-sm"
          id="cleanup-days-choice"
          value={threshold}
          disabled={pending}
          onChange={(event) => {
            setThreshold(event.target.value as Threshold);
            invalidatePreview();
          }}
        >
          <option value="30">30 giorni</option>
          <option value="90">90 giorni</option>
          <option value="180">180 giorni</option>
          <option value="custom">Giorni personalizzati</option>
        </select>
        {threshold === "custom" && (
          <div className="mt-3 max-w-sm">
            <label className="text-sm font-medium text-ink" htmlFor="cleanup-custom-days">Numero di giorni</label>
            <input
              className="field"
              id="cleanup-custom-days"
              type="number"
              min="1"
              step="1"
              value={customDays}
              disabled={pending}
              onChange={(event) => {
                setCustomDays(event.target.value);
                invalidatePreview();
              }}
              aria-describedby="cleanup-days-help"
            />
            <p className="mt-1 text-xs text-ink-muted sm:text-sm" id="cleanup-days-help">
              Inserisci un intero positivo.
            </p>
          </div>
        )}
      </div>

      <button className="button" type="button" onClick={requestPreview} disabled={pending || !validDays}>
        {pending ? "Attendi..." : "Mostra anteprima"}
      </button>

      {errorMessage && (
        <p role="alert" aria-live="polite" className="break-words text-sm font-medium text-red-700 dark:text-red-400">
          {errorMessage}
        </p>
      )}
      {feedback && (
        <p
          role={errorMessage ? "alert" : "status"}
          aria-live="polite"
          className={errorMessage
            ? "text-sm font-medium text-red-700 dark:text-red-400"
            : "text-sm font-medium text-emerald-700 dark:text-emerald-400"}
        >
          {feedback}
        </p>
      )}
      {preview && (
        <div
          className="space-y-4 rounded-xl border border-border-subtle bg-surface-muted/60 p-4"
          aria-labelledby="cleanup-preview-heading"
        >
          <h3 className="font-semibold text-ink" id="cleanup-preview-heading">Anteprima non distruttiva</h3>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-ink-muted">Post da rimuovere</dt>
              <dd className="text-xl font-bold text-ink">{preview.postCount}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-muted">File immagine presenti</dt>
              <dd className="text-xl font-bold text-ink">{preview.imageCount}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-muted">Cutoff UTC</dt>
              <dd className="text-sm text-ink"><time dateTime={preview.cutoff}>{formatDate(preview.cutoff)}</time></dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-muted">Conferma valida fino a</dt>
              <dd className="text-sm text-ink"><time dateTime={preview.expiresAt}>{formatDate(preview.expiresAt)}</time></dd>
            </div>
          </dl>
          {preview.postCount === 0 ? (
            <p className="text-sm text-ink-muted">Nessun post corrisponde alla soglia selezionata.</p>
          ) : (
            <button
              className="button-danger w-full sm:w-auto"
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={pending}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Elimina {preview.postCount} post e {preview.imageCount} file</span>
            </button>
          )}
        </div>
      )}
      {pendingPaths.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <h3 className="font-semibold">Percorsi da riconciliare</h3>
          <ul className="mt-2 list-inside list-disc break-all text-sm">
            {pendingPaths.map((path) => <li key={path}>{path}</li>)}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen && preview !== null}
        title="Confermare la pulizia?"
        description={preview
          ? `Eliminare ${preview.postCount} post e ${preview.imageCount} file immagine piu vecchi di ${preview.olderThanDays} giorni? L'operazione non e annullabile.`
          : ""}
        confirmLabel="Elimina definitivamente"
        busy={pending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void executeCleanup()}
      />
    </section>
  );
}
