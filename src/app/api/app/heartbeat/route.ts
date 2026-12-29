import { NextResponse } from "next/server";
import { validateAuth } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function POST() {
  const auth = await validateAuth(["JOB_SEEKER"]);
  const userId = auth.userId || auth.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    await supabase
      .from("job_seekers")
      .update({ last_mobile_seen_at: new Date().toISOString() })
      .eq("id", userId);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[app/heartbeat] Failed to update last_mobile_seen_at:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
