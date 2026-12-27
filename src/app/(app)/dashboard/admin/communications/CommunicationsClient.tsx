"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetchJson } from "@/lib/api";
import { createBrowserSupabaseClient } from "@/lib/supabase-client";
import { PageHeader, Badge, Pagination } from "@/components/dashboard/ui";
import { 
    Send, Sparkles, Mail, Eye, Save, CheckCircle2, MessageSquare, Phone, Crown, 
    RefreshCw, MessageCircle, CheckCheck, XCircle, Clock, Users, Smartphone, 
    AlertCircle, Search, UserCheck, ShieldCheck, ArrowRight, Plus, Building2
} from "lucide-react";
import { toast } from "sonner";
import { LeadDossier, type EmployerLead } from "./LeadDossier";
import { NewLeadModal } from "./NewLeadModal";

type Audience = "ALL" | "SEEKERS" | "EMPLOYERS" | "PREMIUM_SEEKERS";
type Channel = "EMAIL" | "WHATSAPP" | "BOTH";

const audienceOptions: Array<{ value: Audience; label: string; description: string }> = [
    { value: "ALL", label: "All users", description: "Every active user on the platform." },
    { value: "SEEKERS", label: "Seekers", description: "All active job seekers." },
    { value: "EMPLOYERS", label: "Employers", description: "All employer accounts." },
    { value: "PREMIUM_SEEKERS", label: "Premium seekers", description: "Active premium subscribers with phone numbers." },
];

const channelOptions: Array<{ value: Channel; label: string; description: string; icon: any }> = [
    { value: "EMAIL", label: "Email Only", description: "Deliver via Resend email service.", icon: Mail },
    { value: "WHATSAPP", label: "WhatsApp Only", description: "Deliver personalized WhatsApp messages.", icon: MessageSquare },
    { value: "BOTH", label: "Email & WhatsApp", description: "Maximize reach across both Email & WhatsApp.", icon: Sparkles },
];

const defaultEmailSubject = "Update your education details for better job matches";
const defaultEmailBody = `Hello {{first_name}},

Your profile is almost ready for better job matches. Please update your Education section with your exact degree or programme, for example “BSc in Information Technology” or “Diploma in Accounting”.

This helps us match you with jobs that fit your qualifications and field of study.

Update your profile here: {{profile_url}}

Best regards,
The Aganyu Team`;

const defaultWhatsappHeading = "Update Education Details";
const defaultWhatsappBody = `Your profile is almost ready for better job matches. Please update your Education section with your exact degree or qualification.

Tap the button below to review and update your profile!`;

function DeliveryStatusBadge({ status }: { status?: string }) {
    if (!status) return null;
    const s = status.toUpperCase();
    if (s === "DELIVERED") return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-200">
            <CheckCheck size={11} /> Delivered
        </span>
    );
    if (s === "FAILED") return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-300">
            <XCircle size={11} /> Failed
        </span>
    );
    return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-100/70">
            <Clock size={10} /> Sent
        </span>
    );
}

