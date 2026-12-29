import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 5;
const ipHits = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now > entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_LIMIT_MAX) return true;
  entry.count += 1;
  return false;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  if (isRateLimited(ip)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const message = String(body.message ?? "Unknown error").slice(0, 500);
  const stack = body.stack ? String(body.stack).slice(0, 4000) : "N/A";
  const platform = String(body.platform ?? "unknown").slice(0, 40);
  const osVersion = String(body.osVersion ?? "unknown").slice(0, 40);
  const isFatal = Boolean(body.isFatal);
  const context = body.context ? String(body.context).slice(0, 600) : "N/A";
  const timestamp = String(body.timestamp ?? new Date().toISOString()).slice(0, 64);

  const apiKey = process.env.RESEND_API_KEY;
  const toEmail =
    process.env.CRASH_REPORT_TO_EMAIL ||
    process.env.SUPPORT_EMAIL ||
    process.env.CONTACT_EMAIL;
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "Aganyu Crash Reports <onboarding@resend.dev>";

  if (!apiKey || !toEmail) {
    console.warn("[crash-report] Missing RESEND_API_KEY or CRASH_REPORT_TO_EMAIL");
    return NextResponse.json({ ok: false, error: "Email not configured" }, { status: 503 });
  }

  const subject = `[Aganyu Mobile ${isFatal ? "FATAL" : "ERROR"}] ${platform}: ${message.slice(0, 80)}`;
  const html = `
    <h2>Mobile Crash Report</h2>
    <p><strong>Fatal:</strong> ${isFatal ? "Yes" : "No"}</p>
    <p><strong>Platform:</strong> ${escapeHtml(platform)} (${escapeHtml(osVersion)})</p>
    <p><strong>Time:</strong> ${escapeHtml(timestamp)}</p>
    <p><strong>Message:</strong> ${escapeHtml(message)}</p>
    <p><strong>Context:</strong> ${escapeHtml(context)}</p>
    <pre style="background:#f8fafc;padding:12px;border-radius:8px;overflow:auto;font-size:12px;">${escapeHtml(stack)}</pre>
  `;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error("[crash-report] Resend error:", res.status, errText);
      return NextResponse.json({ ok: false }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[crash-report] Failed to send email:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
