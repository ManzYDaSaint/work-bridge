import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { validateAuth } from "@/lib/auth-guard";
import { emitSystemEvent } from "@/lib/mission-control";
import { recordAuditLog } from "@/lib/audit";

const CRM_STATUSES = new Set(["LEAD", "REGISTERED", "VERIFICATION_PENDING", "VERIFIED", "ACTIVE", "INACTIVE", "CHURNED"]);

export async function PATCH(request: Request) {
    const auth = await validateAuth(["ADMIN"], false);
    if (auth.error) return auth.error;

    const supabase = getSupabaseAdminClient();
    if (!supabase) return new NextResponse("Admin client missing", { status: 500 });

    const { id, status } = await request.json();
    if (!id || !CRM_STATUSES.has(status)) {
        return NextResponse.json({ error: "A valid CRM profile id and status are required." }, { status: 400 });
    }

    const { data: updatedProfile, error } = await supabase
        .from('employer_crm_profiles')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('employer_id')
        .single();

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (updatedProfile?.employer_id) {
        const employerPatch: Record<string, string> = {};
        if (status === "VERIFIED" || status === "ACTIVE") {
            employerPatch.status = "APPROVED";
            employerPatch.account_type = "ACTIVE";
        } else if (status === "INACTIVE" || status === "CHURNED") {
            employerPatch.status = "REJECTED";
            employerPatch.account_type = "INACTIVE";
        }
        if (Object.keys(employerPatch).length > 0) {
            await supabase
                .from("employers")
                .update(employerPatch)
                .eq("id", updatedProfile.employer_id);
        }
    }

    await emitSystemEvent({
        category: "EMPLOYER",
        severity: "INFO",
        event: "ADMIN_CRM_STATUS_UPDATED",
        message: `CRM profile ${id} status set to ${status}`,
        actorId: auth.user.id,
        metadata: { id, status }
    });

    await recordAuditLog({
        action: "ADMIN_CRM_STATUS_UPDATED",
        path: "/api/admin/crm",
        method: "PATCH",
        statusCode: 200,
        userId: auth.user.id,
        metadata: { id, status }
    });

    return NextResponse.json({ success: true });
}


export const dynamic = "force-dynamic";
