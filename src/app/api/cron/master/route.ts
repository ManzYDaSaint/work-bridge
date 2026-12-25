import { NextResponse } from "next/server";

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

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_URL || "https://aganyu.com";
    const headers = {
        'authorization': authHeader || `Bearer ${process.env.CRON_SECRET}`
    };

    const endpoints = [
        'expire-jobs',
        'resync-embeddings',
        'process-delayed-matches',
        'process-whatsapp-matches',
        'process-job-dispatch-queue',
        'process-automation',
        'process-qualification-mappings',
        'queue-retention-reminders',
        'prune-notifications',
        'process-ingestion',
        'process-opportunity-ingestion',
        'check-source-health',
        'subscriptions-expiry',
        'cleanup-system'
    ];

    // Sunday run: Execute Growth Agent Content Planner to prepare the week's creative comparisons
    // In UTC / Africa/Blantyre, Sunday corresponds to getUTCDay() === 0
    const isSunday = new Date().getUTCDay() === 0;
    if (isSunday) {
        endpoints.push('growth-agent-planner');
    }

    const results: any[] = [];

    await Promise.allSettled(
        endpoints.map(async (endpoint) => {
            try {
                const res = await fetch(`${appUrl}/api/cron/${endpoint}`, { headers });
                results.push({ task: endpoint, status: res.status });
            } catch (e: any) {
                results.push({ task: endpoint, error: e.message });
            }
        })
    );

    return NextResponse.json({ success: true, results });
}
