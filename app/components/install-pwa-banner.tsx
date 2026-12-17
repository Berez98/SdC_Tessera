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
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary-soft-border bg-primary-soft p-gutter-md"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <img
          src="/icons/icon-192.png"
          alt=""
          aria-hidden="true"
          width={40}
          height={40}
          className="h-10 w-10 shrink-0 rounded-md border border-outline-variant bg-white object-contain"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-title text-title-lg text-on-surface">Installa Riprendiamoci</p>
          {ios ? (
            <ol className="list-decimal space-y-0.5 pl-4 font-body text-label-sm text-on-surface-variant">
              <li>
                Tocca l&apos;icona Condividi{" "}
                <Share className="inline h-3.5 w-3.5 align-text-bottom text-primary" aria-hidden="true" /> in basso.
              </li>
              <li>Scegli &ldquo;Aggiungi alla schermata Home&rdquo; per attivare le notifiche.</li>
            </ol>
          ) : installPrompt ? (
            <p className="font-body text-label-sm text-on-surface-variant">
              Apri a schermo intero e ricevi gli avvisi del gruppo.
            </p>
          ) : (
            <p className="font-body text-label-sm text-on-surface-variant">
              Dal menu del browser scegli Installa app o Aggiungi a schermata Home.
            </p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {!ios && installPrompt ? (
          <button
            type="button"
            onClick={install}
            disabled={installing}
            className="button"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{installing ? "Installazione..." : "Installa app"}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Chiudi banner di installazione"
          title="Chiudi banner di installazione"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface md:min-h-9 md:min-w-9"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
