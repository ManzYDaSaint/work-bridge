import { validateAuth } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
    const auth = await validateAuth();
    if (auth.error) return auth.error;

    const body = await request.json();
    const reason = String(body.reason || "").trim();
    if (!reason) {
        return NextResponse.json({ error: "Reason is required" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    void supabase;
    return NextResponse.json({ success: false, error: "Reporting is currently unavailable" }, { status: 501 });
}


export const dynamic = "force-dynamic";
