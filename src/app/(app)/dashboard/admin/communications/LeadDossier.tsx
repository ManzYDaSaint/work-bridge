"use client";

import React, { useState } from "react";
import { Building2, CheckSquare, Globe, Mail, Phone, Square, Trash2 } from "lucide-react";

export type LeadStage = "NEW" | "CONTACTED" | "QUALIFIED" | "PROPOSAL" | "WON" | "LOST";
export type LeadPriority = "LOW" | "MEDIUM" | "HIGH";

export interface EmployerLead {
    id: string;
    company_name: string;
    contact_name: string;
    email: string | null;
    phone: string | null;
    website: string | null;
    stage: LeadStage;
    priority: LeadPriority;
    tags: string[];
    internal_notes: string;
    checklist: {
        verified?: boolean;
        pricing_sent?: boolean;
        demo_scheduled?: boolean;
    };
    created_at: string;
    updated_at: string;
}

const STAGES: { id: LeadStage; label: string }[] = [
    { id: "NEW", label: "New Lead" },
    { id: "CONTACTED", label: "Contacted" },
    { id: "QUALIFIED", label: "Qualified" },
    { id: "PROPOSAL", label: "Proposal" },
    { id: "WON", label: "Won" },
    { id: "LOST", label: "Lost" },
];

const CHECKLIST_ITEMS: { key: keyof EmployerLead["checklist"]; label: string }[] = [
    { key: "verified", label: "Business & Role Verified" },
    { key: "pricing_sent", label: "Pricing / Proposal Sent" },
    { key: "demo_scheduled", label: "Onboarding Call Scheduled" },
];

interface LeadDossierProps {
    lead: EmployerLead;
    onUpdate: (id: string, patch: Partial<EmployerLead>) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
}

export function LeadDossier({ lead, onUpdate, onDelete }: LeadDossierProps) {
    const [notesDraft, setNotesDraft] = useState(lead.internal_notes || "");
    const [savingNotes, setSavingNotes] = useState(false);

    // Sync notes draft when switching leads
    React.useEffect(() => {
        setNotesDraft(lead.internal_notes || "");
    }, [lead.id, lead.internal_notes]);

    const handleSaveNotes = async () => {
        setSavingNotes(true);
        try {
            await onUpdate(lead.id, { internal_notes: notesDraft });
        } finally {
            setSavingNotes(false);
        }
    };

    const toggleChecklist = (key: keyof EmployerLead["checklist"]) => {
        const next = { ...(lead.checklist || {}), [key]: !lead.checklist?.[key] };
        onUpdate(lead.id, { checklist: next });
    };

    const currentStageIdx = STAGES.findIndex((s) => s.id === lead.stage);

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-600 text-sm font-black text-white">
                        {lead.company_name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                {lead.company_name}
                            </h3>
                            <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    lead.priority === "HIGH"
                                        ? "bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-300"
                                        : lead.priority === "MEDIUM"
                                          ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                            >
                                {lead.priority}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500">Contact: {lead.contact_name}</p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => onDelete(lead.id)}
                    title="Delete lead"
                    className="rounded-xl border border-stone-200 p-2 text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:hover:bg-red-950/40"
                >
                    <Trash2 size={14} />
                </button>
            </div>

            {/* CRM Stage Stepper */}
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        CRM Pipeline Stage
                    </span>
                    <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        {STAGES.find((s) => s.id === lead.stage)?.label}
                    </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {STAGES.map((stage, idx) => {
                        const isActive = stage.id === lead.stage;
                        const isPast = lead.stage !== "LOST" && idx < currentStageIdx && stage.id !== "LOST";
                        return (
                            <button
                                key={stage.id}
                                type="button"
                                onClick={() => onUpdate(lead.id, { stage: stage.id })}
                                className={`rounded-lg py-1.5 text-[10px] font-bold transition-all ${
                                    isActive
                                        ? stage.id === "LOST"
                                            ? "bg-red-600 text-white"
                                            : "bg-indigo-600 text-white shadow-xs"
                                        : isPast
                                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                          : "bg-white text-slate-600 hover:bg-stone-100 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                            >
                                {stage.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Company & Contact Details */}
            <div className="rounded-xl border border-stone-200 p-4 dark:border-slate-800">
                <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Lead Details
                </h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="flex items-start gap-2">
                        <Building2 size={14} className="mt-0.5 shrink-0 text-slate-400" />
                        <div>
                            <p className="text-[11px] text-slate-400">Company</p>
                            <p className="font-semibold text-slate-900 dark:text-white">{lead.company_name}</p>
                        </div>
                    </div>
                    <div className="flex items-start gap-2">
                        <Globe size={14} className="mt-0.5 shrink-0 text-slate-400" />
                        <div>
                            <p className="text-[11px] text-slate-400">Website</p>
                            <p className="font-semibold text-slate-900 dark:text-white">{lead.website || "—"}</p>
                        </div>
                    </div>
                    <div className="flex items-start gap-2">
                        <Mail size={14} className="mt-0.5 shrink-0 text-slate-400" />
                        <div>
                            <p className="text-[11px] text-slate-400">Email</p>
                            <p className="font-semibold text-slate-900 dark:text-white">{lead.email || "—"}</p>
                        </div>
                    </div>
                    <div className="flex items-start gap-2">
                        <Phone size={14} className="mt-0.5 shrink-0 text-slate-400" />
                        <div>
                            <p className="text-[11px] text-slate-400">Phone / WhatsApp</p>
                            <p className="font-semibold text-slate-900 dark:text-white">{lead.phone || "—"}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Internal Notes */}
            <div className="rounded-xl border border-stone-200 p-4 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Internal Notes
                    </h4>
                    <button
                        type="button"
                        onClick={handleSaveNotes}
                        disabled={savingNotes || notesDraft === (lead.internal_notes || "")}
                        className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
                    >
                        {savingNotes ? "Saving..." : "Save Note"}
                    </button>
                </div>
                <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Add qualification notes, hiring needs, or follow-up reminders..."
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 p-2.5 text-xs text-slate-800 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                />
            </div>

            {/* CRM Onboarding Checklist */}
            <div className="rounded-xl border border-stone-200 p-4 dark:border-slate-800">
                <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                    CRM Checklist
                </h4>
                <div className="space-y-2">
                    {CHECKLIST_ITEMS.map((item) => {
                        const checked = Boolean(lead.checklist?.[item.key]);
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onClick={() => toggleChecklist(item.key)}
                                className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left text-xs transition-colors hover:bg-stone-50 dark:hover:bg-slate-800/50"
                            >
                                {checked ? (
                                    <CheckSquare size={15} className="shrink-0 text-indigo-600" />
                                ) : (
                                    <Square size={15} className="shrink-0 text-slate-400" />
                                )}
                                <span className={checked ? "font-semibold text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-300"}>
                                    {item.label}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
