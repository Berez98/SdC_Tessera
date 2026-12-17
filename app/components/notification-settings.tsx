"use client";

import { useRouter } from "next/navigation.js";
import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, Send } from "lucide-react";
import {
  removePushSubscription,
  savePushSubscription,
  sendTestPushNotification,
  updateNotificationPreferences,
} from "../actions/push.ts";
import {
  disableNotifications,
  enableNotifications,
  getDevicePushState,
} from "../../lib/push/client.ts";
import { DEVICE_PUSH_STATUS_LABELS, type DevicePushStatus } from "../../lib/push/types.ts";

type Props = {
  notifyNewPosts: boolean;
  notifyNewPolls: boolean;
  notifyNewNotes: boolean;
  deviceCount: number | null;
};

const DISABLED_STATUS_EXPLANATIONS: Partial<Record<DevicePushStatus, string>> = {
  unsupported: "Questo browser non supporta le notifiche push Web.",
  ios_needs_install:
    "Su iOS aggiungi prima l'app alla schermata Home (Condividi → Aggiungi a schermata Home) e riaprila da lì.",
  denied: "Hai bloccato le notifiche per questo sito: riabilitale dalle impostazioni del browser.",
  unconfigured: "Le chiavi VAPID non sono configurate in questo ambiente.",
};

