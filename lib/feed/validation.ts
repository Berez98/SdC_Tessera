import { parseHttpUrl } from "../opengraph.ts";

export type PostField = "content" | "linkUrl" | "imagePath";

export type PostInputValidation<T> =
  | { ok: true; data: T }
  | {
    ok: false;
    message: string;
    fieldErrors?: Partial<Record<PostField, string>>;
  };

export type CreatePostInput = {
  content: string | null;
  linkUrl: string | null;
  imagePath: string | null;
};

export type UpdatePostInput = {
  content: string | null;
  linkUrl: string | null;
};

function readOptionalText(value: unknown, field: PostField) {
  if (value === undefined || value === null) return { ok: true as const, value: null };
  if (typeof value !== "string") {
    return {
      ok: false as const,
      message: "Contenuto non valido.",
      fieldErrors: { [field]: "Inserisci un valore valido." },
    };
  }
  return { ok: true as const, value };
}

function readContent(value: unknown) {
  const parsed = readOptionalText(value, "content");
  if (!parsed.ok) return parsed;
  if (parsed.value === null) return parsed;
  if (Array.from(parsed.value).length > 2000) {
    return {
      ok: false as const,
      message: "Il testo non puo superare 2000 caratteri.",
      fieldErrors: { content: "Usa al massimo 2000 caratteri." },
    };
  }
  return { ok: true as const, value: parsed.value.trim() || null };
}

function readLink(value: unknown) {
  const parsed = readOptionalText(value, "linkUrl");
  if (!parsed.ok) return parsed;
  if (parsed.value === null || parsed.value.trim() === "") {
    return { ok: true as const, value: null };
  }
  const url = parseHttpUrl(parsed.value);
  if (!url) {
    return {
      ok: false as const,
      message: "Inserisci un link HTTP o HTTPS valido.",
      fieldErrors: { linkUrl: "Il link deve iniziare con http:// o https://." },
    };
  }
  return { ok: true as const, value: url.href };
}

function recordInput(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function validateCreatePost(input: unknown, userId: string): PostInputValidation<CreatePostInput> {
  if (!recordInput(input)) {
    return { ok: false, message: "I dati del post non sono validi." };
  }

  const content = readContent(input.content);
  const linkUrl = readLink(input.linkUrl);
  const rawImagePath = readOptionalText(input.imagePath, "imagePath");
  if (!content.ok) return content;
  if (!linkUrl.ok) return linkUrl;
  if (!rawImagePath.ok) return rawImagePath;

  const imagePath = rawImagePath.value?.trim() || null;
  if (
    imagePath !== null
    && !new RegExp(
      `^${userId}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.webp$`,
      "i",
    ).test(imagePath)
  ) {
    return {
      ok: false,
      message: "Il percorso della foto non appartiene all'utente corrente.",
      fieldErrors: { imagePath: "Carica una nuova foto nel tuo spazio personale." },
    };
  }

  if (!content.value && !linkUrl.value && !imagePath) {
    return { ok: false, message: "Aggiungi testo, un link o una foto." };
  }

  return {
    ok: true,
    data: { content: content.value, linkUrl: linkUrl.value, imagePath },
  };
}

export function validateUpdatePost(
  input: unknown,
  hasImage: boolean,
): PostInputValidation<UpdatePostInput> {
  if (!recordInput(input)) {
    return { ok: false, message: "I dati del post non sono validi." };
  }

  const content = readContent(input.content);
  const linkUrl = readLink(input.linkUrl);
  if (!content.ok) return content;
  if (!linkUrl.ok) return linkUrl;
  if (!content.value && !linkUrl.value && !hasImage) {
    return { ok: false, message: "Un post deve contenere testo, un link o una foto." };
  }
  return { ok: true, data: { content: content.value, linkUrl: linkUrl.value } };
}
