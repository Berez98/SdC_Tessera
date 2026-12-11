"use server";

import { revalidatePath } from "next/cache.js";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import type {
  PushActionFailure,
  RemovePushSubscriptionResult,
  SavePushSubscriptionResult,
  SendTestPushNotificationResult,
  UpdateNotificationPreferencesResult,
} from "../../lib/push/action-types.ts";
import { sendPushToUser } from "../../lib/push/send-notifications.ts";
import {
  validateNotificationPreferences,
  validatePushEndpoint,
  validateSavePushSubscription,
} from "../../lib/push/validation.ts";
import { createAdminClient } from "../../lib/supabase/admin.ts";
import { createClient } from "../../lib/supabase/server.ts";

function failureFromProfile(
  result: { ok: false; code: string; message: string },
): PushActionFailure {
  const code = result.code === "profile_missing"
    ? "profile_missing"
    : result.code === "unauthenticated"
      ? "unauthenticated"
      : result.code === "database"
        ? "database"
        : "auth";
  return { ok: false, code, message: result.message };
}

export async function savePushSubscription(
  input: unknown,
): Promise<SavePushSubscriptionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) {
    return failureFromProfile(authorization);
  }

  const validation = validateSavePushSubscription(input);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const { endpoint, p256dh, auth, userAgent } = validation.value;

  try {
    const admin = createAdminClient();
    const { error: cleanupError } = await admin
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .neq("user_id", authorization.user.id);

    if (cleanupError) {
      console.error("Failed to reassign push endpoint", { code: cleanupError.code });
      return {
        ok: false,
        code: "database",
        message: "Impossibile registrare questo dispositivo al momento.",
      };
    }

    const supabase = await createClient("read-write");
    const { error: upsertError } = await supabase
      .from("push_subscriptions")
      .upsert(
        {
          user_id: authorization.user.id,
          endpoint,
          p256dh,
          auth,
          user_agent: userAgent,
        },
        { onConflict: "endpoint" },
      );

    if (upsertError) {
      console.error("Failed to save push subscription", { code: upsertError.code });
      return {
        ok: false,
        code: "database",
        message: "Impossibile salvare la subscription push.",
      };
    }

    return { ok: true };
  } catch (error) {
    console.error("Unexpected error saving push subscription", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile salvare la subscription push.",
    };
  }
}

export async function removePushSubscription(
  endpoint: unknown,
): Promise<RemovePushSubscriptionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) {
    return failureFromProfile(authorization);
  }

  const validation = validatePushEndpoint(endpoint);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  try {
    const supabase = await createClient("read-write");
    const { error } = await supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", validation.value)
      .eq("user_id", authorization.user.id);

    if (error) {
      console.error("Failed to remove push subscription", { code: error.code });
      return {
        ok: false,
        code: "database",
        message: "Impossibile rimuovere la subscription push.",
      };
    }

    return { ok: true };
  } catch (error) {
    console.error("Unexpected error removing push subscription", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile rimuovere la subscription push.",
    };
  }
}

export async function updateNotificationPreferences(
  input: unknown,
): Promise<UpdateNotificationPreferencesResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) {
    return failureFromProfile(authorization);
  }

  const validation = validateNotificationPreferences(input);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  try {
    const supabase = await createClient("read-write");
    const { data, error } = await supabase
      .from("profiles")
      .update({
        notify_new_posts: validation.value.notifyNewPosts,
        notify_new_polls: validation.value.notifyNewPolls,
        notify_new_notes: validation.value.notifyNewNotes,
      })
      .eq("id", authorization.user.id)
      .select("notify_new_posts, notify_new_polls, notify_new_notes")
      .single();

    if (error || !data) {
      console.error("Failed to update notification preferences", { code: error?.code ?? "missing" });
      return {
        ok: false,
        code: "database",
        message: "Impossibile salvare le preferenze di notifica.",
      };
    }

    revalidatePath("/settings/profile");
    return {
      ok: true,
      notifyNewPosts: data.notify_new_posts,
      notifyNewPolls: data.notify_new_polls,
      notifyNewNotes: data.notify_new_notes,
    };
  } catch (error) {
    console.error("Unexpected error updating notification preferences", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile salvare le preferenze di notifica.",
    };
  }
}

export async function sendTestPushNotification(): Promise<SendTestPushNotificationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) {
    return failureFromProfile(authorization);
  }

  const result = await sendPushToUser(authorization.user.id, {
    title: "Riprendiamoci",
    body: "Notifica di prova funzionante.",
    url: "/settings/profile",
    tag: "test-push",
  });

  if (!result.configured) {
    return {
      ok: false,
      code: "not_configured",
      message: "Notifiche non configurate su questo ambiente.",
    };
  }

  return {
    ok: true,
    sent: result.sent,
    failed: result.failed,
  };
}