export function NotificationSettings({
  notifyNewPosts,
  notifyNewPolls,
  notifyNewNotes,
  deviceCount,
}: Props) {
  const router = useRouter();
  const [deviceStatus, setDeviceStatus] = useState<DevicePushStatus | null>(null);
  const [postsEnabled, setPostsEnabled] = useState(notifyNewPosts);
  const [pollsEnabled, setPollsEnabled] = useState(notifyNewPolls);
  const [notesEnabled, setNotesEnabled] = useState(notifyNewNotes);
  const [busy, setBusy] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    setPostsEnabled(notifyNewPosts);
    setPollsEnabled(notifyNewPolls);
    setNotesEnabled(notifyNewNotes);
  }, [notifyNewPosts, notifyNewPolls, notifyNewNotes]);

  useEffect(() => {
    let active = true;
    void getDevicePushState().then((status) => {
      if (active) setDeviceStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const canEnableOrDisable =
    deviceStatus === "active" || deviceStatus === "inactive";

  async function handleToggleDevice() {
    if (busyRef.current || !canEnableOrDisable) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setMessageIsError(false);

    try {
      if (deviceStatus === "active") {
        const disabled = await disableNotifications();
        if (!disabled.ok) {
          setMessage("Impossibile disattivare le notifiche su questo dispositivo.");
          setMessageIsError(true);
          return;
        }
        if (disabled.endpoint) {
          const removed = await removePushSubscription(disabled.endpoint);
          if (!removed.ok) {
            setMessage(removed.message);
            setMessageIsError(true);
            return;
          }
        }
        setDeviceStatus("inactive");
        setMessage("Notifiche disattivate su questo dispositivo.");
        router.refresh();
        return;
      }

      const enabled = await enableNotifications();
      if (!enabled.ok) {
        if (enabled.reason === "denied") {
          setDeviceStatus("denied");
          setMessage("Permesso bloccato nelle impostazioni del browser.");
        } else if (enabled.reason === "dismissed") {
          setMessage("Richiesta di permesso annullata.");
        } else if (enabled.reason === "unconfigured") {
          setDeviceStatus("unconfigured");
          setMessage("Notifiche non configurate su questo ambiente.");
        } else if (enabled.reason === "ios_needs_install") {
          setDeviceStatus("ios_needs_install");
          setMessage("Installa l'app su Home su iOS per attivare le notifiche.");
        } else if (enabled.reason === "unsupported") {
          setDeviceStatus("unsupported");
          setMessage("Browser non supportato.");
        } else {
          setMessage("Impossibile attivare le notifiche su questo dispositivo.");
        }
        setMessageIsError(true);
        return;
      }

      const saved = await savePushSubscription(enabled.subscription);
      if (!saved.ok) {
        try {
          await enabled.rawSubscription.unsubscribe();
        } catch {
          // Best-effort rollback of browser subscription.
        }
        setDeviceStatus("inactive");
        setMessage(saved.message);
        setMessageIsError(true);
        return;
      }

      setDeviceStatus("active");
      setMessage("Notifiche attivate su questo dispositivo.");
      router.refresh();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handlePreferenceChange(
    nextPosts: boolean,
    nextPolls: boolean,
    nextNotes: boolean,
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    setPrefsBusy(true);
    setMessage("");
    setMessageIsError(false);

    const prevPosts = postsEnabled;
    const prevPolls = pollsEnabled;
    const prevNotes = notesEnabled;
    setPostsEnabled(nextPosts);
    setPollsEnabled(nextPolls);
    setNotesEnabled(nextNotes);

    try {
      const result = await updateNotificationPreferences({
        notifyNewPosts: nextPosts,
        notifyNewPolls: nextPolls,
        notifyNewNotes: nextNotes,
      });

      if (!result.ok) {
        setPostsEnabled(prevPosts);
        setPollsEnabled(prevPolls);
        setNotesEnabled(prevNotes);
        setMessage(result.message);
        setMessageIsError(true);
        return;
      }

      setPostsEnabled(result.notifyNewPosts);
      setPollsEnabled(result.notifyNewPolls);
      setNotesEnabled(result.notifyNewNotes);
      setMessage("Preferenze di notifica salvate.");
    } finally {
      busyRef.current = false;
      setPrefsBusy(false);
    }
  }

  async function handleSendTest() {
    if (busyRef.current || deviceStatus !== "active") return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setMessageIsError(false);

    try {
      const result = await sendTestPushNotification();
      if (!result.ok) {
        setMessage(result.message);
        setMessageIsError(true);
        return;
      }

      if (result.sent === 0 && result.failed === 0) {
        setMessage("Nessun dispositivo collegato trovato per l'invio di prova.");
      } else if (result.failed > 0) {
        setMessage(
          `Notifica di prova inviata: ${result.sent} riusciti, ${result.failed} non consegnati.`,
        );
        setMessageIsError(result.sent === 0);
      } else {
        setMessage(
          `Notifica di prova inviata a ${result.sent} ${result.sent === 1 ? "dispositivo" : "dispositivi"}.`,
        );
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const deviceCountLabel = deviceCount === null
    ? "Conteggio dispositivi non disponibile"
    : deviceCount === 1
      ? "1 dispositivo collegato"
      : `${deviceCount} dispositivi collegati`;

  const explanation = deviceStatus ? DISABLED_STATUS_EXPLANATIONS[deviceStatus] : null;

  return (
    <section
      aria-labelledby="notification-settings-heading"
      className="card space-y-4"
    >
      <div className="space-y-1">
        <h2 id="notification-settings-heading" className="font-headline text-headline-md text-on-surface">
          Notifiche
        </h2>
        <p className="font-body text-body-md text-on-surface-variant">
          Stato dispositivo:{" "}
          <span className="font-semibold text-on-surface">
            {deviceStatus ? DEVICE_PUSH_STATUS_LABELS[deviceStatus] : "Verifica del dispositivo..."}
          </span>
        </p>
        <p className="font-body text-label-sm text-on-surface-variant sm:text-sm">{deviceCountLabel}</p>
      </div>

      {explanation ? (
        <p className="rounded-md border border-outline-variant bg-surface-container px-3.5 py-2.5 font-body text-body-md text-on-surface-variant">
          {explanation}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          onClick={handleToggleDevice}
          disabled={!canEnableOrDisable || busy || prefsBusy}
          className="button w-full sm:w-auto"
        >
          {deviceStatus === "active"
            ? <BellOff className="h-4 w-4" aria-hidden="true" />
            : <Bell className="h-4 w-4" aria-hidden="true" />}
          <span>
            {busy
              ? "Aggiornamento..."
              : deviceStatus === "active"
                ? "Disattiva le notifiche su questo dispositivo"
                : "Attiva le notifiche su questo dispositivo"}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSendTest}
          disabled={deviceStatus !== "active" || busy || prefsBusy}
          className="button-tonal w-full sm:w-auto"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>Invia notifica di prova</span>
        </button>
      </div>

      <fieldset className="space-y-2 border-t border-outline-variant pt-4">
        <legend className="font-body text-body-md font-semibold text-on-surface">
          Preferenze di avviso
        </legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-body text-body-md text-on-surface">
          <input
            type="checkbox"
            checked={postsEnabled}
            disabled={prefsBusy || busy}
            onChange={(event) =>
              void handlePreferenceChange(event.target.checked, pollsEnabled, notesEnabled)}
            className="h-5 w-5 rounded border-outline accent-primary"
          />
          <span>Avvisami per nuovi post</span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-body text-body-md text-on-surface">
          <input
            type="checkbox"
            checked={pollsEnabled}
            disabled={prefsBusy || busy}
            onChange={(event) =>
              void handlePreferenceChange(postsEnabled, event.target.checked, notesEnabled)}
            className="h-5 w-5 rounded border-outline accent-primary"
          />
          <span>Avvisami per nuovi sondaggi</span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-body text-body-md text-on-surface">
          <input
            type="checkbox"
            checked={notesEnabled}
            disabled={prefsBusy || busy}
            onChange={(event) =>
              void handlePreferenceChange(postsEnabled, pollsEnabled, event.target.checked)}
            className="h-5 w-5 rounded border-outline accent-primary"
          />
          <span>Avvisami per nuovi appunti</span>
        </label>
      </fieldset>

      <div aria-live="polite" className="min-h-5 text-sm">
        {message ? (
          <p
            role={messageIsError ? "alert" : "status"}
            className={messageIsError
              ? "font-medium text-on-error"
              : "font-medium text-on-success-container"}
          >
            {message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
