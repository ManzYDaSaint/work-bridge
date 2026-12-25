import { NextResponse, after } from "next/server";
import { validateAuth } from "@/lib/auth-guard";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { processJobDispatchQueue } from "@/lib/agents/job-dispatch-queue";
import { emitSystemEvent } from "@/lib/mission-control";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/job-dispatch-queue
 * Inspect queue items (defaults to FAILED, or pass ?status=ALL|PENDING|PROCESSING|COMPLETED|FAILED).
 */
export async function GET(req: Request) {
    const auth = await validateAuth(["ADMIN"], false);
    if (auth.error) return auth.error;

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
        return NextResponse.json({ error: "Database unavailable" }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    const statusFilter = (searchParams.get("status") || "FAILED").toUpperCase();

    let query = supabase
        .from("job_dispatch_queue")
        .select("id, job_id, status, attempts, last_error, locked_at, completed_at, created_at, updated_at, jobs(id, title, status)")
        .order("updated_at", { ascending: false })
        .limit(50);

    if (statusFilter !== "ALL") {
        query = query.eq("status", statusFilter);
    }

    const { data, error } = await query;
    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, items: data ?? [] });
}

/**
 * POST /api/admin/job-dispatch-queue
 * Act on failed queue items:
 *   - { action: "retry", queueId?: string, jobId?: string, retryAllFailed?: boolean }
 *   - { action: "dismiss", queueId: string }
 */
export async function POST(req: Request) {
    const auth = await validateAuth(["ADMIN"], false);
    if (auth.error) return auth.error;

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
        return NextResponse.json({ error: "Database unavailable" }, { status: 500 });
    }

    const body = await req.json();
    const { action, queueId, jobId, retryAllFailed } = body as {
        action: "retry" | "dismiss";
        queueId?: string;
        jobId?: string;
        retryAllFailed?: boolean;
    };

    if (action === "retry") {
        const nowIso = new Date().toISOString();
        let updateQuery = supabase
            .from("job_dispatch_queue")
            .update({
                status: "PENDING",
                attempts: 0,
                last_error: null,
                locked_at: null,
                updated_at: nowIso,
            });

        if (retryAllFailed) {
            updateQuery = updateQuery.eq("status", "FAILED");
        } else if (queueId) {
            updateQuery = updateQuery.eq("id", queueId);
        } else if (jobId) {
            updateQuery = updateQuery.eq("job_id", jobId).eq("status", "FAILED");
        } else {
            return NextResponse.json(
                { error: "Provide queueId, jobId, or retryAllFailed: true" },
                { status: 400 }
            );
        }

        const { data: updated, error } = await updateQuery.select("id, job_id");
        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const count = updated?.length ?? 0;
        if (count > 0) {
            await emitSystemEvent({
                category: "MATCHING",
                severity: "INFO",
                event: "JOB_DISPATCH_MANUAL_RETRY",
                message: `[JobDispatchQueue] Admin triggered retry for ${count} failed job(s).`,
                metadata: { count, queueIds: updated?.map((u) => u.id) },
            });

            after(async () => {
                await processJobDispatchQueue({ maxJobs: Math.max(10, count) });
            });
        }

        return NextResponse.json({ success: true, requeued: count });
    }

    if (action === "dismiss") {
        if (!queueId) {
            return NextResponse.json({ error: "queueId is required" }, { status: 400 });
        }

        const { error } = await supabase
            .from("job_dispatch_queue")
            .delete()
            .eq("id", queueId)
            .eq("status", "FAILED");

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ success: true, dismissed: queueId });
    }

    return NextResponse.json({ error: "Invalid action. Use 'retry' or 'dismiss'." }, { status: 400 });
}
