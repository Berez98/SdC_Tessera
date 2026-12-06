import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { IncomingHttpHeaders, RequestOptions } from "node:http";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import ipaddr from "ipaddr.js";

export type OpenGraphMetadata = {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
};

export type OpenGraphFailure =
  | "invalid-url"
  | "unsafe-destination"
  | "timeout"
  | "network-error"
  | "http-error"
  | "non-html"
  | "unsupported-encoding"
  | "response-too-large"
  | "too-many-redirects";

export type OpenGraphResult =
  | { ok: true; metadata: OpenGraphMetadata }
  | { ok: false; reason: OpenGraphFailure };

export type OpenGraphResponse = {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
};

export type OpenGraphNetwork = {
  lookup(hostname: string): Promise<LookupAddress[]>;
  request(
    url: URL,
    address: LookupAddress,
    signal: AbortSignal,
  ): Promise<OpenGraphResponse>;
};

const FETCH_TIMEOUT_MS = 4000;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 500;
const MAX_DESCRIPTION_LENGTH = 2000;

const redirects = new Set([301, 302, 303, 307, 308]);

export function parseHttpUrl(value: unknown): URL | null {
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

export function isPublicIpAddress(value: string): boolean {
  try {
    return ipaddr.parse(value).range() === "unicast";
  } catch {
    return false;
  }
}

function isPublicHostname(value: string): boolean {
  const hostname = value.toLowerCase().replace(/\.$/, "");
  if (
    hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname.endsWith(".local")
    || hostname === "localhost.localdomain"
  ) {
    return false;
  }
  const address = hostname.replace(/^\[|\]$/g, "");
  if (isIP(address)) return isPublicIpAddress(address);
  return true;
}

function normalizeText(value: string | null, maxLength: number): string | null {
  const normalized = value?.replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, maxLength) : null;
}

function textContent(node: DefaultTreeAdapterTypes.Node): string {
  if (node.nodeName === "#text" && "value" in node) return node.value;
  if (!("childNodes" in node)) return "";
  return node.childNodes.map(textContent).join("");
}

function safeImageUrl(value: string | null, baseUrl: URL): string | null {
  if (!value || value.length > MAX_URL_LENGTH) return null;
  try {
    const imageUrl = parseHttpUrl(new URL(value, baseUrl).href);
    if (!imageUrl || !isPublicHostname(imageUrl.hostname)) return null;
    return imageUrl.href;
  } catch {
    return null;
  }
}

export function parseOpenGraphHtml(html: string, finalUrl: URL): OpenGraphMetadata {
  const document = parse(html);
  let title: string | null = null;
  let description: string | null = null;
  let image: string | null = null;
  let fallbackTitle: string | null = null;

  function visit(node: DefaultTreeAdapterTypes.Node): void {
    if ("attrs" in node && node.tagName === "meta") {
      const attributes = new Map(node.attrs.map(({ name, value }) => [name.toLowerCase(), value]));
      const property = (attributes.get("property") ?? attributes.get("name"))?.toLowerCase();
      const content = attributes.get("content") ?? null;
      if (property === "og:title" && title === null) title = content;
      if (property === "og:description" && description === null) description = content;
      if (property === "og:image" && image === null) image = content;
    } else if ("tagName" in node && node.tagName === "title" && fallbackTitle === null) {
      fallbackTitle = textContent(node);
    }

    if ("childNodes" in node) node.childNodes.forEach(visit);
    if ("content" in node) visit(node.content);
  }

  visit(document);
  const normalizedTitle = normalizeText(title, MAX_TITLE_LENGTH)
    ?? normalizeText(fallbackTitle, MAX_TITLE_LENGTH);
  const normalizedDescription = normalizeText(description, MAX_DESCRIPTION_LENGTH);
  return {
    title: normalizedTitle,
    description: normalizedDescription,
    imageUrl: safeImageUrl(image, finalUrl),
  };
}

async function lookupPublicAddresses(hostname: string): Promise<LookupAddress[]> {
  const normalizedHostname = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const family = isIP(normalizedHostname);
  if (family) return [{ address: normalizedHostname, family }];
  return dnsLookup(normalizedHostname, { all: true, verbatim: true });
}

class ResponseTooLargeError extends Error {}

