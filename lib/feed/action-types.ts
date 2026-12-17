import type { PostField } from "./validation.ts";
import type { InternalLinkPreviewSummary } from "./internal-links.ts";

export type { InternalLinkPreviewSummary };

export type PostActionFailure = {
  ok: false;
  code:
    | "validation"
    | "unauthenticated"
    | "profile_missing"
    | "forbidden"
    | "auth"
    | "database"
    | "storage"
    | "not_found"
    | "conflict"
    | "rollback"
    | "partial"
    | "configuration"
    | "confirmation_invalid"
    | "confirmation_stale";
  message: string;
  fieldErrors?: Partial<Record<PostField, string>>;
  operationId?: string;
  pendingPaths?: string[];
  recordDeleted?: boolean;
};

export type PostActionResult =
  | PostActionFailure
  | { ok: true; postId: string };

export type LinkPreviewData = {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  metadataAvailable: boolean;
  internal?: InternalLinkPreviewSummary | null;
};

export type LinkPreviewResult =
  | { ok: true; data: LinkPreviewData }
  | PostActionFailure;

export type PostDeletionResult =
  | {
    ok: true;
    postId: string;
    operationId: string;
    deletedFiles: number;
  }
  | PostActionFailure;

export type CleanupPreviewResult =
  | PostActionFailure
  | {
    ok: true;
    data: {
      olderThanDays: number;
      cutoff: string;
      postCount: number;
      imageCount: number;
      confirmationToken: string;
      expiresAt: string;
    };
  };

export type CleanupExecutionFailure = PostActionFailure & {
  deletedPosts?: number;
  deletedFiles?: number;
};

export type CleanupExecutionResult =
  | CleanupExecutionFailure
  | {
    ok: true;
    data: {
      operationId: string;
      deletedPosts: number;
      deletedFiles: number;
      pendingPaths: string[];
    };
  };
