"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Bold,
  CheckSquare,
  Columns2,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  PenLine,
  Quote,
  Upload,
} from "lucide-react";
import { MarkdownViewer } from "./MarkdownViewer.tsx";
import {
  applyMarkdownToolbarAction,
  clearLocalDraft,
  readLocalDraft,
  validateImportFile,
  writeLocalDraft,
  type LocalNoteDraft,
  type ToolbarAction,
} from "./editor-helpers.ts";

type Props = {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  draftKey: string;
  draftTitle?: string;
  onRestoreTitle?: (title: string) => void;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
};

type MobileMode = "write" | "preview";
type DesktopMode = "split" | "write" | "preview";

const TOOLBAR_ITEMS: Array<{
  action: ToolbarAction;
  label: string;
  icon: typeof Heading2;
}> = [
  { action: "h2", label: "H2", icon: Heading2 },
  { action: "bold", label: "Grassetto", icon: Bold },
  { action: "italic", label: "Corsivo", icon: Italic },
  { action: "list", label: "Elenco", icon: List },
  { action: "checklist", label: "Checklist", icon: CheckSquare },
  { action: "quote", label: "Citazione", icon: Quote },
  { action: "link", label: "Link", icon: Link2 },
];

export { clearLocalDraft as clearNoteDraft };

