"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { isIosDevice, isStandaloneMode } from "../../lib/push/client.ts";

const DISMISSED_KEY = "sdc:pwa-banner-dismissed";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(event: BeforeInstallPromptEvent | null) => void>();

function notifyPromptListeners() {
  for (const listener of promptListeners) {
    listener(deferredPrompt);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notifyPromptListeners();
  });
}

export function InstallPwaBanner() {
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setMounted(true);
    setStandalone(isStandaloneMode());
    setIos(isIosDevice());
    setInstallPrompt(deferredPrompt);

    try {
      setDismissed(window.localStorage.getItem(DISMISSED_KEY) === "1");
    } catch {
      setDismissed(false);
    }

    const onPromptChange = (nextPrompt: BeforeInstallPromptEvent | null) => {
      setInstallPrompt(nextPrompt);
    };
    const onInstalled = () => {
      setStandalone(true);
      setInstallPrompt(null);
    };

    promptListeners.add(onPromptChange);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      promptListeners.delete(onPromptChange);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!mounted || standalone || dismissed) {
    return null;
  }

  function dismiss() {
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    setDismissed(true);
  }

  async function install() {
    if (!installPrompt || installing) return;
    setInstalling(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      deferredPrompt = null;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") {
        setStandalone(true);
      }
    } finally {
      setInstalling(false);
    }
  }

  return (
    <aside
      aria-label="Installa l'app"
      className="flex flex-col gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 text-sm text-ink shadow-xs dark:border-blue-900/60 dark:bg-blue-950/30"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <img
            src="/icons/icon-192.png"
            alt=""
            aria-hidden="true"
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 rounded-xl border border-border-subtle bg-white object-contain shadow-xs"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold text-ink">Installa Riprendiamoci</p>
            {ios ? (
              <ol className="list-decimal space-y-1 pl-4 text-ink-muted">
                <li>
                  Tocca l&apos;icona Condividi{" "}
                  <Share className="inline h-4 w-4 align-text-bottom text-accent" aria-hidden="true" /> in basso.
                </li>
                <li>Scegli &ldquo;Aggiungi alla schermata Home&rdquo; per attivare le notifiche.</li>
              </ol>
            ) : installPrompt ? (
              <p className="text-ink-muted">
                Installa l&apos;app sulla schermata Home per aprirla a schermo intero e ricevere avvisi.
              </p>
            ) : (
              <p className="text-ink-muted">
                Dal menu del browser scegli Installa app o Aggiungi a schermata Home.
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Chiudi banner di installazione"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <X className="h-4 w-4 sm:mr-1" aria-hidden="true" />
          <span className="hidden sm:inline">Chiudi</span>
        </button>
      </div>
      {!ios && installPrompt ? (
        <div>
          <button
            type="button"
            onClick={install}
            disabled={installing}
            className="button-accent w-full sm:w-auto"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{installing ? "Installazione..." : "Installa app"}</span>
          </button>
        </div>
      ) : null}
    </aside>
  );
}
