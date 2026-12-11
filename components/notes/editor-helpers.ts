export type ToolbarAction =
  | "h2"
  | "bold"
  | "italic"
  | "list"
  | "checklist"
  | "quote"
  | "link";

export type SelectionTransformResult = {
  nextValue: string;
  nextSelectionStart: number;
  nextSelectionEnd: number;
};

export const MAX_IMPORT_BYTES = 200 * 1024;
const ALLOWED_IMPORT_EXTENSIONS = [".md", ".txt"];

function prefixSelectedLines(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
  placeholder: string,
): SelectionTransformResult {
  if (selectionStart === selectionEnd) {
    const needsLeadingNewline =
      selectionStart > 0 && value[selectionStart - 1] !== "\n";
    const lead = needsLeadingNewline ? "\n" : "";
    const inserted = `${lead}${prefix}${placeholder}`;
    const nextValue =
      value.slice(0, selectionStart) + inserted + value.slice(selectionEnd);
    const start = selectionStart + lead.length + prefix.length;
    return {
      nextValue,
      nextSelectionStart: start,
      nextSelectionEnd: start + placeholder.length,
    };
  }

  const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
  const lineEndIndex = value.indexOf("\n", selectionEnd);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
  const block = value.slice(lineStart, lineEnd);
  const transformed = block
    .split("\n")
    .map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`))
    .join("\n");

  const nextValue =
    value.slice(0, lineStart) + transformed + value.slice(lineEnd);
  return {
    nextValue,
    nextSelectionStart: lineStart,
    nextSelectionEnd: lineStart + transformed.length,
  };
}

function wrapSelection(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  before: string,
  after: string,
  placeholder: string,
): SelectionTransformResult {
  const selected = value.slice(selectionStart, selectionEnd);
  const inner = selected || placeholder;
  const inserted = `${before}${inner}${after}`;
  const nextValue =
    value.slice(0, selectionStart) + inserted + value.slice(selectionEnd);
  const start = selectionStart + before.length;
  return {
    nextValue,
    nextSelectionStart: start,
    nextSelectionEnd: start + inner.length,
  };
}

export function applyMarkdownToolbarAction(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: ToolbarAction,
): SelectionTransformResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));

  switch (action) {
    case "h2":
      return prefixSelectedLines(value, start, end, "## ", "Titolo sezione");
    case "bold":
      return wrapSelection(value, start, end, "**", "**", "testo in grassetto");
    case "italic":
      return wrapSelection(value, start, end, "*", "*", "testo in corsivo");
    case "list":
      return prefixSelectedLines(value, start, end, "- ", "Elemento elenco");
    case "checklist":
      return prefixSelectedLines(value, start, end, "- [ ] ", "Attività da fare");
    case "quote":
      return prefixSelectedLines(value, start, end, "> ", "Citazione");
    case "link": {
      const selected = value.slice(start, end);
      const label = selected || "testo del link";
      const urlPlaceholder = "https://";
      const inserted = `[${label}](${urlPlaceholder})`;
      const nextValue = value.slice(0, start) + inserted + value.slice(end);
      const urlStart = start + label.length + 3;
      return {
        nextValue,
        nextSelectionStart: urlStart,
        nextSelectionEnd: urlStart + urlPlaceholder.length,
      };
    }
  }
}

export function validateImportFile(file: {
  name: string;
  size: number;
}): { ok: true } | { ok: false; message: string } {
  const lowerName = file.name.trim().toLowerCase();
  const hasAllowedExtension = ALLOWED_IMPORT_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );
  if (!hasAllowedExtension) {
    return {
      ok: false,
      message: "Seleziona un file .md oppure .txt.",
    };
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      message: "Il file supera il limite massimo di 200 KB.",
    };
  }
  return { ok: true };
}

export type LocalNoteDraft = {
  content: string;
  title?: string;
  savedAt: string;
};

export function readLocalDraft(
  key: string,
  storage?: Pick<Storage, "getItem">,
): LocalNoteDraft | null {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return null;
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalNoteDraft>;
    if (typeof parsed.content !== "string") return null;
    return {
      content: parsed.content,
      title: typeof parsed.title === "string" ? parsed.title : undefined,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    };
  } catch {
    return null;
  }
}

export function writeLocalDraft(
  key: string,
  draft: LocalNoteDraft,
  storage?: Pick<Storage, "setItem">,
): boolean {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return false;
    store.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalDraft(
  key: string,
  storage?: Pick<Storage, "removeItem">,
): void {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return;
    store.removeItem(key);
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }
}