export function MarkdownEditor({
  id = "note-content",
  value,
  onChange,
  draftKey,
  draftTitle,
  onRestoreTitle,
  disabled = false,
  placeholder = "Scrivi i tuoi appunti in Markdown (titoli ##, elenchi, checklist - [ ], link...)",
  maxLength = 50_000,
  ariaInvalid,
  ariaDescribedBy,
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initialValueRef = useRef(value);
  const [mobileMode, setMobileMode] = useState<MobileMode>("write");
  const [desktopMode, setDesktopMode] = useState<DesktopMode>("split");
  const [pendingDraft, setPendingDraft] = useState<LocalNoteDraft | null>(null);
  const [importError, setImportError] = useState("");
  const [importStatus, setImportStatus] = useState("");

  useEffect(() => {
    const stored = readLocalDraft(draftKey);
    if (!stored) return;
    const hasContentDiff = stored.content.trim() !== "" && stored.content !== initialValueRef.current;
    const hasTitleDiff =
      typeof stored.title === "string"
      && stored.title.trim() !== ""
      && stored.title !== (draftTitle ?? "");
    if (hasContentDiff || hasTitleDiff) {
      setPendingDraft(stored);
    }
    // Check once per draftKey mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  useEffect(() => {
    if (disabled) return;
    const isInitialUnchanged =
      value === initialValueRef.current && (!draftTitle || draftTitle.trim() === "");
    if (isInitialUnchanged && value.trim() === "") return;

    const timer = window.setTimeout(() => {
      if (value.trim() === "" && (!draftTitle || draftTitle.trim() === "")) {
        clearLocalDraft(draftKey);
        return;
      }
      writeLocalDraft(draftKey, {
        content: value,
        title: draftTitle,
        savedAt: new Date().toISOString(),
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [disabled, draftKey, draftTitle, value]);

  function handleToolbar(action: ToolbarAction) {
    if (disabled) return;
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const transformed = applyMarkdownToolbarAction(value, start, end, action);
    onChange(transformed.nextValue);
    setMobileMode("write");
    if (desktopMode === "preview") setDesktopMode("split");

    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(
        transformed.nextSelectionStart,
        transformed.nextSelectionEnd,
      );
    });
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setImportError("");
    setImportStatus("");
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const check = validateImportFile(file);
    if (!check.ok) {
      setImportError(check.message);
      return;
    }

    try {
      const text = await file.text();
      if (Array.from(text).length > maxLength) {
        setImportError(
          `Il contenuto supera il limite massimo di ${maxLength.toLocaleString("it-IT")} caratteri.`,
        );
        return;
      }
      if (!text.trim()) {
        setImportError("Il file selezionato è vuoto.");
        return;
      }
      onChange(text);
      setImportStatus(`Importato "${file.name}".`);
    } catch {
      setImportError("Impossibile leggere il file selezionato.");
    }
  }

  function handleRestoreDraft() {
    if (!pendingDraft) return;
    onChange(pendingDraft.content);
    if (pendingDraft.title && onRestoreTitle) {
      onRestoreTitle(pendingDraft.title);
    }
    setPendingDraft(null);
  }

  function handleDiscardDraft() {
    clearLocalDraft(draftKey);
    setPendingDraft(null);
  }

  const showEditorOnMobile = mobileMode === "write";
  const showPreviewOnMobile = mobileMode === "preview";
  const showEditorOnDesktop = desktopMode === "split" || desktopMode === "write";
  const showPreviewOnDesktop = desktopMode === "split" || desktopMode === "preview";

  const editorVisibility = `${showEditorOnMobile ? "block" : "hidden"} ${
    showEditorOnDesktop ? "lg:block" : "lg:hidden"
  }`;
  const previewVisibility = `${showPreviewOnMobile ? "block" : "hidden"} ${
    showPreviewOnDesktop ? "lg:block" : "lg:hidden"
  }`;

  return (
    <div className="space-y-3">
      {pendingDraft && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 alert-warning"
        >
          <span>Hai una bozza locale non salvata. Vuoi ripristinarla?</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="button min-h-9 px-3 py-1.5 text-xs"
            >
              Ripristina bozza
            </button>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="button-tonal min-h-9 px-3 py-1.5 text-xs"
            >
              Scarta
            </button>
          </div>
        </div>
      )}

      <div className="rounded-md border border-outline-variant bg-surface-container-lowest">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant bg-surface-container-high p-2">
          <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Formattazione Markdown">
            {TOOLBAR_ITEMS.map(({ action, label, icon: Icon }) => (
              <button
                key={action}
                type="button"
                disabled={disabled}
                onClick={() => handleToolbar(action)}
                title={label}
                aria-label={label}
                className="inline-flex min-h-11 items-center gap-1 rounded-sm px-2.5 py-1.5 font-body text-label-sm font-medium text-on-surface transition-colors hover:bg-surface-container disabled:opacity-50"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.txt,text/markdown,text/plain"
              className="sr-only"
              onChange={(e) => void handleFileChange(e)}
              disabled={disabled}
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => fileInputRef.current?.click()}
              className="button-tonal min-h-10 px-3 py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Importa .md/.txt</span>
            </button>

            <div className="inline-flex rounded-xl border border-outline-variant bg-surface p-0.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMode("write")}
                aria-pressed={mobileMode === "write"}
                className={`inline-flex min-h-9 items-center gap-1 rounded-sm px-2.5 py-1 font-body text-label-sm font-semibold transition-colors ${
                  mobileMode === "write"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Scrivi</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMode("preview")}
                aria-pressed={mobileMode === "preview"}
                className={`inline-flex min-h-9 items-center gap-1 rounded-sm px-2.5 py-1 font-body text-label-sm font-semibold transition-colors ${
                  mobileMode === "preview"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anteprima</span>
              </button>
            </div>

            <div className="hidden rounded-xl border border-outline-variant bg-surface p-0.5 lg:inline-flex">
              <button
                type="button"
                onClick={() => setDesktopMode("write")}
                aria-pressed={desktopMode === "write"}
                className={`inline-flex min-h-9 items-center gap-1 rounded-sm px-2.5 py-1 font-body text-label-sm font-semibold transition-colors ${
                  desktopMode === "write"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Scrivi</span>
              </button>
              <button
                type="button"
                onClick={() => setDesktopMode("split")}
                aria-pressed={desktopMode === "split"}
                className={`inline-flex min-h-9 items-center gap-1 rounded-sm px-2.5 py-1 font-body text-label-sm font-semibold transition-colors ${
                  desktopMode === "split"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Affianca</span>
              </button>
              <button
                type="button"
                onClick={() => setDesktopMode("preview")}
                aria-pressed={desktopMode === "preview"}
                className={`inline-flex min-h-9 items-center gap-1 rounded-sm px-2.5 py-1 font-body text-label-sm font-semibold transition-colors ${
                  desktopMode === "preview"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anteprima</span>
              </button>
            </div>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 divide-y divide-outline-variant lg:divide-y-0 ${
            desktopMode === "split" ? "lg:grid-cols-2 lg:divide-x" : ""
          }`}
        >
          <div className={editorVisibility}>
            <textarea
              ref={textareaRef}
              id={id}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              disabled={disabled}
              maxLength={maxLength}
              placeholder={placeholder}
              aria-invalid={ariaInvalid}
              aria-describedby={ariaDescribedBy}
              rows={14}
              className="block min-h-[18rem] w-full resize-y bg-transparent p-3.5 font-mono text-base leading-relaxed text-on-surface md:text-mono-md placeholder:text-on-surface-variant focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          <div
            className={`${previewVisibility} min-h-[18rem] max-h-[34rem] overflow-y-auto bg-surface-container p-4`}
            aria-label="Anteprima Markdown"
          >
            {value.trim() ? (
              <MarkdownViewer content={value} />
            ) : (
              <p className="font-body text-body-md italic text-on-surface-variant">
                L&apos;anteprima degli appunti apparirà qui.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant px-3.5 py-2 font-body text-label-sm text-on-surface-variant">
          <span>Markdown GFM supportato · HTML grezzo disabilitato</span>
          <span>
            {Array.from(value).length.toLocaleString("it-IT")} /{" "}
            {maxLength.toLocaleString("it-IT")} caratteri
          </span>
        </div>
      </div>

      {importError && (
        <p role="alert" className="font-body text-body-md font-medium text-on-error">
          {importError}
        </p>
      )}
      {importStatus && !importError && (
        <p role="status" className="font-body text-label-sm font-medium text-on-success-container">
          {importStatus}
        </p>
      )}
    </div>
  );
}
