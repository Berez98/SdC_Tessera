import "server-only";

import { notifyAdminsOfEventPollTie } from "../push/send-notifications.ts";
import { createAdminClient } from "../supabase/admin.ts";

export type FinalizeEventPollsSummary = {
  processed: number;
  resolved: number;
  ties: number;
  noVotes: number;
  errors: number;
};

export async function finalizeDueEventPolls(options?: {
  pollId?: string;
  awaitNotifications?: boolean;
}): Promise<FinalizeEventPollsSummary> {
  const summary: FinalizeEventPollsSummary = {
    processed: 0,
    resolved: 0,
    ties: 0,
    noVotes: 0,
    errors: 0,
  };

  try {
    const admin = createAdminClient();
    let query = admin
      .from("polls")
      .select("id, question")
      .eq("poll_type", "event")
      .eq("resolution_status", "pending")
      .or(`closed_at.not.is.null,closes_at.lte.${new Date().toISOString()}`);

    if (options?.pollId) {
      query = query.eq("id", options.pollId);
    }

    const { data: duePolls, error } = await query;
    if (error) {
      console.error("Failed to query due event polls", { code: error.code });
      summary.errors += 1;
      return summary;
    }

    if (!duePolls || duePolls.length === 0) {
      return summary;
    }

    for (const poll of duePolls) {
      const { data, error: rpcError } = await admin.rpc("finalize_event_poll", {
        p_poll_id: poll.id,
      });

      if (rpcError) {
        console.error("Event poll finalization RPC failed", {
          pollId: poll.id,
          code: rpcError.code,
        });
        summary.errors += 1;
        continue;
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row || row.outcome === "noop") {
        continue;
      }

      summary.processed += 1;
      if (row.outcome === "resolved") {
        summary.resolved += 1;
      } else if (row.outcome === "no_votes") {
        summary.noVotes += 1;
      } else if (row.outcome === "tie_pending") {
        summary.ties += 1;
        if (row.should_notify_tie) {
          if (options?.awaitNotifications) {
            await notifyAdminsOfEventPollTie({
              pollId: poll.id,
              question: poll.question,
              immediate: true,
            });
          } else {
            notifyAdminsOfEventPollTie({
              pollId: poll.id,
              question: poll.question,
            });
          }
        }
      }
    }

    return summary;
  } catch (error) {
    console.error("Unexpected error finalizing event polls", {
      name: error instanceof Error ? error.name : "unknown",
    });
    summary.errors += 1;
    return summary;
  }
}
