import { NextResponse } from "next/server";
import { processJobDispatchQueue } from "@/lib/agents/job-dispatch-queue";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
    const authHeader = req.headers.get("authorization");
    if (
        process.env.CRON_SECRET &&
        authHeader !== `Bearer ${process.env.CRON_SECRET}`
    ) {
        return new NextResponse("Unauthorized", { status: 401 });
    }

    try {
        const result = await processJobDispatchQueue({ maxJobs: 20 });
        return NextResponse.json({ success: true, ...result });
    } catch (error: any) {
        console.error("[Cron/process-job-dispatch-queue] Error:", error);
        return NextResponse.json(
            { success: false, error: error?.message || "Queue processing failed" },
            { status: 500 }
        );
    }
}
