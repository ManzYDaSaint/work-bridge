import { validateAuth } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
    const auth = await validateAuth();
    if (auth.error) return auth.error;

    const body = await request.json();
    const blockedUserId = String(body.blockedUserId || "");
    if (!blockedUserId) {
        return NextResponse.json({ error: "blockedUserId is required" }, { status: 400 });
    }

    if (blockedUserId === auth.userId) {
        return NextResponse.json({ error: "You cannot block yourself" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();

    void supabase;
    return NextResponse.json({ success: false, blocked: false, error: "Blocking is currently unavailable" }, { status: 501 });
}


export const dynamic = "force-dynamic";
