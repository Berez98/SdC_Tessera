import { sameOriginUrl } from "./internal-links.ts";

const MAX_URL_LENGTH = 2048;
const HTTP_URL_CANDIDATE = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;!?:\]}\"'>]+$/;

export function parseClientHttpUrl(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;

  try {
    const url = new URL(trimmed);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:")
      || !url.hostname
      || url.username
      || url.password
      || url.href.length > MAX_URL_LENGTH
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function isLikelyPublicHostname(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase().replace(/\.$/, "");
  if (
    !hostname
    || hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname.endsWith(".local")
    || hostname === "localhost.localdomain"
  ) {
    return false;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((part) => Number(part));
    if (octets.some((octet) => octet > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0
      || a === 10
      || a === 127
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
    ) {
      return false;
    }
    return true;
  }

  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    const inner = hostname.slice(1, -1);
    if (
      inner === "::"
      || inner === "::1"
      || inner.startsWith("fe80:")
      || inner.startsWith("fc")
      || inner.startsWith("fd")
    ) {
      return false;
    }
  }

  return true;
}

function stripTrailingPunctuation(raw: string): string {
  let candidate = raw.replace(TRAILING_PUNCTUATION, "");

  while (candidate.endsWith(")")) {
    const openParens = (candidate.match(/\(/g) ?? []).length;
    const closeParens = (candidate.match(/\)/g) ?? []).length;
    if (closeParens > openParens) {
      candidate = candidate.slice(0, -1).replace(TRAILING_PUNCTUATION, "");
    } else {
      break;
    }
  }

  return candidate;
}

export function extractFirstHttpUrl(text: string, origin?: string | null): string | null {
  if (typeof text !== "string" || !text.trim()) return null;

  HTTP_URL_CANDIDATE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTTP_URL_CANDIDATE.exec(text)) !== null) {
    const cleaned = stripTrailingPunctuation(match[0]);
    const parsed = parseClientHttpUrl(cleaned);
    if (parsed && (isLikelyPublicHostname(parsed.hostname) || sameOriginUrl(origin, parsed.href))) {
      return parsed.href;
    }
  }

  return null;
}
