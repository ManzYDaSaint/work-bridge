import { NextResponse } from "next/server";
import { validateAuth } from "@/lib/auth-guard";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { resend } from "@/lib/resend";
import { sendMetaWhatsAppMessage, logWhatsAppMessage } from "@/lib/whatsapp-messages";

const EMAIL_FROM = process.env.RESEND_FROM_EMAIL || "Aganyu <hello@aganyu.com>";

export async function POST(
    req: Request,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await validateAuth(["ADMIN"]);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
        return NextResponse.json({ error: "Supabase admin client not configured" }, { status: 500 });
    }

    try {
        const body = await req.json();
        const channel = body.channel === "EMAIL" ? "EMAIL" : "WHATSAPP";
        const message = String(body.message ?? "").trim();
        const subject = String(body.subject ?? "Follow-up from Aganyu").trim();

        if (!message) {
            return NextResponse.json({ error: "Message is required." }, { status: 400 });
        }

        const { data: lead, error: leadErr } = await supabase
            .from("employer_leads")
            .select("*")
            .eq("id", id)
            .single();

        if (leadErr || !lead) {
            return NextResponse.json({ error: "Lead not found." }, { status: 404 });
        }

        if (channel === "EMAIL") {
            if (!lead.email) {
                return NextResponse.json({ error: "Lead does not have an email address." }, { status: 400 });
            }
            const { error: emailErr } = await resend.emails.send({
                from: EMAIL_FROM,
                to: lead.email,
                subject,
                text: message,
            });
            if (emailErr) {
                return NextResponse.json({ error: emailErr.message }, { status: 500 });
            }
            return NextResponse.json({ ok: true, channel: "EMAIL" });
        }

        if (!lead.phone) {
            return NextResponse.json({ error: "Lead does not have a phone/WhatsApp number." }, { status: 400 });
        }

        const waRes = await sendMetaWhatsAppMessage({
            to: lead.phone,
            text: message,
        });

        await logWhatsAppMessage({
            phone: lead.phone,
            direction: "OUTBOUND",
            message_text: message,
            status: waRes?.success ? "SENT" : "FAILED",
        });

        if (!waRes?.success) {
            return NextResponse.json({ error: waRes?.error || "Failed to send WhatsApp message" }, { status: 500 });
        }

        return NextResponse.json({ ok: true, channel: "WHATSAPP" });
    } catch {
        return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
}