export default function CommunicationsClient({ initialCounts }: { initialCounts: Record<string, number> }) {
    const [activeTab, setActiveTab] = useState<"BROADCAST" | "INBOX" | "HISTORY">("INBOX");
    const [leads, setLeads] = useState<EmployerLead[]>([]);
    const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
    const [deskFilter, setDeskFilter] = useState<"ALL" | "SUPPORT" | "LEADS">("ALL");
    const [newLeadOpen, setNewLeadOpen] = useState(false);

    useEffect(() => {
        fetch("/api/admin/leads")
            .then((r) => r.json())
            .then((d) => {
                if (Array.isArray(d.leads)) setLeads(d.leads);
            })
            .catch(() => {});
    }, []);

    const selectedLead = useMemo(
        () => leads.find((l) => l.id === selectedLeadId) ?? null,
        [leads, selectedLeadId]
    );

    const handleUpdateLead = async (id: string, patch: Partial<EmployerLead>) => {
        const res = await fetch(`/api/admin/leads/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (res.ok && data.lead) {
            setLeads((prev) => prev.map((l) => (l.id === id ? data.lead : l)));
            toast.success("Lead updated");
        } else {
            toast.error(data.error || "Failed to update lead");
        }
    };

    const handleDeleteLead = async (id: string) => {
        const res = await fetch(`/api/admin/leads/${id}`, { method: "DELETE" });
        if (res.ok) {
            setLeads((prev) => prev.filter((l) => l.id !== id));
            if (selectedLeadId === id) setSelectedLeadId(null);
            toast.success("Lead deleted");
        } else {
            toast.error("Failed to delete lead");
        }
    };

    const [leadChannel, setLeadChannel] = useState<"WHATSAPP" | "EMAIL">("WHATSAPP");
    const [leadEmailSubject, setLeadEmailSubject] = useState("Follow-up from Aganyu");
    const [leadMessage, setLeadMessage] = useState("");
    const [sendingLeadMessage, setSendingLeadMessage] = useState(false);
    const [leadOutreachLog, setLeadOutreachLog] = useState<
        Record<string, Array<{ id: string; channel: "WHATSAPP" | "EMAIL"; subject?: string; message: string; sentAt: string }>>
    >({});

    const handleSendLeadMessage = async () => {
        if (!selectedLead || !leadMessage.trim()) return;
        setSendingLeadMessage(true);
        try {
            const res = await fetch(`/api/admin/leads/${selectedLead.id}/message`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    channel: leadChannel,
                    subject: leadChannel === "EMAIL" ? leadEmailSubject.trim() || "Follow-up from Aganyu" : undefined,
                    message: leadMessage.trim(),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.error || "Failed to send message");
                return;
            }
            const entry = {
                id: `${Date.now()}`,
                channel: leadChannel,
                subject: leadChannel === "EMAIL" ? leadEmailSubject.trim() || "Follow-up from Aganyu" : undefined,
                message: leadMessage.trim(),
                sentAt: new Date().toISOString(),
            };
            setLeadOutreachLog((prev) => ({
                ...prev,
                [selectedLead.id]: [...(prev[selectedLead.id] || []), entry],
            }));
            toast.success(`Sent ${leadChannel === "EMAIL" ? "Email" : "WhatsApp"} to ${selectedLead.contact_name}`);
            setLeadMessage("");
        } catch {
            toast.error("Network error while sending message");
        } finally {
            setSendingLeadMessage(false);
        }
    };

    const [audience, setAudience] = useState<Audience>("PREMIUM_SEEKERS");
    const [channel, setChannel] = useState<Channel>("BOTH");
    
    // Separate drafts for Email and WhatsApp
    const [emailSubject, setEmailSubject] = useState(defaultEmailSubject);
    const [emailBody, setEmailBody] = useState(defaultEmailBody);
    const [whatsappHeading, setWhatsappHeading] = useState(defaultWhatsappHeading);
    const [whatsappBody, setWhatsappBody] = useState(defaultWhatsappBody);
    const [activeDraftTab, setActiveDraftTab] = useState<"EMAIL" | "WHATSAPP">("EMAIL");

    const [testEmail, setTestEmail] = useState("");
    const [testPhone, setTestPhone] = useState("");
    const [sending, setSending] = useState(false);
    
    // Telemetry & Preview
    const [previewCount, setPreviewCount] = useState(initialCounts[audience] ?? 0);
    const [whatsappCount, setWhatsappCount] = useState(0);
    const [premiumCount, setPremiumCount] = useState(0);
    const [previewRecipients, setPreviewRecipients] = useState<Array<{ email: string; first_name: string; phone?: string; is_premium?: boolean }>>([]);
    const [result, setResult] = useState<{ sentEmail: number; failedEmail: number; sentWhatsApp: number; failedWhatsApp: number; skippedWhatsApp: number; total: number } | null>(null);
    const [campaignHistory, setCampaignHistory] = useState<Array<any>>([]);

    // Campaign History Pagination
    const [campaignPage, setCampaignPage] = useState(1);
    const [campaignLimit, setCampaignLimit] = useState(5);

    const totalCampaignPages = Math.ceil(campaignHistory.length / campaignLimit) || 1;
    const paginatedCampaignHistory = useMemo(() => {
        const start = (campaignPage - 1) * campaignLimit;
        return campaignHistory.slice(start, start + campaignLimit);
    }, [campaignHistory, campaignPage, campaignLimit]);

    // UI Tabs & Modals
    const [previewModalOpen, setPreviewModalOpen] = useState(false);
    const [previewTab, setPreviewTab] = useState<"EDITOR" | "WHATSAPP_PREVIEW">("EDITOR");

    // Live WhatsApp Inbox State
    const [conversations, setConversations] = useState<Array<any>>([]);
    const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
    const [replyText, setReplyText] = useState("");
    const [sendingReply, setSendingReply] = useState(false);
    const [inboxSearch, setInboxSearch] = useState("");

    const draftKey = "aganyu-admin-communications-draft-v3";

    const insertEmailTag = (tag: string) => {
        setEmailBody((prev) => `${prev} ${tag}`);
    };

    const insertWhatsappTag = (tag: string) => {
        setWhatsappBody((prev) => `${prev} ${tag}`);
    };

    useEffect(() => {
        try {
            const saved = window.localStorage.getItem(draftKey);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed.emailSubject) setEmailSubject(parsed.emailSubject);
                if (parsed.emailBody) setEmailBody(parsed.emailBody);
                if (parsed.whatsappHeading) setWhatsappHeading(parsed.whatsappHeading);
                if (parsed.whatsappBody) setWhatsappBody(parsed.whatsappBody);
                if (parsed.audience) setAudience(parsed.audience);
                if (parsed.channel) setChannel(parsed.channel);
                if (parsed.testEmail) setTestEmail(parsed.testEmail);
                if (parsed.testPhone) setTestPhone(parsed.testPhone);
            }
        } catch {
            // Ignore storage errors.
        }
    }, []);

    useEffect(() => {
        const draft = { audience, channel, emailSubject, emailBody, whatsappHeading, whatsappBody, testEmail, testPhone };
        try {
            window.localStorage.setItem(draftKey, JSON.stringify(draft));
        } catch {
            // Ignore storage errors.
        }
    }, [audience, channel, emailSubject, emailBody, whatsappHeading, whatsappBody, testEmail, testPhone]);

    const fetchPreview = async (nextAudience: Audience = audience) => {
        try {
            const data = await apiFetchJson<{
                count: number;
                whatsappCount: number;
                premiumCount: number;
                recipients: Array<{ email: string; first_name: string; phone?: string; is_premium?: boolean }>;
                conversations?: Array<any>;
                history?: Array<any>;
            }>(`/api/admin/communications?audience=${nextAudience}&limit=6`);

            setPreviewCount(data.count ?? 0);
            setWhatsappCount(data.whatsappCount ?? 0);
            setPremiumCount(data.premiumCount ?? 0);
            setPreviewRecipients(data.recipients ?? []);
            if (data.history) {
                setCampaignHistory(data.history);
            }
            if (data.conversations) {
                setConversations(data.conversations);
                if (data.conversations.length > 0 && !selectedPhone) {
                    setSelectedPhone(data.conversations[0].phone);
                }
            }
        } catch {
            setPreviewCount(initialCounts[nextAudience] ?? 0);
            setPreviewRecipients([]);
        }
    };

    const [selectedCampaign, setSelectedCampaign] = useState<any | null>(null);
    const [campaignRecipients, setCampaignRecipients] = useState<Array<any>>([]);
    const [loadingRecipients, setLoadingRecipients] = useState(false);

    useEffect(() => {
        void fetchPreview(audience);
    }, [audience]);

    // Supabase Realtime Listener
    useEffect(() => {
        const supabase = createBrowserSupabaseClient();
        if (!supabase) return;

        const channelId = `realtime-communications_${Math.random().toString(36).substring(2, 9)}`;
        const realChannel = supabase
            .channel(channelId)
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "whatsapp_messages" },
                () => {
                    void fetchPreview(audience);
                }
            )
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "campaign_broadcasts" },
                () => {
                    void fetchPreview(audience);
                }
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(realChannel);
        };
    }, [audience]);

    const fetchCampaignRecipients = async (broadcastId: string) => {
        setLoadingRecipients(true);
        try {
            const data = await apiFetchJson<{ recipients: Array<any> }>(
                `/api/admin/communications?broadcastId=${broadcastId}`
            );
            setCampaignRecipients(data.recipients || []);
        } catch {
            setCampaignRecipients([]);
        } finally {
            setLoadingRecipients(false);
        }
    };

    const selectedAudienceMeta = useMemo(
        () => audienceOptions.find((option) => option.value === audience) ?? audienceOptions[0],
        [audience]
    );

    const activeConversation = useMemo(
        () => conversations.find((c) => c.phone === selectedPhone) || conversations[0] || null,
        [conversations, selectedPhone]
    );

    const filteredConversations = useMemo(() => {
        if (!inboxSearch.trim()) return conversations;
        const q = inboxSearch.toLowerCase();
        return conversations.filter(
            (c) =>
                (c.first_name || "").toLowerCase().includes(q) ||
                (c.phone || "").includes(q) ||
                (c.last_message || "").toLowerCase().includes(q)
        );
    }, [conversations, inboxSearch]);

    // 24h reply window — computed from last INBOUND message in the active conversation
    const replyWindowInfo = useMemo(() => {
        if (!activeConversation?.messages?.length) {
            return { isOpen: false, hoursLeft: 0, hasInbound: false };
        }
        const inboundMsgs = (activeConversation.messages as any[]).filter((m: any) => m.direction === "INBOUND");
        if (!inboundMsgs.length) {
            return { isOpen: false, hoursLeft: 0, hasInbound: false };
        }
        const lastInbound = inboundMsgs.reduce((a: any, b: any) =>
            new Date(a.created_at) > new Date(b.created_at) ? a : b
        );
        const msAgo = Date.now() - new Date(lastInbound.created_at).getTime();
        const hoursLeft = 24 - msAgo / 3_600_000;
        return { isOpen: hoursLeft > 0, hoursLeft: Math.max(0, hoursLeft), hasInbound: true };
    }, [activeConversation]);

    // Count conversations where the user sent the last message (unanswered / new inbound)
    const unreadInboundCount = useMemo(
        () => conversations.filter((c) => c.last_direction === "INBOUND").length,
        [conversations]
    );

    const targetCount = useMemo(
        () => (channel === "WHATSAPP" ? whatsappCount : previewCount),
        [channel, whatsappCount, previewCount]
    );

    const handleSend = async (mode: "send" | "test") => {
        if (channel === "EMAIL" || channel === "BOTH") {
            if (!emailSubject.trim() || !emailBody.trim()) {
                toast.error("Email Subject and Message Body are required.");
                return;
            }
        }

        if (channel === "WHATSAPP" || channel === "BOTH") {
            if (!whatsappBody.trim()) {
                toast.error("WhatsApp Message Body is required.");
                return;
            }
        }

        if (mode === "send") {
            if (targetCount <= 0) {
                if (channel === "WHATSAPP") {
                    toast.error(`There are no recipients with registered WhatsApp numbers in "${selectedAudienceMeta.label}". Try selecting "Email Only" or "Both".`);
                } else {
                    toast.error("There are no recipients in this audience. Pick a different audience.");
                }
                return;
            }

            const shouldConfirm = targetCount >= 25;
            if (shouldConfirm) {
                const confirmed = window.confirm(
                    `You are about to send a campaign via ${channel} to ${targetCount} recipients in ${selectedAudienceMeta.label}. Continue?`
                );
                if (!confirmed) {
                    toast.info("Bulk campaign cancelled.");
                    return;
                }
            }
        }

        if (mode === "test") {
            if ((channel === "EMAIL" || channel === "BOTH") && (!testEmail.trim() || !testEmail.includes("@"))) {
                toast.error("Please enter a valid test email address.");
                return;
            }
            if ((channel === "WHATSAPP" || channel === "BOTH") && !testPhone.trim()) {
                toast.error("Please enter a valid test WhatsApp phone number.");
                return;
            }
        }

        setSending(true);
        setResult(null);

        try {
            const payload = {
                audience,
                channel,
                emailSubject,
                emailBody,
                whatsappHeading,
                whatsappBody,
                mode,
                testEmail: mode === "test" ? testEmail || undefined : undefined,
                testPhone: mode === "test" ? testPhone || undefined : undefined,
            };

            const data = await apiFetchJson<{
                sentEmail: number;
                failedEmail: number;
                sentWhatsApp: number;
                failedWhatsApp: number;
                skippedWhatsApp: number;
                total: number;
            }>("/api/admin/communications", {
                method: "POST",
                body: JSON.stringify(payload),
            });

            toast.success(
                mode === "test"
                    ? "Test campaign sent successfully!"
                    : `Campaign dispatched to ${data.total} recipients.`
            );

            setResult({
                sentEmail: data.sentEmail ?? 0,
                failedEmail: data.failedEmail ?? 0,
                sentWhatsApp: data.sentWhatsApp ?? 0,
                failedWhatsApp: data.failedWhatsApp ?? 0,
                skippedWhatsApp: data.skippedWhatsApp ?? 0,
                total: data.total ?? 0,
            });

            if (mode === "send") {
                void fetchPreview(audience);
            }
        } catch (error: any) {
            toast.error(error.message || "Failed to dispatch the campaign.");
        } finally {
            setSending(false);
        }
    };

    const handleSendLiveReply = async () => {
        if (!activeConversation || !replyText.trim()) {
            toast.error("Please enter a message to reply.");
            return;
        }

        setSendingReply(true);

        try {
            await apiFetchJson("/api/admin/communications", {
                method: "POST",
                body: JSON.stringify({
                    mode: "reply",
                    replyPhone: activeConversation.phone,
                    replyText: replyText.trim()
                })
            });

            toast.success(`WhatsApp reply sent to ${activeConversation.first_name || activeConversation.phone}`);
            
            const newMessage = {
                id: Date.now().toString(),
                phone: activeConversation.phone,
                direction: "OUTBOUND",
                message_text: replyText.trim(),
                created_at: new Date().toISOString()
            };

            setConversations((prev) =>
                prev.map((c) =>
                    c.phone === activeConversation.phone
                        ? {
                              ...c,
                              last_message: replyText.trim(),
                              updated_at: newMessage.created_at,
                              messages: [newMessage, ...(c.messages || [])]
                          }
                        : c
                )
            );

            setReplyText("");
        } catch (err: any) {
            const errorMsg = err.message || "";
            if (errorMsg.includes("131047") || errorMsg.toLowerCase().includes("24 hour") || errorMsg.toLowerCase().includes("window")) {
                toast.error(
                    "Meta Policy: 24-hour reply window expired for this contact. Initiating broadcast template send...",
                    { duration: 6000 }
                );
                setTestPhone(activeConversation.phone);
                setChannel("WHATSAPP");
                setActiveTab("BROADCAST");
            } else {
                toast.error(errorMsg || "Failed to send WhatsApp reply.");
            }
        } finally {
            setSendingReply(false);
        }
    };

    const resetDraft = () => {
        setAudience("PREMIUM_SEEKERS");
        setChannel("BOTH");
        setEmailSubject(defaultEmailSubject);
        setEmailBody(defaultEmailBody);
        setWhatsappHeading(defaultWhatsappHeading);
        setWhatsappBody(defaultWhatsappBody);
        setTestEmail("");
        setTestPhone("");
        try {
            window.localStorage.removeItem(draftKey);
        } catch {
            // Ignore
        }
        toast.info("Drafts reset to template defaults.");
    };

    return (
        <div className="space-y-4 pb-10">
            {/* ── Slim Modern Header & Mode Switcher ─────────────────────────── */}
            <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
                            Communications & Support Hub
                        </h1>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Smartphone size={12} /> {whatsappCount} WhatsApp
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            <Crown size={12} /> {premiumCount} VIP
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Users size={12} /> {previewCount} Reach
                        </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Unified support desk, targeted broadcasts, and campaign delivery logs.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-slate-800/80">
                    <button
                        type="button"
                        onClick={() => setActiveTab("INBOX")}
                        className={`relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                            activeTab === "INBOX"
                                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        }`}
                    >
                        <MessageCircle size={14} className="text-emerald-500" />
                        Support Desk
                        {conversations.length > 0 && (
                            <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                                {conversations.length}
                            </span>
                        )}
                        {unreadInboundCount > 0 && (
                            <span className="relative flex h-2.5 w-2.5">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("BROADCAST")}
                        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                            activeTab === "BROADCAST"
                                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        }`}
                    >
                        <Send size={14} className="text-blue-500" />
                        Broadcasts
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab("HISTORY")}
                        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                            activeTab === "HISTORY"
                                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        }`}
                    >
                        <Clock size={14} className="text-amber-500" />
                        History
                        {campaignHistory.length > 0 && (
                            <span className="rounded-full bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                                {campaignHistory.length}
                            </span>
                        )}
                    </button>
                </div>
            </div>

            {/* ── TAB 1: BROADCAST CAMPAIGNS (3-STEP GUIDED WORKFLOW) ───────── */}
            {activeTab === "BROADCAST" && (
                <div className="space-y-6">

                    {/* ── STEP 1: AUDIENCE & CHANNEL SELECTION ───────────────── */}
                    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                        <div className="mb-4 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#16324f] text-xs font-bold text-white">1</span>
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Target Audience & Delivery Channel</h3>
                            </div>
                            <div className="flex items-center gap-2">
                                <Badge label={`${targetCount} Target Recipients`} variant="green" />
                                <button
                                    type="button"
                                    onClick={() => setPreviewModalOpen(true)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                >
                                    <Eye size={12} /> View List ({previewRecipients.length})
                                </button>
                            </div>
                        </div>

                        <div className="grid gap-5 lg:grid-cols-2">
                            {/* Audience Pills */}
                            <div>
                                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-400">Select Segment</label>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    {audienceOptions.map((opt) => {
                                        const isSel = audience === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setAudience(opt.value)}
                                                className={`flex flex-col items-center justify-center rounded-xl border p-2.5 text-center transition-all ${
                                                    isSel
                                                        ? "border-[#16324f] bg-[#16324f] text-white shadow-sm dark:border-slate-200 dark:bg-slate-100 dark:text-slate-900 font-bold"
                                                        : "border-stone-200 bg-stone-50 text-slate-700 hover:bg-stone-100 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300"
                                                }`}
                                            >
                                                <span className="text-xs font-bold">{opt.label}</span>
                                                {opt.value === "PREMIUM_SEEKERS" && (
                                                    <span className={`mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-extrabold ${isSel ? "text-amber-300 dark:text-amber-600" : "text-amber-600 dark:text-amber-400"}`}>
                                                        <Crown size={9} /> VIP
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Channel Pills */}
                            <div>
                                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-400">Select Channel</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {channelOptions.map((opt) => {
                                        const IconComp = opt.icon;
                                        const isSel = channel === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setChannel(opt.value)}
                                                className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-center transition-all ${
                                                    isSel
                                                        ? "border-[#16324f] bg-[#16324f] text-white shadow-sm dark:border-slate-200 dark:bg-slate-100 dark:text-slate-900 font-bold"
                                                        : "border-stone-200 bg-stone-50 text-slate-700 hover:bg-stone-100 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300"
                                                }`}
                                            >
                                                <IconComp size={15} className={isSel ? "text-white dark:text-slate-900" : (opt.value === "WHATSAPP" ? "text-emerald-500" : "text-blue-500")} />
                                                <span className="text-xs font-bold">{opt.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ── STEP 2: CONTENT COMPOSER & LIVE PREVIEW ────────────── */}
                    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                        <div className="mb-4 flex items-center justify-between border-b border-stone-100 pb-3 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#16324f] text-xs font-bold text-white">2</span>
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Compose Message Content & Live Preview</h3>
                            </div>
                            <div className="flex items-center gap-2">
                                {channel === "BOTH" && (
                                    <div className="flex rounded-xl bg-stone-100 p-1 dark:bg-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => setActiveDraftTab("EMAIL")}
                                            className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${activeDraftTab === "EMAIL" ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white" : "text-slate-500"}`}
                                        >
                                            Email Draft
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveDraftTab("WHATSAPP")}
                                            className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${activeDraftTab === "WHATSAPP" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-500"}`}
                                        >
                                            WhatsApp Draft
                                        </button>
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={resetDraft}
                                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-stone-50 dark:border-slate-700 dark:text-slate-300"
                                >
                                    <Save size={12} /> Reset
                                </button>
                            </div>
                        </div>

                        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
                            {/* Editor Form */}
                            <div className="space-y-4">
                                {(channel === "EMAIL" || (channel === "BOTH" && activeDraftTab === "EMAIL")) && (
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">Email Subject Line</label>
                                            <div className="flex items-center gap-1">
                                                <button type="button" onClick={() => insertEmailTag("{{first_name}}")} className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-300">+ {"{{first_name}}"}</button>
                                                <button type="button" onClick={() => insertEmailTag("{{profile_url}}")} className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-300">+ {"{{profile_url}}"}</button>
                                            </div>
                                        </div>
                                        <input
                                            type="text"
                                            value={emailSubject}
                                            onChange={(e) => setEmailSubject(e.target.value)}
                                            placeholder="Enter subject line..."
                                            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#16324f] focus:outline-hidden dark:border-slate-800 dark:bg-slate-800/80 dark:text-white"
                                        />

                                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">Email Body (Markdown / Plain Text)</label>
                                        <textarea
                                            rows={9}
                                            value={emailBody}
                                            onChange={(e) => setEmailBody(e.target.value)}
                                            placeholder="Compose email content..."
                                            className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 font-mono text-xs text-slate-900 focus:border-[#16324f] focus:outline-hidden dark:border-slate-800 dark:bg-slate-800/80 dark:text-white"
                                        />
                                    </div>
                                )}

                                {(channel === "WHATSAPP" || (channel === "BOTH" && activeDraftTab === "WHATSAPP")) && (
                                    <div className="space-y-3">
                                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-center justify-between">
                                            <span className="font-semibold">📋 WhatsApp Meta Template: <code className="font-mono text-[11px] font-bold">aganyu_broadcast_announcement</code></span>
                                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">Approved</span>
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">WhatsApp Heading</label>
                                            <button type="button" onClick={() => insertWhatsappTag("{{first_name}}")} className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-300">+ {"{{first_name}}"}</button>
                                        </div>
                                        <input
                                            type="text"
                                            value={whatsappHeading}
                                            onChange={(e) => setWhatsappHeading(e.target.value)}
                                            placeholder="Enter announcement heading..."
                                            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#16324f] focus:outline-hidden dark:border-slate-800 dark:bg-slate-800/80 dark:text-white"
                                        />

                                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">WhatsApp Message Body</label>
                                        <textarea
                                            rows={8}
                                            value={whatsappBody}
                                            onChange={(e) => setWhatsappBody(e.target.value)}
                                            placeholder="Compose WhatsApp body message..."
                                            className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 font-mono text-xs text-slate-900 focus:border-[#16324f] focus:outline-hidden dark:border-slate-800 dark:bg-slate-800/80 dark:text-white"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Live Device Preview */}
                            <div className="rounded-2xl border border-stone-200 bg-stone-100 p-4 dark:border-slate-800 dark:bg-slate-950/60 flex flex-col justify-between">
                                <div>
                                    <div className="mb-3 flex items-center justify-between border-b border-stone-200 pb-2 dark:border-slate-800">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Live Device Preview</span>
                                        <Smartphone size={14} className="text-emerald-500" />
                                    </div>

                                    {/* Realistic WhatsApp Chat Bubble Mockup */}
                                    <div className="space-y-3">
                                        <div className="rounded-2xl border border-emerald-200/80 bg-[#efeae2] p-3.5 shadow-sm dark:bg-slate-900">
                                            <div className="rounded-xl bg-[#dcf8c6] p-3 text-xs text-slate-900 shadow-xs dark:bg-emerald-900/60 dark:text-emerald-100">
                                                <p className="font-extrabold text-[#075e54] dark:text-emerald-300">
                                                    Aganyu • {whatsappHeading || "Notification"}
                                                </p>
                                                <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[11px]">
                                                    Hello <span className="font-bold underline text-emerald-800 dark:text-emerald-200">User</span>,
                                                    {"\n\n"}
                                                    {whatsappBody || "Message preview will appear here..."}
                                                </p>
                                                <div className="mt-2 text-right text-[9px] font-medium text-slate-500 dark:text-emerald-300/70">
                                                    {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • WhatsApp
                                                </div>
                                            </div>
                                            <div className="mt-2 text-center">
                                                <span className="inline-block rounded-lg bg-white px-3 py-1 text-[10px] font-bold text-emerald-700 shadow-xs dark:bg-slate-800 dark:text-emerald-300">
                                                    🔗 Open Dashboard Profile
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-4 rounded-xl border border-stone-200/80 bg-white p-3 text-center text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                                    Previews use recipient sample variables (<code className="font-mono text-emerald-600">first_name</code>, <code className="font-mono text-emerald-600">profile_url</code>) dynamically.
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ── STEP 3: TEST & BULK DISPATCH PANEL ─────────────────── */}
                    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                        <div className="mb-4 flex items-center gap-2 border-b border-stone-100 pb-3 dark:border-slate-800">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#16324f] text-xs font-bold text-white">3</span>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Test & Dispatch Campaign</h3>
                        </div>

                        <div className="grid gap-6 lg:grid-cols-2">
                            {/* Test Sender */}
                            <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40">
                                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                    <Smartphone size={13} className="text-blue-500" /> Send Single Test Message
                                </h4>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <input
                                        type="email"
                                        value={testEmail}
                                        onChange={(e) => setTestEmail(e.target.value)}
                                        placeholder="Admin test email..."
                                        className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                    />
                                    <input
                                        type="text"
                                        value={testPhone}
                                        onChange={(e) => setTestPhone(e.target.value)}
                                        placeholder="WhatsApp phone (+265...)"
                                        className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleSend("test")}
                                    disabled={sending}
                                    className="w-full rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300 disabled:opacity-50 transition-colors"
                                >
                                    {sending ? "Sending Test..." : "Send Test Message"}
                                </button>
                            </div>

                            {/* Bulk Dispatch */}
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:border-emerald-900/40 dark:bg-emerald-950/20 flex flex-col justify-between">
                                <div>
                                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                        <Send size={13} className="text-emerald-500" /> Dispatch Campaign to Segment
                                    </h4>
                                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                        Targeting <strong className="text-slate-900 dark:text-white">{targetCount} recipients</strong> in <strong className="text-slate-900 dark:text-white">{selectedAudienceMeta.label}</strong> via <strong className="text-slate-900 dark:text-white">{channel}</strong>.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => handleSend("send")}
                                    disabled={sending || targetCount === 0}
                                    className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                                >
                                    <Send size={14} />
                                    {sending ? "Dispatching Campaign..." : `Dispatch Campaign to ${targetCount} Recipients`}
                                </button>
                            </div>
                        </div>

                        {/* Result Notification Banner */}
                        {result && (
                            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/40">
                                <h4 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                                    <CheckCircle2 size={15} /> Campaign Dispatch Summary
                                </h4>
                                <div className="mt-2 grid grid-cols-2 gap-2 text-slate-700 dark:text-slate-300 sm:grid-cols-4">
                                    <span>Total: <strong>{result.total}</strong></span>
                                    <span>Email Sent: <strong className="text-blue-600">{result.sentEmail}</strong></span>
                                    <span>WhatsApp Sent: <strong className="text-emerald-600">{result.sentWhatsApp}</strong></span>
                                    <span>Failures: <strong className="text-red-500">{result.failedEmail + result.failedWhatsApp}</strong></span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ── TAB 2: 3-COLUMN SUPPORT DESK ────────────────────────────────── */}
            {activeTab === "INBOX" && (
                <div className="flex h-[680px] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:flex-row">
                    {/* ── LEFT PANE: Thread Queue ──────────────────────────────── */}
                    <div className="flex w-full shrink-0 flex-col border-b border-stone-200 bg-stone-50/60 dark:border-slate-800 dark:bg-slate-900/60 lg:w-76 lg:border-b-0 lg:border-r">
                        <div className="space-y-2 border-b border-stone-200 p-3 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                                    <input
                                        type="text"
                                        value={inboxSearch}
                                        onChange={(e) => setInboxSearch(e.target.value)}
                                        placeholder="Search..."
                                        className="w-full rounded-xl border border-stone-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setNewLeadOpen(true)}
                                    title="New Employer Lead"
                                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                                >
                                    <Plus size={13} /> Lead
                                </button>
                            </div>
                            <div className="flex items-center gap-1">
                                {(["ALL", "SUPPORT", "LEADS"] as const).map((f) => (
                                    <button
                                        key={f}
                                        type="button"
                                        onClick={() => setDeskFilter(f)}
                                        className={`flex-1 rounded-lg py-1 text-[10px] font-bold transition-colors ${
                                            deskFilter === f
                                                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                                                : "bg-white text-slate-500 hover:bg-stone-100 dark:bg-slate-800 dark:text-slate-300"
                                        }`}
                                    >
                                        {f === "ALL" ? "All" : f === "SUPPORT" ? "Support" : `Leads (${leads.length})`}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex-1 divide-y divide-stone-100 overflow-y-auto dark:divide-slate-800/60">
                            {(deskFilter === "ALL" || deskFilter === "LEADS") &&
                                leads
                                    .filter((l) => {
                                        if (!inboxSearch.trim()) return true;
                                        const q = inboxSearch.toLowerCase();
                                        return (
                                            l.company_name.toLowerCase().includes(q) ||
                                            l.contact_name.toLowerCase().includes(q) ||
                                            (l.email || "").toLowerCase().includes(q)
                                        );
                                    })
                                    .map((lead) => {
                                        const isSel = selectedLeadId === lead.id;
                                        return (
                                            <button
                                                key={`lead-${lead.id}`}
                                                type="button"
                                                onClick={() => setSelectedLeadId(lead.id)}
                                                className={`flex w-full items-start gap-3 p-3.5 text-left transition-all ${
                                                    isSel
                                                        ? "border-l-4 border-indigo-500 bg-white shadow-xs dark:bg-slate-800"
                                                        : "hover:bg-stone-100/70 dark:hover:bg-slate-800/40"
                                                }`}
                                            >
                                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                                                    <Building2 size={15} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                                            {lead.company_name}
                                                        </p>
                                                        <span className="shrink-0 text-[10px] text-slate-400">
                                                            {new Date(lead.updated_at).toLocaleDateString()}
                                                        </span>
                                                    </div>
                                                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                                                        {lead.contact_name}
                                                    </p>
                                                    <div className="mt-1.5 flex items-center gap-1.5">
                                                        <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                                            Lead · {lead.stage}
                                                        </span>
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}

                            {(deskFilter === "ALL" || deskFilter === "SUPPORT") && (
                                filteredConversations.length === 0 && deskFilter === "SUPPORT" ? (
                                    <div className="p-6 text-center text-xs text-slate-400">
                                        No active WhatsApp conversations found.
                                    </div>
                                ) : (
                                    filteredConversations.map((conv) => {
                                        const isSel = !selectedLeadId && conv.phone === activeConversation?.phone;
                                        return (
                                            <button
                                                key={conv.phone}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedLeadId(null);
                                                    setSelectedPhone(conv.phone);
                                                }}
                                            className={`flex w-full items-start gap-3 p-3.5 text-left transition-all ${
                                                isSel
                                                    ? "border-l-4 border-emerald-500 bg-white shadow-xs dark:bg-slate-800"
                                                    : "hover:bg-stone-100/70 dark:hover:bg-slate-800/40"
                                            }`}
                                        >
                                            <div className="relative shrink-0">
                                                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                                    {(conv.first_name || conv.phone || "U").slice(0, 2).toUpperCase()}
                                                </div>
                                                {conv.last_direction === "INBOUND" && (
                                                    <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3 items-center justify-center">
                                                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                                                        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                                                    </span>
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className={`truncate text-xs ${conv.last_direction === "INBOUND" ? "font-black text-slate-900 dark:text-white" : "font-bold text-slate-700 dark:text-slate-300"}`}>
                                                        {conv.first_name || "WhatsApp User"}
                                                    </p>
                                                    <span className="shrink-0 text-[10px] text-slate-400">
                                                        {new Date(conv.updated_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </span>
                                                </div>
                                                <p className={`mt-0.5 truncate text-[11px] ${conv.last_direction === "INBOUND" ? "font-semibold text-slate-700 dark:text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>
                                                    {conv.last_message || "No messages"}
                                                </p>
                                                <div className="mt-1.5 flex items-center gap-1.5">
                                                    <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                                        WhatsApp
                                                    </span>
                                                    {conv.last_direction === "INBOUND" && (
                                                        <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[9px] font-bold text-red-600 dark:bg-red-950/60 dark:text-red-300">
                                                            Awaiting reply
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })
                            ))}
                        </div>
                    </div>

                    {/* ── CENTER PANE: Contact & Support Dossier ───────────────── */}
                    <div className="hidden flex-1 flex-col overflow-y-auto border-r border-stone-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:flex">
                        {selectedLead ? (
                            <LeadDossier
                                lead={selectedLead}
                                onUpdate={handleUpdateLead}
                                onDelete={handleDeleteLead}
                            />
                        ) : activeConversation ? (
                            <div className="space-y-5">
                                {/* Contact Header */}
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#16324f] text-sm font-black text-white dark:bg-slate-700">
                                            {(activeConversation.first_name || activeConversation.phone).slice(0, 2).toUpperCase()}
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                                {activeConversation.first_name || "WhatsApp User"}
                                            </h3>
                                            <p className="text-xs text-slate-500">{activeConversation.phone}</p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab("BROADCAST")}
                                        className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        Send Template
                                    </button>
                                </div>

                                {/* Status Stepper */}
                                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                                    <div className="mb-2 flex items-center justify-between">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                            Thread Status
                                        </span>
                                        {replyWindowInfo.hasInbound ? (
                                            replyWindowInfo.isOpen ? (
                                                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                                    24h Window Open ({Math.floor(replyWindowInfo.hoursLeft)}h left)
                                                </span>
                                            ) : (
                                                <span className="text-[11px] font-bold text-red-600 dark:text-red-400">
                                                    Window Expired
                                                </span>
                                            )
                                        ) : (
                                            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                                Outbound Only
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="flex-1 rounded-full bg-emerald-500 py-1 text-center text-[10px] font-bold text-white">
                                            Active
                                        </span>
                                        <span className={`flex-1 rounded-full py-1 text-center text-[10px] font-bold ${
                                            activeConversation.last_direction === "INBOUND"
                                                ? "bg-amber-500 text-white"
                                                : "bg-stone-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                                        }`}>
                                            Awaiting Reply
                                        </span>
                                        <span className="flex-1 rounded-full bg-stone-200 py-1 text-center text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                            Resolved
                                        </span>
                                    </div>
                                </div>

                                {/* Contact Details Grid */}
                                <div className="rounded-xl border border-stone-200 p-4 dark:border-slate-800">
                                    <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                                        Contact Details
                                    </h4>
                                    <div className="grid grid-cols-2 gap-3 text-xs">
                                        <div>
                                            <p className="text-[11px] text-slate-400">Full Name</p>
                                            <p className="font-semibold text-slate-900 dark:text-white">
                                                {activeConversation.first_name || "WhatsApp User"}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-slate-400">Phone / WhatsApp</p>
                                            <p className="font-semibold text-slate-900 dark:text-white">
                                                {activeConversation.phone}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-slate-400">Messages</p>
                                            <p className="font-semibold text-slate-900 dark:text-white">
                                                {(activeConversation.messages || []).length} total
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-slate-400">Last Activity</p>
                                            <p className="font-semibold text-slate-900 dark:text-white">
                                                {new Date(activeConversation.updated_at || Date.now()).toLocaleDateString()}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Latest Message Summary */}
                                <div className="rounded-xl border border-stone-200 p-4 dark:border-slate-800">
                                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                                        Latest Inbound / Note
                                    </h4>
                                    <p className="rounded-lg bg-stone-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                                        {activeConversation.last_message || "No recent message content."}
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="flex h-full items-center justify-center text-xs text-slate-400">
                                Select a conversation from the queue to inspect contact details.
                            </div>
                        )}
                    </div>

                    {/* ── RIGHT PANE: Live Conversation & Composer ─────────────── */}
                    <div className="flex flex-1 flex-col bg-[#efeae2]/35 dark:bg-slate-950/40 lg:w-[420px] lg:flex-none xl:w-[440px]">
                        {selectedLead ? (
                            <>
                                <div className="flex shrink-0 items-center justify-between border-b border-stone-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                                    <div className="flex items-center gap-2.5">
                                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                                            {selectedLead.company_name.slice(0, 2).toUpperCase()}
                                        </div>
                                        <div>
                                            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                                                {selectedLead.contact_name}
                                            </h4>
                                            <p className="text-[10px] text-slate-500">
                                                {selectedLead.company_name}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="rounded-md bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                        {selectedLead.stage}
                                    </span>
                                </div>

                                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                                    {(leadOutreachLog[selectedLead.id] || []).length === 0 ? (
                                        <div className="flex h-full flex-col items-center justify-center text-center">
                                            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                                Direct Outreach to {selectedLead.contact_name}
                                            </p>
                                            <p className="mt-1 text-[11px] text-slate-400">
                                                Send a WhatsApp message or Email below using their saved contact details.
                                            </p>
                                        </div>
                                    ) : (
                                        (leadOutreachLog[selectedLead.id] || []).map((item) => (
                                            <div key={item.id} className="flex flex-col items-end">
                                                <div className="max-w-[85%] rounded-2xl rounded-tr-xs bg-indigo-600 p-3 text-xs text-white shadow-xs">
                                                    <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                                                        <span>{item.channel}</span>
                                                        {item.subject && <span>· {item.subject}</span>}
                                                    </div>
                                                    <p className="whitespace-pre-wrap leading-relaxed">{item.message}</p>
                                                    <div className="mt-1 text-right text-[9px] text-indigo-200">
                                                        {new Date(item.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                                    </div>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>

                                <div className="shrink-0 space-y-2 border-t border-stone-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                                    <div className="flex items-center justify-between text-[11px]">
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-slate-400">Via</span>
                                            <select
                                                value={leadChannel}
                                                onChange={(e) => setLeadChannel(e.target.value as "WHATSAPP" | "EMAIL")}
                                                className="rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-bold text-slate-800 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                                            >
                                                <option value="WHATSAPP">WhatsApp ({selectedLead.phone || "No phone"})</option>
                                                <option value="EMAIL">Email ({selectedLead.email || "No email"})</option>
                                            </select>
                                        </div>
                                        <span className="text-slate-400">Enter to send</span>
                                    </div>
                                    {leadChannel === "EMAIL" && (
                                        <input
                                            type="text"
                                            value={leadEmailSubject}
                                            onChange={(e) => setLeadEmailSubject(e.target.value)}
                                            placeholder="Email subject..."
                                            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-slate-900 focus:outline-hidden dark:border-slate-800 dark:bg-slate-800 dark:text-white"
                                        />
                                    )}
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={leadMessage}
                                            onChange={(e) => setLeadMessage(e.target.value)}
                                            onKeyDown={(e) => e.key === "Enter" && handleSendLeadMessage()}
                                            placeholder={`Message ${selectedLead.contact_name} via ${leadChannel === "EMAIL" ? "Email" : "WhatsApp"}...`}
                                            className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs text-slate-900 focus:outline-hidden dark:border-slate-800 dark:bg-slate-800 dark:text-white"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleSendLeadMessage}
                                            disabled={sendingLeadMessage || !leadMessage.trim()}
                                            className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
                                        >
                                            {sendingLeadMessage ? "..." : "Send"}
                                        </button>
                                    </div>
                                </div>
                            </>
                        ) : activeConversation ? (
                            <>
                                {/* Chat Header */}
                                <div className="flex shrink-0 items-center justify-between border-b border-stone-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                                    <div className="flex items-center gap-2.5">
                                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white">
                                            {(activeConversation.first_name || activeConversation.phone).slice(0, 2).toUpperCase()}
                                        </div>
                                        <div>
                                            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                                                {activeConversation.first_name || "WhatsApp User"}
                                            </h4>
                                            <p className="text-[10px] text-slate-500">{activeConversation.phone}</p>
                                        </div>
                                    </div>
                                    {replyWindowInfo.hasInbound ? (
                                        replyWindowInfo.isOpen ? (
                                            <span className="flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                                {Math.floor(replyWindowInfo.hoursLeft)}h {Math.round((replyWindowInfo.hoursLeft % 1) * 60)}m open
                                            </span>
                                        ) : (
                                            <span className="flex items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-[10px] font-bold text-red-600 dark:bg-red-950 dark:text-red-300">
                                                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                                                Expired
                                            </span>
                                        )
                                    ) : (
                                        <span className="flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                            No inbound yet
                                        </span>
                                    )}
                                </div>

                                {/* Scrollable Message Bubbles */}
                                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                                    {(activeConversation.messages || []).map((msg: any) => {
                                        const isInbound = msg.direction === "INBOUND";
                                        return (
                                            <div
                                                key={msg.id}
                                                className={`flex flex-col ${isInbound ? "items-start" : "items-end"}`}
                                            >
                                                <div
                                                    className={`max-w-[82%] rounded-2xl p-3 text-xs shadow-xs ${
                                                        isInbound
                                                            ? "rounded-tl-xs bg-white text-slate-900 dark:bg-slate-800 dark:text-white"
                                                            : "rounded-tr-xs bg-[#075e54] text-white dark:bg-emerald-900"
                                                    }`}
                                                >
                                                    <p className="whitespace-pre-wrap leading-relaxed">{msg.message_text}</p>
                                                    <div className="mt-1 flex items-center justify-end gap-1.5 text-[9px] opacity-75">
                                                        <span>{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                        {!isInbound && <DeliveryStatusBadge status={msg.status} />}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Pinned Bottom Composer */}
                                {replyWindowInfo.hasInbound && !replyWindowInfo.isOpen ? (
                                    <div className="flex shrink-0 items-center justify-between gap-2 border-t border-stone-200 bg-red-50 p-3 dark:border-slate-800 dark:bg-red-950/30">
                                        <p className="text-[11px] font-medium text-red-600 dark:text-red-300">
                                            ⚠ 24h window closed. Use a template broadcast.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab("BROADCAST")}
                                            className="shrink-0 rounded-xl bg-[#16324f] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1e4a72]"
                                        >
                                            Open Broadcast
                                        </button>
                                    </div>
                                ) : (
                                    <div className="shrink-0 border-t border-stone-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                                        <div className="mb-2 flex items-center justify-between text-[11px]">
                                            <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                                Via WhatsApp
                                            </span>
                                            <span className="text-slate-400">Press Enter to send</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                value={replyText}
                                                onChange={(e) => setReplyText(e.target.value)}
                                                onKeyDown={(e) => e.key === "Enter" && handleSendLiveReply()}
                                                placeholder="Type your WhatsApp reply..."
                                                className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs text-slate-900 focus:outline-hidden dark:border-slate-800 dark:bg-slate-800 dark:text-white"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleSendLiveReply}
                                                disabled={sendingReply || !replyText.trim()}
                                                className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                            >
                                                {sendingReply ? "..." : "Send"}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="flex h-full items-center justify-center text-xs text-slate-400">
                                Select a conversation to view chat history.
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ── TAB 3: CAMPAIGN HISTORY ────────────────────────────────────── */}
            {activeTab === "HISTORY" && (
                <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Broadcast Campaign Log</h3>

                    {campaignHistory.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                            No past broadcast campaigns found.
                        </div>
                    ) : (
                        <div className="divide-y divide-stone-100 dark:divide-slate-800">
                            {paginatedCampaignHistory.map((item) => (
                                <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                                    <div>
                                        <p className="font-bold text-slate-900 dark:text-white">
                                            {item.email_subject || item.whatsapp_heading || "Broadcast Campaign"}
                                        </p>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            Audience: <strong>{item.audience}</strong> • Channel: <strong>{item.channel}</strong> • {new Date(item.created_at).toLocaleString()}
                                        </p>
                                    </div>
                                    <Badge label={`Sent: ${item.total_recipients || 0}`} variant="green" />
                                </div>
                            ))}

                            {totalCampaignPages > 1 && (
                                <div className="pt-4">
                                    <Pagination
                                        currentPage={campaignPage}
                                        totalPages={totalCampaignPages}
                                        totalItems={campaignHistory.length}
                                        itemsPerPage={campaignLimit}
                                        onPageChange={(p) => setCampaignPage(p)}
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Recipient List Modal */}
            {previewModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
                    <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4">
                        <div className="flex items-center justify-between border-b border-stone-100 pb-3 dark:border-slate-800">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                                Recipient Segment List ({selectedAudienceMeta.label})
                            </h4>
                            <button onClick={() => setPreviewModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
                        </div>
                        <div className="max-h-64 overflow-y-auto space-y-2">
                            {previewRecipients.map((r, i) => (
                                <div key={i} className="flex items-center justify-between rounded-lg bg-stone-50 p-2.5 text-xs dark:bg-slate-800">
                                    <div>
                                        <p className="font-bold text-slate-900 dark:text-white">{r.first_name}</p>
                                        <p className="text-[11px] text-slate-500">{r.email}</p>
                                    </div>
                                    {r.phone && <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{r.phone}</span>}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            <NewLeadModal
                open={newLeadOpen}
                onClose={() => setNewLeadOpen(false)}
                onCreated={(lead) => {
                    setLeads((prev) => [lead, ...prev]);
                    setSelectedLeadId(lead.id);
                    setActiveTab("INBOX");
                    toast.success(`Added ${lead.company_name} to Employer Leads`);
                }}
            />
        </div>
    );
}
