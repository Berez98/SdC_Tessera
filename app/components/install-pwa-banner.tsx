"use client";

import { useEffect, useState } from "react";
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
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-slate-900">Installa SdC Tessera</p>
          {ios ? (
            <ol className="list-decimal space-y-1 pl-4 text-slate-700">
              <li>Tocca l&apos;icona Condividi in basso.</li>
              <li>Scegli &ldquo;Aggiungi alla schermata Home&rdquo; per attivare le notifiche.</li>
            </ol>
          ) : installPrompt ? (
            <p className="text-slate-700">
              Installa l&apos;app sulla schermata Home per aprirla a schermo intero e ricevere avvisi.
            </p>
          ) : (
            <p className="text-slate-700">
              Dal menu del browser scegli Installa app o Aggiungi a schermata Home.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Chiudi banner di installazione"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Chiudi
        </button>
      </div>
      {!ios && installPrompt ? (
        <div>
          <button
            type="button"
            onClick={install}
            disabled={installing}
            className="button w-full sm:w-auto"
          >
            {installing ? "Installazione..." : "Installa app"}
          </button>
        </div>
      ) : null}
    </aside>
  );
}
