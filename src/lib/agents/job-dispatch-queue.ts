/**
 * Job Dispatch Queue
 * ─────────────────────────────────────────────────────────────────────────────
 * Ensures jobs posted by Admins or Employers are processed sequentially
 * (one at a time) for:
 *   1. Domain Classification (classifyDomainForRecord)
 *   2. Match Dispatch (runMatchDispatchAgent)
 *
 * Uses `job_dispatch_queue` in Supabase with atomic row locking and stale-lock
 * recovery. If the queue table has not been migrated yet, it gracefully falls
 * back to direct execution so job posting never breaks.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { emitSystemEvent } from "@/lib/mission-control";

const STALE_LOCK_MS = 5 * 60 * 1000; // 5 minutes
const MAX_ATTEMPTS = 3;

export interface QueueProcessResult {
  processed: number;
  completed: number;
  failed: number;
  skipped: number;
}

/**
 * Runs Step 1 (Domain Classification) → Step 2 (Match Dispatch) for a single job.
 */
export async function processSingleJobDispatch(jobId: string): Promise<void> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase admin client not initialized");
  }

  const { data: job, error: jobError } = await supabase
    .from("jobs")
    .select("id, title, qualification, domain_id")
    .eq("id", jobId)
    .single();

  if (jobError || !job) {
    throw new Error(`Job ${jobId} not found: ${jobError?.message ?? "unknown"}`);
  }

  // Step 1: Domain Classification (awaited so domain_id is set before matching)
  try {
    const { classifyDomainForRecord } = await import("@/lib/agents/domain-classifier-agent");
    await classifyDomainForRecord({
      target: "JOB",
      recordId: job.id,
      qualification: job.qualification ?? null,
      title: job.title,
      currentDomainId: job.domain_id ?? null,
    });
  } catch (err) {
    console.error(`[JobDispatchQueue] Step 1 domain classification failed for ${jobId} (non-fatal):`, err);
  }

  // Step 2: Match Dispatch
  const { runMatchDispatchAgent } = await import("@/lib/agents/match-dispatch-agent");
  await runMatchDispatchAgent({
    jobId: job.id,
    forceImmediateEmail: true,
  });
}

/**
 * Enqueues a job for sequential domain classification & match dispatch.
 * Falls back to direct execution if `job_dispatch_queue` does not exist yet.
 */
export async function enqueueJobForMatching(jobId: string): Promise<{ queued: boolean; fallbackExecuted?: boolean }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[JobDispatchQueue] Supabase admin client unavailable");
    return { queued: false };
  }

  const { error } = await supabase
    .from("job_dispatch_queue")
    .insert({ job_id: jobId, status: "PENDING" });

  if (error) {
    // 23505 = unique_violation (already PENDING or PROCESSING) — safe to ignore
    if (error.code === "23505") {
      return { queued: true };
    }

    // 42P01 = undefined_table (migration not yet applied) — fall back to direct run
    if (error.code === "42P01" || error.message?.includes("job_dispatch_queue")) {
      console.warn("[JobDispatchQueue] Table not found, falling back to direct dispatch for job", jobId);
      await processSingleJobDispatch(jobId);
      return { queued: false, fallbackExecuted: true };
    }

    console.error("[JobDispatchQueue] Failed to enqueue job:", error);
    return { queued: false };
  }

  await emitSystemEvent({
    category: "MATCHING",
    severity: "INFO",
    event: "JOB_DISPATCH_QUEUED",
    message: `[JobDispatchQueue] Job ${jobId} queued for sequential domain classification & match dispatch.`,
    metadata: { jobId },
  });

  return { queued: true };
}

/**
 * Processes PENDING jobs in `job_dispatch_queue` one at a time.
 */
export async function processJobDispatchQueue(
  options: { maxJobs?: number } = {}
): Promise<QueueProcessResult> {
  const { maxJobs = 10 } = options;
  const result: QueueProcessResult = {
    processed: 0,
    completed: 0,
    failed: 0,
    skipped: 0,
  };

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return result;
  }

  // Recover any stale PROCESSING locks older than 5 minutes
  const staleBefore = new Date(Date.now() - STALE_LOCK_MS).toISOString();
  await supabase
    .from("job_dispatch_queue")
    .update({ status: "PENDING", locked_at: null, updated_at: new Date().toISOString() })
    .eq("status", "PROCESSING")
    .lt("locked_at", staleBefore);

  for (let i = 0; i < maxJobs; i++) {
    // Fetch oldest PENDING item
    const { data: nextItem, error: fetchError } = await supabase
      .from("job_dispatch_queue")
      .select("id, job_id, attempts")
      .eq("status", "PENDING")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (fetchError) {
      if (fetchError.code === "42P01") {
        // Table doesn't exist yet
        break;
      }
      console.error("[JobDispatchQueue] Error fetching next item:", fetchError);
      break;
    }

    if (!nextItem) {
      break; // Queue is empty
    }

    // Atomically claim the row
    const nowIso = new Date().toISOString();
    const { data: claimed, error: claimError } = await supabase
      .from("job_dispatch_queue")
      .update({
        status: "PROCESSING",
        locked_at: nowIso,
        attempts: (nextItem.attempts ?? 0) + 1,
        updated_at: nowIso,
      })
      .eq("id", nextItem.id)
      .eq("status", "PENDING")
      .select("id, job_id, attempts")
      .maybeSingle();

    if (claimError || !claimed) {
      // Another worker claimed it; try next
      result.skipped++;
      continue;
    }

    result.processed++;

    try {
      await processSingleJobDispatch(claimed.job_id);

      await supabase
        .from("job_dispatch_queue")
        .update({
          status: "COMPLETED",
          completed_at: new Date().toISOString(),
          locked_at: null,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", claimed.id);

      result.completed++;
      await emitSystemEvent({
        category: "MATCHING",
        severity: "INFO",
        event: "JOB_DISPATCH_COMPLETED",
        message: `[JobDispatchQueue] Completed domain classification & match dispatch for job ${claimed.job_id}.`,
        metadata: { jobId: claimed.job_id, queueId: claimed.id, attempts: claimed.attempts },
      });
    } catch (err: any) {
      const errorMsg = err?.message || String(err);
      const shouldRetry = (claimed.attempts ?? 1) < MAX_ATTEMPTS;

      await supabase
        .from("job_dispatch_queue")
        .update({
          status: shouldRetry ? "PENDING" : "FAILED",
          locked_at: null,
          last_error: errorMsg.slice(0, 1000),
          updated_at: new Date().toISOString(),
        })
        .eq("id", claimed.id);

      result.failed++;
      console.error(`[JobDispatchQueue] Failed processing job ${claimed.job_id}:`, err);
      await emitSystemEvent({
        category: "MATCHING",
        severity: shouldRetry ? "WARNING" : "CRITICAL",
        event: shouldRetry ? "JOB_DISPATCH_RETRYING" : "JOB_DISPATCH_FAILED",
        message: shouldRetry
          ? `[JobDispatchQueue] Job ${claimed.job_id} failed (attempt ${claimed.attempts}/${MAX_ATTEMPTS}), re-queued for retry.`
          : `[JobDispatchQueue] Job ${claimed.job_id} permanently FAILED after ${MAX_ATTEMPTS} attempts: ${errorMsg.slice(0, 200)}`,
        metadata: {
          jobId: claimed.job_id,
          queueId: claimed.id,
          attempts: claimed.attempts,
          error: errorMsg.slice(0, 500),
          action: shouldRetry ? undefined : "Retry via POST /api/admin/job-dispatch-queue",
        },
      });
    }
  }

  return result;
}
