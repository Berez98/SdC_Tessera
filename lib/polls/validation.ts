import { isUuid } from "../feed/types.ts";
import type {
  PollField,
  PollInputValidation,
} from "./action-types.ts";

export type CreatePollInput = {
  question: string;
  description: string | null;
  options: string[];
  allowMultiple: boolean;
  closesAt: string | null;
};

export type UpdatePollInput = {
  question: string;
  description: string | null;
  closesAt?: string | null;
};

export type VotePollInput = {
  pollId: string;
  optionIds: string[];
};

const QUESTION_MIN_LENGTH = 3;
const QUESTION_MAX_LENGTH = 300;
const DESCRIPTION_MAX_LENGTH = 1000;
const OPTIONS_MIN_COUNT = 2;
const OPTIONS_MAX_COUNT = 10;
const OPTION_LABEL_MAX_LENGTH = 120;
const BALLOT_MAX_OPTIONS = 10;

type FieldResult<T> =
  | { ok: true; value: T }
  | { ok: false; field: PollField; message: string };

function recordInput(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function failed(
  results: Array<FieldResult<unknown>>,
  message = "Controlla i campi indicati.",
): PollInputValidation<never> {
  const fieldErrors: Partial<Record<PollField, string>> = {};
  for (const result of results) {
    if (!result.ok) fieldErrors[result.field] = result.message;
  }
  return { ok: false, message, fieldErrors };
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function readQuestion(value: unknown): FieldResult<string> {
  const question = typeof value === "string" ? value.trim() : "";
  if (codePointLength(question) < QUESTION_MIN_LENGTH
    || codePointLength(question) > QUESTION_MAX_LENGTH) {
    return {
      ok: false,
      field: "question",
      message: "La domanda deve avere 3-300 caratteri.",
    };
  }
  return { ok: true, value: question };
}

function readDescription(value: unknown): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, field: "description", message: "Inserisci una descrizione valida." };
  }
  if (codePointLength(value) > DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      field: "description",
      message: "La descrizione puo avere al massimo 1000 caratteri.",
    };
  }
  return { ok: true, value: value.trim() || null };
}

function readOptions(value: unknown): FieldResult<string[]> {
  if (!Array.isArray(value) || value.length < OPTIONS_MIN_COUNT || value.length > OPTIONS_MAX_COUNT) {
    return {
      ok: false,
      field: "options",
      message: "Aggiungi da 2 a 10 opzioni distinte.",
    };
  }
  const options: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      return {
        ok: false,
        field: "options",
        message: "Aggiungi da 2 a 10 opzioni distinte.",
      };
    }
    const label = item.trim();
    if (label.length < 1 || codePointLength(label) > OPTION_LABEL_MAX_LENGTH) {
      return {
        ok: false,
        field: "options",
        message: "Ogni opzione deve avere 1-120 caratteri non vuoti.",
      };
    }
    if (options.some((existing) => existing === label)) {
      return {
        ok: false,
        field: "options",
        message: "Le opzioni devono essere diverse tra loro.",
      };
    }
    options.push(label);
  }
  return { ok: true, value: options };
}

function readAllowMultiple(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === "boolean";
}

function readFutureClosesAt(value: unknown): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, field: "closesAt", message: "Inserisci una scadenza valida." };
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    return { ok: false, field: "closesAt", message: "Inserisci una scadenza valida." };
  }
  if (parsed <= Date.now()) {
    return { ok: false, field: "closesAt", message: "La scadenza deve essere nel futuro." };
  }
  return { ok: true, value: new Date(parsed).toISOString() };
}

function readUpdatedClosesAt(
  value: unknown,
  currentClosesAt: string | null,
): FieldResult<string | null | undefined> {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    return { ok: false, field: "closesAt", message: "Inserisci una scadenza valida." };
  }
  const parsed = Date.parse(value);
  if (currentClosesAt !== null && parsed === Date.parse(currentClosesAt)) {
    return { ok: true, value: currentClosesAt };
  }
  if (parsed <= Date.now()) {
    return { ok: false, field: "closesAt", message: "La scadenza deve essere nel futuro." };
  }
  return { ok: true, value: new Date(parsed).toISOString() };
}

export function validateCreatePoll(input: unknown): PollInputValidation<CreatePollInput> {
  if (!recordInput(input)) {
    return { ok: false, message: "I dati del sondaggio non sono validi.", fieldErrors: {} };
  }
  if (!readAllowMultiple(input.allowMultiple)) {
    return { ok: false, message: "I dati del sondaggio non sono validi.", fieldErrors: {} };
  }
  const question = readQuestion(input.question);
  const description = readDescription(input.description);
  const options = readOptions(input.options);
  const closesAt = readFutureClosesAt(input.closesAt);
  if (!question.ok || !description.ok || !options.ok || !closesAt.ok) {
    return failed([question, description, options, closesAt]);
  }
  return {
    ok: true,
    data: {
      question: question.value,
      description: description.value,
      options: options.value,
      allowMultiple: input.allowMultiple === undefined ? false : input.allowMultiple,
      closesAt: closesAt.value,
    },
  };
}

export function validateUpdatePoll(
  input: unknown,
  currentClosesAt: string | null,
): PollInputValidation<UpdatePollInput> {
  if (!recordInput(input)) {
    return { ok: false, message: "I dati del sondaggio non sono validi.", fieldErrors: {} };
  }
  const question = readQuestion(input.question);
  const description = readDescription(input.description);
  const closesAt = readUpdatedClosesAt(input.closesAt, currentClosesAt);
  if (!question.ok || !description.ok || !closesAt.ok) {
    return failed([question, description, closesAt]);
  }
  return {
    ok: true,
    data: {
      question: question.value,
      description: description.value,
      closesAt: closesAt.value,
    },
  };
}

export function validateVotePoll(
  pollId: unknown,
  optionIds: unknown,
): PollInputValidation<VotePollInput> {
  if (!isUuid(pollId)) {
    return { ok: false, message: "La scheda di voto non e valida.", fieldErrors: {} };
  }
  if (!Array.isArray(optionIds) || optionIds.length > BALLOT_MAX_OPTIONS) {
    return {
      ok: false,
      message: "La scheda di voto non e valida.",
      fieldErrors: { options: "Seleziona al massimo 10 opzioni." },
    };
  }
  const optionIdList: string[] = [];
  for (const item of optionIds) {
    if (!isUuid(item)) {
      return {
        ok: false,
        message: "La scheda di voto non e valida.",
        fieldErrors: { options: "Seleziona opzioni valide del sondaggio." },
      };
    }
    if (!optionIdList.includes(item)) optionIdList.push(item);
  }
  return { ok: true, data: { pollId: pollId, optionIds: optionIdList } };
}