function requestPinned(
  url: URL,
  address: LookupAddress,
  signal: AbortSignal,
): Promise<OpenGraphResponse> {
  return new Promise((resolve, reject) => {
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const options: RequestOptions & { servername?: string } = {
      hostname: address.address,
      family: address.family,
      port: url.port || undefined,
      method: "GET",
      path: `${url.pathname}${url.search}`,
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9",
        "Accept-Encoding": "identity",
        Connection: "close",
        Host: url.host,
        "User-Agent": "SdCTesseraLinkPreview/1.0",
      },
      agent: false,
      ...(url.protocol === "https:" && !isIP(hostname) ? { servername: hostname } : {}),
    };
    const request = url.protocol === "https:"
      ? httpsRequest(options)
      : httpRequest(options);

    const abort = () => request.destroy(new Error("OpenGraph request aborted"));
    if (signal.aborted) {
      abort();
      reject(new Error("OpenGraph request aborted"));
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    request.once("error", (error) => {
      signal.removeEventListener("abort", abort);
      reject(error);
    });
    request.once("response", (response) => {
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buffer.byteLength;
        if (totalBytes > MAX_HTML_BYTES) {
          request.destroy(new ResponseTooLargeError("HTML response exceeded limit"));
          return;
        }
        chunks.push(buffer);
      });
      response.once("end", () => {
        signal.removeEventListener("abort", abort);
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks, totalBytes),
        });
      });
      response.once("error", (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      });
    });
    request.end();
  });
}

const defaultNetwork: OpenGraphNetwork = {
  lookup: lookupPublicAddresses,
  request: requestPinned,
};

function failure(reason: OpenGraphFailure): OpenGraphResult {
  return { ok: false, reason };
}

function headerValue(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

async function fetchWithDeadline(
  initialUrl: URL,
  network: OpenGraphNetwork,
  signal: AbortSignal,
  deadline: number,
): Promise<OpenGraphResult> {
  let currentUrl = initialUrl;

  for (let redirectCount = 0; ; redirectCount++) {
    if (signal.aborted || Date.now() >= deadline) return failure("timeout");
    if (!isPublicHostname(currentUrl.hostname)) return failure("unsafe-destination");

    let addresses: LookupAddress[];
    try {
      addresses = await network.lookup(currentUrl.hostname);
    } catch {
      return signal.aborted ? failure("timeout") : failure("network-error");
    }
    if (signal.aborted || Date.now() >= deadline) return failure("timeout");
    if (
      addresses.length === 0
      || addresses.some(({ address }) => !isPublicIpAddress(address))
    ) {
      return failure("unsafe-destination");
    }

    let response: OpenGraphResponse;
    try {
      response = await network.request(currentUrl, addresses[0], signal);
    } catch (error) {
      if (signal.aborted || Date.now() >= deadline) return failure("timeout");
      if (error instanceof ResponseTooLargeError) return failure("response-too-large");
      return failure("network-error");
    }
    if (signal.aborted || Date.now() >= deadline) return failure("timeout");

    if (redirects.has(response.status)) {
      if (redirectCount >= MAX_REDIRECTS) return failure("too-many-redirects");
      const location = headerValue(response.headers.location);
      if (!location) return failure("http-error");
      let redirectUrl: URL | null;
      try {
        redirectUrl = parseHttpUrl(new URL(location, currentUrl).href);
      } catch {
        return failure("unsafe-destination");
      }
      if (!redirectUrl) return failure("unsafe-destination");
      currentUrl = redirectUrl;
      continue;
    }
    if (response.status < 200 || response.status >= 300) return failure("http-error");

    const contentType = headerValue(response.headers["content-type"])?.toLowerCase() ?? "";
    if (!/^text\/html(?:\s*;|$)|^application\/xhtml\+xml(?:\s*;|$)/.test(contentType)) {
      return failure("non-html");
    }
    const encoding = headerValue(response.headers["content-encoding"])?.toLowerCase();
    if (encoding && encoding !== "identity") return failure("unsupported-encoding");
    if (response.body.byteLength > MAX_HTML_BYTES) return failure("response-too-large");

    const metadata = parseOpenGraphHtml(response.body.toString("utf8"), currentUrl);
    if (signal.aborted || Date.now() >= deadline) return failure("timeout");
    return { ok: true, metadata };
  }
}

export async function fetchOpenGraph(
  value: string,
  network: OpenGraphNetwork = defaultNetwork,
): Promise<OpenGraphResult> {
  const url = parseHttpUrl(value);
  if (!url) return failure("invalid-url");

  const controller = new AbortController();
  const deadline = Date.now() + FETCH_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<OpenGraphResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(failure("timeout"));
    }, FETCH_TIMEOUT_MS);
  });

  try {
    return await Promise.race([
      fetchWithDeadline(url, network, controller.signal, deadline),
      timeout,
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
