import { NextResponse } from "next/server";
import { validateAuth } from "@/lib/auth-guard";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export async function PATCH(
    req: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await validateAuth(["ADMIN"]);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    try {
        const body = await req.json();
        const updates: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
        };

        const allowedFields = [
            "company_name",
            "contact_name",
            "email",
            "phone",
            "website",
            "stage",
            "priority",
            "tags",
            "internal_notes",
            "checklist",
        ];

        for (const field of allowedFields) {
            if (body[field] !== undefined) {
                updates[field] = body[field];
            }
        }

        const supabase = getSupabaseAdminClient();
        if (!supabase) {
            return NextResponse.json({ error: "Supabase admin client not configured" }, { status: 500 });
        }
        const { data, error } = await supabase
            .from("employer_leads")
            .update(updates)
            .eq("id", id)
            .select("*")
            .single();

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ lead: data });
    } catch {
        return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
}

export async function DELETE(
    _req: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await validateAuth(["ADMIN"]);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
        return NextResponse.json({ error: "Supabase admin client not configured" }, { status: 500 });
    }
    const { error } = await supabase.from("employer_leads").delete().eq("id", id);

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
}
