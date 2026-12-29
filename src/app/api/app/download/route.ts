import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const apkUrl = process.env.MOBILE_APK_URL;
  if (!apkUrl) {
    return NextResponse.json(
      { error: "Android app download is not configured yet." },
      { status: 503 }
    );
  }

  try {
    const supabase = getSupabaseAdminClient();
    if (supabase) {
      const userAgent = req.headers.get("user-agent") ?? null;
      const version = process.env.MOBILE_APP_VERSION ?? null;
      await supabase.from("app_downloads").insert({
        platform: "android",
        version,
        user_agent: userAgent ? userAgent.slice(0, 500) : null,
      });
    }
  } catch (err) {
    // Do not block the download if analytics logging fails
    console.error("[app/download] Failed to log download:", err);
  }

  return NextResponse.redirect(apkUrl, 302);
}
