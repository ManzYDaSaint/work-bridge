"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

const DISMISS_KEY = "aganyu_android_banner_dismissed";

export function AndroidAppBanner() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        try {
            const dismissed = window.localStorage.getItem(DISMISS_KEY) === "1";
            const isAndroid = /Android/i.test(window.navigator.userAgent);
            if (!dismissed && isAndroid) {
                setVisible(true);
            }
        } catch {
            // Ignore storage errors
        }
    }, []);

    const handleDismiss = () => {
        setVisible(false);
        try {
            window.localStorage.setItem(DISMISS_KEY, "1");
        } catch {
            // Ignore storage errors
        }
    };

    if (!visible) return null;

    return (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/80 px-4 py-3 text-slate-900 backdrop-blur-sm dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-slate-100">
            <div className="min-w-0 flex-1">
                <p className="text-xs font-bold leading-snug">
                    Get instant job alerts on the Aganyu app
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Safe &amp; official Android APK · Faster mobile experience
                </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
                <a
                    href="/api/app/download"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition-all hover:bg-emerald-700 active:scale-95"
                >
                    <Download size={13} />
                    Download
                </a>
                <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Dismiss banner"
                    className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-emerald-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-emerald-900/50 dark:hover:text-slate-200"
                >
                    <X size={15} />
                </button>
            </div>
        </div>
    );
}
