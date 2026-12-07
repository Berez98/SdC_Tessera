const DEFAULT_TITLE = "Riprendiamoci";
const DEFAULT_BODY = "Hai una nuova notifica.";
const ICON_PATH = "/icons/icon-192.png";

function sanitizeUrl(candidate) {
  if (typeof candidate !== "string") return "/";
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) return "/";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = null;
  try {
    const text = event.data?.text();
    if (text) {
      payload = JSON.parse(text);
    }
  } catch {
    payload = null;
  }

  const rawTitle = payload && typeof payload.title === "string" ? payload.title.trim() : "";
  const rawBody = payload && typeof payload.body === "string" ? payload.body.trim() : "";
  const title = rawTitle || DEFAULT_TITLE;
  const body = rawTitle && rawBody ? rawBody : (!rawTitle ? DEFAULT_BODY : (rawBody || DEFAULT_BODY));
  const url = sanitizeUrl(payload?.url);
  const tag = payload && typeof payload.tag === "string" && payload.tag.trim()
    ? payload.tag.trim()
    : undefined;

  const options = {
    body,
    icon: ICON_PATH,
    badge: ICON_PATH,
    data: { url },
  };
  if (tag) {
    options.tag = tag;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = sanitizeUrl(event.notification.data?.url);

  event.waitUntil((async () => {
    const clientList = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });

    const existing = clientList.find((client) => {
      try {
        return new URL(client.url).origin === self.location.origin;
      } catch {
        return false;
      }
    });

    if (existing) {
      if (typeof existing.navigate === "function") {
        await existing.navigate(url);
      }
      if (typeof existing.focus === "function") {
        await existing.focus();
      }
      return;
    }

    await self.clients.openWindow(url);
  })());
});
