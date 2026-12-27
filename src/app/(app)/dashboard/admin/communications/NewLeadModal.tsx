"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import type { EmployerLead, LeadPriority } from "./LeadDossier";

interface NewLeadModalProps {
    open: boolean;
    onClose: () => void;
    onCreated: (lead: EmployerLead) => void;
}

export function NewLeadModal({ open, onClose, onCreated }: NewLeadModalProps) {
    const [companyName, setCompanyName] = useState("");
    const [contactName, setContactName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [website, setWebsite] = useState("");
    const [priority, setPriority] = useState<LeadPriority>("MEDIUM");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!open) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSubmitting(true);
        try {
            const res = await fetch("/api/admin/leads", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    company_name: companyName,
                    contact_name: contactName,
                    email: email || null,
                    phone: phone || null,
                    website: website || null,
                    priority,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || "Failed to create lead");
                return;
            }
            onCreated(data.lead);
            setCompanyName("");
            setContactName("");
            setEmail("");
            setPhone("");
            setWebsite("");
            setPriority("MEDIUM");
            onClose();
        } catch {
            setError("Network error while creating lead");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                        New Employer CRM Lead
                    </h3>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-1 text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800"
                    >
                        <X size={16} />
                    </button>
                </div>

                {error && (
                    <div className="mb-3 rounded-xl bg-red-50 p-2.5 text-xs font-medium text-red-600 dark:bg-red-950/50 dark:text-red-300">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3 text-xs">
                    <div>
                        <label className="mb-1 block font-bold text-slate-600 dark:text-slate-300">
                            Company Name *
                        </label>
                        <input
                            required
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                            placeholder="e.g. Malawi Logistics Ltd"
                            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                    </div>

                    <div>
                        <label className="mb-1 block font-bold text-slate-600 dark:text-slate-300">
                            Contact Person *
                        </label>
                        <input
                            required
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            placeholder="e.g. Chisomo Banda"
                            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="mb-1 block font-bold text-slate-600 dark:text-slate-300">
                                Email
                            </label>
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="hr@company.com"
                                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block font-bold text-slate-600 dark:text-slate-300">
                                Phone / WhatsApp
                            </label>
                            <input
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                placeholder="+265..."
                                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="mb-1 block font-bold text-slate-600 dark:text-slate-300">
                                Website
                            </label>
                            <input
                                value={website}
                                onChange={(e) => setWebsite(e.target.value)}
                                placeholder="https://..."
                                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block font-bold text-slate-600 dark:text-slate-300">
                                Priority
                            </label>
                            <select
                                value={priority}
                                onChange={(e) => setPriority(e.target.value as LeadPriority)}
                                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-slate-900 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                                <option value="LOW">Low</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="HIGH">High</option>
                            </select>
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-xl border border-stone-200 px-4 py-2 font-bold text-slate-600 hover:bg-stone-50 dark:border-slate-700 dark:text-slate-300"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                            {submitting ? "Creating..." : "Create Lead"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
