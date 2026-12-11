export type PushField =
  | "endpoint"
  | "p256dh"
  | "auth"
  | "userAgent"
  | "notifyNewPosts"
  | "notifyNewPolls"
  | "notifyNewNotes";

export type PushFailureCode =
  | "validation"
  | "unauthenticated"
  | "profile_missing"
  | "auth"
  | "database"
  | "not_configured";

export interface PushActionFailure {
  ok: false;
  code: PushFailureCode;
  message: string;
  fieldErrors?: Partial<Record<PushField, string>>;
}

export type SavePushSubscriptionResult =
  | { ok: true }
  | PushActionFailure;

export type RemovePushSubscriptionResult =
  | { ok: true }
  | PushActionFailure;

export type UpdateNotificationPreferencesResult =
  | { ok: true; notifyNewPosts: boolean; notifyNewPolls: boolean; notifyNewNotes: boolean }
  | PushActionFailure;

export type SendTestPushNotificationResult =
  | { ok: true; sent: number; failed: number }
  | PushActionFailure;
