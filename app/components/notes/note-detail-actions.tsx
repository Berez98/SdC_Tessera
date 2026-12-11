"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useRef, useState } from "react";
import { Download, Pencil, Trash2 } from "lucide-react";
import { slugifyNoteTitle } from "../../../components/notes/markdown-utils.ts";
import { deleteNote } from "../../actions/notes.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";

type Props = {
  noteId: string;
  title: string;
  content: string;
  canManage: boolean;
};

export function NoteDetailActions({ noteId, title, content, canManage }: Props) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const busyRef = useRef(false);

  function handleExportMarkdown() {
    const markdownText = `# ${title}\n\n${content}\n`;
    const blob = new Blob([markdownText], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slugifyNoteTitle(title)}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleConfirmDelete() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorMessage("");
    try {
      const result = await deleteNote(noteId);
      if (!result.ok) {
        setConfirmOpen(false);
        setErrorMessage(result.message);
        return;
      }
      router.push("/notes");
      router.refresh();
    } catch {
      setConfirmOpen(false);
      setErrorMessage("Impossibile eliminare l'appunto. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleExportMarkdown}
          className="button-secondary min-h-10 px-3 text-xs sm:text-sm"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Esporta .md</span>
        </button>

        {canManage && (
          <>
            <Link
              href={`/notes/${noteId}/edit`}
              className="button-secondary min-h-10 px-3 text-xs sm:text-sm"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>Modifica</span>
            </Link>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={busy}
              className="button-danger min-h-10 px-3 text-xs sm:text-sm"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Elimina</span>
            </button>
          </>
        )}
      </div>

      {errorMessage && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {errorMessage}
        </p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Eliminare questo appunto?"
        description="L'appunto verrà eliminato definitivamente."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
