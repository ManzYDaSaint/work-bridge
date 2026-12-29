import AdminOverviewClient from "./AdminOverviewClient";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { adminService } from "@/services/adminService";
import { userService } from "@/services/userService";


import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

function getSevenDaysAgoIso(): string {
    return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
}

export default async function AdminOverviewPage() {
    const sevenDaysAgo = getSevenDaysAgoIso();

    // Fetch all data directly from services using the cookie-based Supabase client.
    const [stats, closeRequestsResult, activity, mobileStats] = await Promise.all([
        adminService.getMarketplaceStats(),
        userService.getAccountClosureRequests({ status: "PENDING", limit: 5 }),
        (async () => {
            const supabase = await createSupabaseServerClient();
            const { data } = await supabase
                .from("audit_logs")
                .select("*, user:users(id, email, role)")
                .order("created_at", { ascending: false })
                .limit(6);
            return data ?? [];
        })(),
        (async () => {
            try {
                const admin = getSupabaseAdminClient() ?? (await createSupabaseServerClient());
                const [downloadsRes, activeRes] = await Promise.all([
                    admin.from("app_downloads").select("*", { count: "exact", head: true }),
                    admin
                        .from("job_seekers")
                        .select("*", { count: "exact", head: true })
                        .gte("last_mobile_seen_at", sevenDaysAgo),
                ]);
                return {
                    totalDownloads: downloadsRes.count ?? 0,
                    activeMobileSeekers7d: activeRes.count ?? 0,
                };
            } catch {
                return { totalDownloads: 0, activeMobileSeekers7d: 0 };
            }
        })(),
    ]);

    return (
        <AdminOverviewClient
            initialStats={stats}
            initialActivity={activity}
            initialCloseRequests={closeRequestsResult.items}
            mobileStats={mobileStats}
        />
    );
}
