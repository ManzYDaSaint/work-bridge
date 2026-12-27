import { NextResponse } from "next/server";
import { validateAuth } from "@/lib/auth-guard";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export async function GET() {
    const auth = await validateAuth(["ADMIN"]);
    if (auth.error) return auth.error;

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
        return NextResponse.json({ leads: [], warning: "Supabase admin client not configured" });
    }
    const { data, error } = await supabase
        .from("employer_leads")
        .select("*")
        .order("updated_at", { ascending: false });

    if (error) {
        // Gracefully return empty array if migration hasn't been applied yet
        return NextResponse.json({ leads: [], warning: error.message });
    }

    return NextResponse.json({ leads: data ?? [] });
}

export async function POST(req: Request) {
    const auth = await validateAuth(["ADMIN"]);
    if (auth.error) return auth.error;

    try {
        const body = await req.json();
        const companyName = String(body.company_name ?? "").trim();
        const contactName = String(body.contact_name ?? "").trim();

        if (!companyName || !contactName) {
            return NextResponse.json(
                { error: "Company name and contact name are required." },
                { status: 400 }
            );
        }

        const supabase = getSupabaseAdminClient();
        if (!supabase) {
            return NextResponse.json({ error: "Supabase admin client not configured" }, { status: 500 });
        }
        const { data, error } = await supabase
            .from("employer_leads")
            .insert({
                company_name: companyName,
                contact_name: contactName,
                email: body.email ? String(body.email).trim() : null,
                phone: body.phone ? String(body.phone).trim() : null,
                website: body.website ? String(body.website).trim() : null,
                stage: body.stage || "NEW",
                priority: body.priority || "MEDIUM",
                tags: Array.isArray(body.tags) ? body.tags : [],
                internal_notes: body.internal_notes ? String(body.internal_notes) : "",
            })
            .select("*")
            .single();

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ lead: data }, { status: 201 });
    } catch {
        return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
}
