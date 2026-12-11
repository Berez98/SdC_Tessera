export type PushEventType = "post" | "poll" | "note";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface PushSendResult {
  configured: boolean;
  sent: number;
  failed: number;
  removed: number;
}

export type DevicePushStatus =
  | "unsupported"
  | "ios_needs_install"
  | "denied"
  | "unconfigured"
  | "active"
  | "inactive";

export const DEVICE_PUSH_STATUS_LABELS: Record<DevicePushStatus, string> = {
  active: "Attive su questo dispositivo",
  inactive: "Disattivate",
  denied: "Permesso bloccato nelle impostazioni del browser",
  ios_needs_install: "Installa l'app su Home su iOS per attivarle",
  unsupported: "Browser non supportato",
  unconfigured: "Notifiche non configurate",
};
