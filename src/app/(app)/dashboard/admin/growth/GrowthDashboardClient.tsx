"use client";

import { useEffect, useState } from "react";
import {
  Sparkles,
  Calendar,
  Building2,
  TrendingUp,
  Copy,
  Check,
  RefreshCw,
  Palette,
  Clock,
  FileText,
  AlertCircle,
  Edit3,
  RotateCcw,
  Languages,
  Save,
  X,
  Briefcase,
  Download,
  Share2
} from "lucide-react";
import { PageHeader, StatCard, Tabs, Badge, EmptyState } from "@/components/dashboard/ui";

interface DomainFrequency {
  domainId: string | null;
  domainName: string;
  jobCount: number;
  sampleTitles: string[];
}

interface InDemandJobTitle {
  title: string;
  count: number;
  domainName: string;
}

interface MarketIntelligenceSummary {
  periodDays: number;
  totalActiveJobs: number;
  topDomains: DomainFrequency[];
  topJobTitles: InDemandJobTitle[];
  newJobsInPeriod: number;
  verifiedEmployersCount: number;
  totalApplicationsInPeriod: number;
}

interface ComparisonMetricItem {
  label: string;
  value: string;
}

interface ComparisonCreativeSpec {
  archetype: "WHITEBOARD" | "BEFORE_NOW" | "METAPHOR" | "CHECKLIST" | "INBOX_VS_DASHBOARD";
  headline: string;
  subheadline?: string;
  targetAudience: "SEEKERS" | "EMPLOYERS";
  leftSide: {
    label: string;
    badgeColor: "rose" | "stone";
    items: (string | ComparisonMetricItem)[];
  };
  rightSide: {
    label: string;
    badgeColor: "emerald" | "blue";
    items: (string | ComparisonMetricItem)[];
  };
  visualPromptOrDesignNotes: string;
  suggestedAspectRatio?: "1:1" | "4:5" | "16:9";
}

interface Suggestion {
  id: string;
  target_account: "COMPANY" | "FOUNDER";
  target_channel: string;
  content_pillar: string;
  scheduled_day: string;
  scheduled_time: string;
  timezone: string;
  opening_hook: string;
  coreMessage?: string;
  proposed_caption: string;
  creative_brief: string;
  evidence_data?: {
    targetAudience?: "SEEKERS" | "EMPLOYERS";
    comparisonCreative?: ComparisonCreativeSpec;
    topDomains?: any[];
    totalActiveJobs?: number;
  };
  hashtags: string[];
  call_to_action: string;
  status: "SUGGESTED" | "APPROVED" | "DISMISSED" | "POSTED";
  created_at: string;
} 

export default function GrowthDashboardClient() {
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [latestRun, setLatestRun] = useState<any>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [market, setMarket] = useState<MarketIntelligenceSummary | null>(null);
  const [activeTab, setActiveTab] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ACTIVE");
  const [languageMode, setLanguageMode] = useState<"ENGLISH" | "BILINGUAL">("ENGLISH");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedBriefId, setCopiedBriefId] = useState<string | null>(null);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [copiedPackId, setCopiedPackId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // In-place edit state: suggestionId -> editing caption
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCaption, setEditCaption] = useState<string>("");
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  // Single post regeneration modal state
  const [regenModalId, setRegenModalId] = useState<string | null>(null);
  const [regenInstruction, setRegenInstruction] = useState<string>("");
  const [regeneratingSingle, setRegeneratingSingle] = useState<boolean>(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/growth");
      if (!res.ok) throw new Error("Failed to load growth data");
      const data = await res.json();
      setLatestRun(data.latestRun);
      setSuggestions(data.suggestions || []);
      setMarket(data.marketIntelligence);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleGeneratePlan = async () => {
    try {
      setGenerating(true);
      setError(null);
      const res = await fetch("/api/admin/growth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ languageMode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");
      await fetchData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleExportWeeklyCaptions = () => {
    if (suggestions.length === 0) return;
    const content = suggestions
      .map((s) => {
        const tags = (s.hashtags || []).map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ");
        return [
          `=== ${s.scheduled_day.toUpperCase()} (${s.scheduled_time}) | ${s.target_channel} | ${s.evidence_data?.targetAudience || "GENERAL"} ===`,
          `Hook: ${s.opening_hook}`,
          "",
          s.proposed_caption,
          "",
          `CTA: ${s.call_to_action}`,
          tags ? `Hashtags: ${tags}` : "",
          "------------------------------------------------------------",
        ]
          .filter((line) => line !== undefined)
          .join("\n");
      })
      .join("\n\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aganyu-weekly-captions-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyForFigma = async (post: Suggestion) => {
    const c = post.evidence_data?.comparisonCreative;
    const formatItems = (items: any[] = []) =>
      items
        .map((item) =>
          typeof item === "string" ? `• ${item}` : `• ${item.label}: ${item.value}`
        )
        .join("\n");

    const text = [
      `HEADLINE: ${c?.headline || post.opening_hook}`,
      c?.subheadline ? `SUBHEADLINE: ${c.subheadline}` : null,
      `ASPECT RATIO: ${c?.suggestedAspectRatio || "1:1"} | ARCHETYPE: ${c?.archetype || "SPLIT"}`,
      "",
      `[LEFT: ${c?.leftSide?.label || "Normal Job Boards"}]`,
      formatItems(c?.leftSide?.items),
      "",
      `[RIGHT: ${c?.rightSide?.label || "Aganyu Platform"}]`,
      formatItems(c?.rightSide?.items),
      "",
      c?.visualPromptOrDesignNotes ? `DESIGN NOTES: ${c.visualPromptOrDesignNotes}` : null,
      "",
      `--- CAPTION (${post.target_channel}) ---`,
      post.proposed_caption,
      `CTA: ${post.call_to_action}`,
      (post.hashtags || []).length
        ? `HASHTAGS: ${post.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}`
        : null,
    ]
      .filter((line) => line !== null)
      .join("\n");

    await navigator.clipboard.writeText(text);
    setCopiedBriefId(post.id);
    setTimeout(() => setCopiedBriefId(null), 2000);
  };

  const handleStatusUpdate = async (id: string, status: "POSTED" | "DISMISSED" | "APPROVED") => {
    try {
      const res = await fetch(`/api/admin/growth/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed to update status");
      setSuggestions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, status } : s))
      );
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleSaveEdit = async (id: string) => {
    try {
      setSavingEdit(true);
      const res = await fetch(`/api/admin/growth/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposed_caption: editCaption }),
      });
      if (!res.ok) throw new Error("Failed to save changes");
      setSuggestions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, proposed_caption: editCaption } : s))
      );
      setEditingId(null);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSingleRegenerate = async (id: string) => {
    try {
      setRegeneratingSingle(true);
      const res = await fetch(`/api/admin/growth/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customInstruction: regenInstruction,
          languageMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to regenerate post");

      setSuggestions((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                opening_hook: data.slot.openingHook,
                core_message: data.slot.coreMessage,
                proposed_caption: data.slot.proposedCaption,
                creative_brief: data.slot.creativeBrief,
                call_to_action: data.slot.callToAction,
                hashtags: data.slot.hashtags,
                evidence_data: {
                  ...(s.evidence_data || {}),
                  targetAudience: data.slot.targetAudience,
                  comparisonCreative: data.slot.comparisonCreative,
                },
              }
            : s
        )
      );
      setRegenModalId(null);
      setRegenInstruction("");
    } catch (err: any) {
      alert(err.message);
    } finally {
      setRegeneratingSingle(false);
    }
  };

  const copyToClipboard = (text: string, id: string, type: "text" | "brief" | "prompt" | "pack" = "text") => {
    navigator.clipboard.writeText(text);
    if (type === "brief") {
      setCopiedBriefId(id);
      setTimeout(() => setCopiedBriefId(null), 2000);
    } else if (type === "prompt") {
      setCopiedPromptId(id);
      setTimeout(() => setCopiedPromptId(null), 2000);
    } else if (type === "pack") {
      setCopiedPackId(id);
      setTimeout(() => setCopiedPackId(null), 2000);
    } else {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const handleCopyPostPack = (post: Suggestion) => {
    const audienceTag = getAudience(post) === "EMPLOYERS" ? "For Employers & Hiring Managers in Malawi:" : "For Career Growth & Job Seekers in Malawi:";
    const headline = post.opening_hook;
    const body = post.proposed_caption;
    const hashtags = post.hashtags?.length > 0 ? `\n\n${post.hashtags.join(" ")}` : "";
    const cta = post.call_to_action ? `\n\n👉 ${post.call_to_action}` : "";

    const pack = `${headline}\n\n${audienceTag}\n\n${body}${cta}${hashtags}\n\n#Aganyu #Malawi`;
    copyToClipboard(pack, post.id, "pack");
  };

  const handleDownloadCardImage = async (post: Suggestion) => {
    const audience = getAudience(post);
    const creative = post.evidence_data?.comparisonCreative || {
      headline: post.opening_hook || "Normal Job Boards vs Aganyu",
      leftSide: {
        label: "Normal Job Boards",
        badgeColor: "rose" as const,
        items: audience === "EMPLOYERS" 
          ? ["Unvetted PDF flood", "3-5 weeks waiting", "Manual CV filtering", "Zero qualification checks"]
          : ["One CV sent to 50 jobs", "Resume black holes", "Ghosted by employers", "Generic unverified roles"]
      },
      rightSide: {
        label: "Aganyu System",
        badgeColor: "emerald" as const,
        items: audience === "EMPLOYERS"
          ? ["Verified candidate shortlists", "24-48 hours matching", "Automated criteria filtering", "Direct talent interview"]
          : ["Targeted skill matching", "Verified profile discovery", "Instant job alerts", "Direct employer reach"]
      }
    };

    try {
      setDownloadingId(post.id);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const size = 1080;
      canvas.width = size;
      canvas.height = size;

      // 1. Background gradient (Clean SaaS Navy to Dark Slate)
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, "#0b192c");
      grad.addColorStop(1, "#16324f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // 2. Subtle top bar / brand pill
      ctx.beginPath();
      ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
      ctx.roundRect(80, 70, 920, 60, 16);
      ctx.fill();

      ctx.fillStyle = "#38bdf8";
      ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText("AGANYU PLATFORM", 110, 108);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 18px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(getAudience(post) === "EMPLOYERS" ? "RECRUITMENT INTELLIGENCE" : "CAREER OPPORTUNITY INTELLIGENCE", 970, 108);
      ctx.textAlign = "left";

      // 3. Bold Headline
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 42px -apple-system, BlinkMacSystemFont, sans-serif";
      const headline = creative.headline || "Normal Job Boards vs Aganyu";
      ctx.fillText(headline, 80, 200, 920);

      // 4. Split Container Box
      const boxY = 260;
      const boxW = 440;
      const boxH = 680;

      // LEFT BOX: The Old Way (Rose/Red)
      ctx.beginPath();
      ctx.fillStyle = "rgba(244, 63, 94, 0.08)";
      ctx.strokeStyle = "rgba(244, 63, 94, 0.35)";
      ctx.lineWidth = 3;
      ctx.roundRect(80, boxY, boxW, boxH, 24);
      ctx.fill();
      ctx.stroke();

      // Left Pill
      ctx.beginPath();
      ctx.fillStyle = "#f43f5e";
      ctx.roundRect(110, boxY + 30, 240, 46, 12);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(creative.leftSide?.label || "Normal Job Boards", 130, boxY + 60, 200);

      // Left Items
      let curY = boxY + 120;
      const leftItems = creative.leftSide?.items || [];
      leftItems.slice(0, 4).forEach((item: any) => {
        if (typeof item === "string") {
          ctx.fillStyle = "#fda4af";
          ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText("✕", 115, curY);
          ctx.fillStyle = "#e2e8f0";
          ctx.font = "500 22px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText(item, 150, curY, boxW - 80);
          curY += 75;
        } else {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "bold 18px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText((item.label || "").toUpperCase(), 115, curY);
          ctx.fillStyle = "#f87171";
          ctx.font = "700 28px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText(item.value || "", 115, curY + 35, boxW - 80);
          curY += 95;
        }
      });

      // RIGHT BOX: Aganyu Platform (Emerald/Green)
      ctx.beginPath();
      ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
      ctx.strokeStyle = "rgba(16, 185, 129, 0.4)";
      ctx.lineWidth = 3;
      ctx.roundRect(560, boxY, boxW, boxH, 24);
      ctx.fill();
      ctx.stroke();

      // Right Pill
      ctx.beginPath();
      ctx.fillStyle = "#10b981";
      ctx.roundRect(590, boxY + 30, 240, 46, 12);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(creative.rightSide?.label || "Aganyu Platform", 610, boxY + 60, 200);

      // Right Items
      curY = boxY + 120;
      const rightItems = creative.rightSide?.items || [];
      rightItems.slice(0, 4).forEach((item: any) => {
        if (typeof item === "string") {
          ctx.fillStyle = "#34d399";
          ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText("✓", 595, curY);
          ctx.fillStyle = "#ffffff";
          ctx.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText(item, 630, curY, boxW - 80);
          curY += 75;
        } else {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "bold 18px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText((item.label || "").toUpperCase(), 595, curY);
          ctx.fillStyle = "#34d399";
          ctx.font = "700 28px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText(item.value || "", 595, curY + 35, boxW - 80);
          curY += 95;
        }
      });

      // 5. Bottom Brand Footnote
      ctx.fillStyle = "#64748b";
      ctx.font = "600 20px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText("www.aganyu.com  •  Transforming Hiring in Malawi", 80, 990);

      // Convert to blob & trigger download
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const day = post.scheduled_day?.toLowerCase() || "post";
        a.download = `aganyu-comparison-${day}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, "image/png");
    } catch (e) {
      console.error("Image generation failed:", e);
    } finally {
      setTimeout(() => setDownloadingId(null), 1000);
    }
  };

  // Helper to determine audience
  const getAudience = (post: Suggestion): "SEEKERS" | "EMPLOYERS" => {
    if (post.evidence_data?.targetAudience) {
      return post.evidence_data.targetAudience;
    }
    const pillar = post.content_pillar?.toLowerCase() || "";
    if (pillar.includes("employer") || pillar.includes("hire") || pillar.includes("recruitment")) {
      return "EMPLOYERS";
    }
    return "SEEKERS";
  };

  const filteredSuggestions = suggestions.filter((s) => {
    const matchesAudience = activeTab === "ALL" || getAudience(s) === activeTab;
    const matchesStatus =
      statusFilter === "ACTIVE" ? s.status !== "DISMISSED" : s.status === statusFilter;
    return matchesAudience && matchesStatus;
  });

  const seekersCount = suggestions.filter((s) => getAudience(s) === "SEEKERS").length;
  const employersCount = suggestions.filter((s) => getAudience(s) === "EMPLOYERS").length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Growth & Content Intelligence"
        subtitle="Weekly campaign planner for Aganyu Socials: Normal Job Boards vs Aganyu Comparisons for Seekers & Employers"
        action={{
          label: generating ? "Generating Creative Plan..." : "Generate New Weekly Plan",
          onClick: handleGeneratePlan,
          icon: Sparkles,
          disabled: generating,
        }}
      />

      {error && (
        <div className="flex items-center gap-3 p-4 rounded-2xl border border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/20 text-sm">
          <AlertCircle size={18} className="text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Stat Cards */}
      {market && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Active Platform Roles"
            value={market.totalActiveJobs}
            icon={Briefcase}
            iconBg="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
            iconColor="text-blue-700 dark:text-blue-400"
          />
          <StatCard
            label="New Roles (Past 30 Days)"
            value={market.newJobsInPeriod}
            icon={TrendingUp}
            iconBg="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
            iconColor="text-emerald-700 dark:text-emerald-400"
          />
          <StatCard
            label="Verified Employers"
            value={market.verifiedEmployersCount}
            icon={Building2}
            iconBg="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
            iconColor="text-amber-700 dark:text-amber-400"
          />
          <StatCard
            label="Applications Tracked"
            value={market.totalApplicationsInPeriod}
            icon={FileText}
            iconBg="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400"
            iconColor="text-indigo-700 dark:text-indigo-400"
          />
        </div>
      )}

      {/* Failed Run Banner */}
      {latestRun?.status === "FAILED" && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 dark:border-rose-900/50 dark:bg-rose-950/20 flex items-start gap-3.5">
          <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-900/40 flex items-center justify-center text-rose-700 dark:text-rose-300 shrink-0 mt-0.5">
            <AlertCircle size={16} />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Last Growth Run Failed
            </p>
            <p className="text-xs font-medium text-rose-700/90 dark:text-rose-300/90 leading-relaxed">
              {latestRun.error_message || "An unknown error occurred during generation."}
            </p>
          </div>
        </div>
      )}

      {/* Strategic Focus Banner */}
      {latestRun?.summary && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/50 dark:bg-blue-950/20 flex items-start gap-3.5">
          <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-[#16324f] dark:text-blue-300 shrink-0 mt-0.5">
            <Sparkles size={16} />
          </div>
          <div className="space-y-1 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#16324f] dark:text-blue-300">
                Weekly Creative Direction & Market Contrast
              </p>
              {latestRun.completed_at && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Generated {new Date(latestRun.completed_at).toLocaleString()}
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
              {latestRun.summary}
            </p>
          </div>
        </div>
      )}

      {/* Controls Bar: Audience Tabs & Language Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border border-stone-200 bg-white/80 dark:border-slate-800 dark:bg-slate-900/70">
        <Tabs
          tabs={[
            { id: "ALL", label: `All Comparisons (${suggestions.length})` },
            { id: "SEEKERS", label: `Job Seekers (${seekersCount})` },
            { id: "EMPLOYERS", label: `Employers & Hiring (${employersCount})` },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        />

        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by post status"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="ACTIVE">Active (Hide Dismissed)</option>
            <option value="SUGGESTED">Suggested</option>
            <option value="APPROVED">Approved</option>
            <option value="POSTED">Posted</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
          {suggestions.length > 0 && (
            <button
              onClick={handleExportWeeklyCaptions}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-700/70 transition-colors"
              title="Download all weekly captions, CTAs, and hashtags as a single .txt file"
            >
              <Download size={13} />
              <span>Export Captions (.txt)</span>
            </button>
          )}
          {/* Language Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700">
            <Languages size={13} className="ml-1.5 text-slate-400" />
            <button
              onClick={() => setLanguageMode("ENGLISH")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all ${
                languageMode === "ENGLISH"
                  ? "bg-white dark:bg-slate-700 text-[#16324f] dark:text-white shadow-sm"
                  : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-300"
              }`}
            >
              English
            </button>
            <button
              onClick={() => setLanguageMode("BILINGUAL")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all ${
                languageMode === "BILINGUAL"
                  ? "bg-white dark:bg-slate-700 text-[#16324f] dark:text-white shadow-sm"
                  : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-300"
              }`}
              title="English with authentic Malawian Chichewa phrases"
            >
              Bilingual (Chichewa)
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-400 font-medium">
            <Clock size={13} />
            <span>Sundays @ Africa/Blantyre</span>
          </div>
        </div>
      </div>

      {/* Main Content Calendar Stream */}
      {loading ? (
        <div className="py-24 text-center space-y-3 rounded-2xl border border-stone-200 bg-white/80 dark:border-slate-800 dark:bg-slate-900/70">
          <RefreshCw size={28} className="animate-spin mx-auto text-[#16324f] dark:text-slate-400" />
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Loading weekly comparison creatives...</p>
        </div>
      ) : filteredSuggestions.length === 0 ? (
        <EmptyState
          icon={Calendar}
          title="No Editorial Posts Scheduled"
          description="Click 'Generate New Weekly Plan' above to build this week's comparison designs comparing Normal Job Boards with Aganyu."
          action={{
            label: "Generate First Plan",
            onClick: handleGeneratePlan,
            disabled: generating,
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredSuggestions.map((post) => {
            const audience = getAudience(post);
            const creative = post.evidence_data?.comparisonCreative;

            return (
              <div
                key={post.id}
                className={`rounded-2xl border bg-white/95 p-5 dark:bg-slate-900/90 transition-all flex flex-col justify-between ${
                  post.status === "POSTED"
                    ? "border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/10"
                    : post.status === "DISMISSED"
                    ? "border-stone-200 dark:border-slate-800 opacity-60"
                    : "border-stone-200 dark:border-slate-800 hover:shadow-md"
                }`}
              >
                <div>
                  {/* Card Header: Slot, Audience Badge, Archetype Tag */}
                  <div className="flex items-center justify-between flex-wrap gap-2 pb-3.5 border-b border-stone-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#16324f] text-white dark:bg-slate-100 dark:text-slate-900">
                        {post.scheduled_day} {post.scheduled_time}
                      </span>
                      <Badge
                        variant={audience === "EMPLOYERS" ? "green" : "blue"}
                        className="text-[11px] font-semibold"
                      >
                        {audience === "EMPLOYERS" ? "For Employers" : "For Job Seekers"}
                      </Badge>
                      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                        {post.target_channel}
                      </span>
                    </div>

                    {creative?.archetype && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 dark:bg-slate-800 dark:text-slate-300 font-bold uppercase tracking-wider">
                        {creative.archetype.replace("_", " ")}
                      </span>
                    )}
                  </div>

                  {/* Attention Hook */}
                  <div className="mt-3.5 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Social Attention Hook</span>
                    <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      &ldquo;{post.opening_hook}&rdquo;
                    </p>
                  </div>

                  {/* LIVE VISUAL PREVIEW WIDGET: Normal Job Boards vs Aganyu */}
                  {creative ? (
                    <div className="mt-4 rounded-xl border border-stone-200 dark:border-slate-800 overflow-hidden shadow-xs bg-stone-50/50 dark:bg-slate-950/40">
                      <div className="px-3.5 py-2.5 border-b border-stone-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Palette size={13} className="text-[#16324f] dark:text-blue-400" />
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-[280px]">
                            {creative.headline || "Normal Job Boards vs Aganyu"}
                          </span>
                        </div>
                        <button
                          onClick={() => handleCopyForFigma(post)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold uppercase bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 transition-colors"
                          title="Copy headline, left/right bullets, design notes, and caption for Figma"
                        >
                          {copiedBriefId === post.id ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                          <span>{copiedBriefId === post.id ? "Copied for Figma" : "Copy for Figma"}</span>
                        </button>
                      </div>

                      {/* Whiteboard / Split Comparison Layout */}
                      <div className="p-3.5 grid grid-cols-2 gap-3 divide-x divide-stone-200 dark:divide-slate-800">
                        {/* LEFT: Normal Job Boards (Pain) */}
                        <div className="space-y-2 pr-1">
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900/40">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            <span>{creative.leftSide?.label || "Normal Job Boards"}</span>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            {creative.leftSide?.items?.map((item: any, i: number) => (
                              <div key={i} className="text-[11px] text-slate-600 dark:text-slate-300">
                                {typeof item === "string" ? (
                                  <div className="flex items-start gap-1">
                                    <span className="text-rose-500 font-bold shrink-0">✕</span>
                                    <span>{item}</span>
                                  </div>
                                ) : (
                                  <div>
                                    <div className="text-[10px] font-bold text-slate-400 uppercase">{item.label}</div>
                                    <div className="font-semibold text-rose-700 dark:text-rose-400">{item.value}</div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* RIGHT: Aganyu System (Advantage) */}
                        <div className="space-y-2 pl-3">
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>{creative.rightSide?.label || "Aganyu Platform"}</span>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            {creative.rightSide?.items?.map((item: any, i: number) => (
                              <div key={i} className="text-[11px] text-slate-700 dark:text-slate-200">
                                {typeof item === "string" ? (
                                  <div className="flex items-start gap-1">
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">✓</span>
                                    <span className="font-medium">{item}</span>
                                  </div>
                                ) : (
                                  <div>
                                    <div className="text-[10px] font-bold text-slate-400 uppercase">{item.label}</div>
                                    <div className="font-bold text-emerald-700 dark:text-emerald-400">{item.value}</div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Design spec & Download Image actions */}
                      <div className="px-3.5 py-2.5 bg-stone-100/70 dark:bg-slate-900/50 border-t border-stone-200 dark:border-slate-800 flex items-center justify-between text-xs flex-wrap gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 italic truncate max-w-[200px]">
                          {creative.visualPromptOrDesignNotes || post.creative_brief}
                        </span>
                        
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleDownloadCardImage(post)}
                            disabled={downloadingId === post.id}
                            className="px-2.5 py-1 rounded-lg bg-[#16324f] hover:bg-[#1f4268] text-white text-[11px] font-bold flex items-center gap-1.5 transition-all shadow-2xs dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                            title="Export this comparison card directly as a 1080x1080 PNG image"
                          >
                            <Download size={12} className={downloadingId === post.id ? "animate-bounce" : ""} />
                            <span>{downloadingId === post.id ? "Rendering..." : "Download Card (PNG)"}</span>
                          </button>

                          <button
                            onClick={() => copyToClipboard(creative.visualPromptOrDesignNotes || post.creative_brief, post.id, "prompt")}
                            className="text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:underline flex items-center gap-1"
                          >
                            {copiedPromptId === post.id ? (
                              <>
                                <Check size={11} className="text-emerald-600" />
                                <span className="text-emerald-600">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={11} />
                                <span>Canva Prompt</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Fallback standard creative brief if spec not present */
                    <div className="mt-3 rounded-xl border border-amber-200/90 bg-amber-50/50 p-3.5 dark:border-amber-900/40 dark:bg-amber-950/20 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-amber-800 dark:text-amber-300">
                        <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px]">
                          <Palette size={13} />
                          <span>Creative Design Brief</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleDownloadCardImage(post)}
                            disabled={downloadingId === post.id}
                            className="px-2.5 py-1 rounded-lg bg-[#16324f] hover:bg-[#1f4268] text-white text-[11px] font-bold flex items-center gap-1.5 transition-all shadow-2xs dark:bg-slate-100 dark:text-slate-900"
                            title="Export a branded social card image"
                          >
                            <Download size={12} className={downloadingId === post.id ? "animate-bounce" : ""} />
                            <span>{downloadingId === post.id ? "Rendering..." : "Download Card (PNG)"}</span>
                          </button>
                          <button
                            onClick={() => copyToClipboard(post.creative_brief, post.id, "brief")}
                            className="text-amber-800 dark:text-amber-300 hover:underline text-[11px] font-bold flex items-center gap-1"
                          >
                            {copiedBriefId === post.id ? (
                              <>
                                <Check size={11} className="text-emerald-600" />
                                <span className="text-emerald-600">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={11} />
                                <span>Copy Brief</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic">
                        {post.creative_brief}
                      </p>
                    </div>
                  )}

                  {/* Proposed Social Caption */}
                  <div className="mt-3.5 rounded-xl border border-stone-200 bg-stone-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-800/40 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                        Social Post Copy (Ready to Publish)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {editingId === post.id ? (
                          <>
                            <button
                              onClick={() => handleSaveEdit(post.id)}
                              disabled={savingEdit}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center gap-1 transition-all"
                            >
                              <Save size={12} />
                              <span>{savingEdit ? "Saving..." : "Save"}</span>
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            >
                              <X size={14} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => {
                                setEditingId(post.id);
                                setEditCaption(post.proposed_caption);
                              }}
                              className="px-2 py-1 rounded-lg text-slate-600 hover:bg-stone-200/60 dark:text-slate-300 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                              title="Edit copy directly"
                            >
                              <Edit3 size={12} />
                              <span>Edit</span>
                            </button>
                            <button
                              onClick={() => handleCopyPostPack(post)}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[#16324f] hover:bg-blue-100 dark:bg-blue-950/40 dark:border-blue-900/50 dark:text-blue-300 text-xs font-bold flex items-center gap-1 transition-all shadow-2xs"
                              title="Copy complete ready-to-post package: hook, caption, CTA, and hashtags"
                            >
                              {copiedPackId === post.id ? (
                                <>
                                  <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">Pack Copied!</span>
                                </>
                              ) : (
                                <>
                                  <Share2 size={12} />
                                  <span>Copy Post Pack</span>
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => copyToClipboard(post.proposed_caption, post.id, "text")}
                              className="px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-slate-700 hover:bg-stone-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 transition-all shadow-2xs"
                            >
                              {copiedId === post.id ? (
                                <>
                                  <Check size={12} className="text-emerald-600" />
                                  <span className="text-emerald-600 font-bold">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} />
                                  <span>Copy Text</span>
                                </>
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {editingId === post.id ? (
                      <textarea
                        value={editCaption}
                        onChange={(e) => setEditCaption(e.target.value)}
                        rows={6}
                        className="w-full text-xs font-sans leading-relaxed rounded-lg border border-stone-300 bg-white p-2.5 text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#16324f] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed max-h-48 overflow-y-auto pr-1">
                        {post.proposed_caption}
                      </p>
                    )}

                    {post.hashtags?.length > 0 && (
                      <div className="text-[11px] font-semibold text-[#16324f] dark:text-blue-400 pt-1">
                        {post.hashtags.join(" ")}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer: Status & Actions */}
                <div className="mt-4 pt-3.5 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-400 font-medium">Status:</span>
                    <span
                      className={`font-bold ${
                        post.status === "POSTED"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : post.status === "DISMISSED"
                          ? "text-slate-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {post.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setRegenModalId(post.id);
                        setRegenInstruction("");
                      }}
                      className="h-8 px-2.5 rounded-xl border border-stone-200 text-slate-700 hover:bg-stone-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      title="Regenerate this specific slot with a fresh comparison"
                    >
                      <RotateCcw size={12} />
                      <span>Regenerate</span>
                    </button>

                    {post.status !== "POSTED" && (
                      <button
                        onClick={() => handleStatusUpdate(post.id, "POSTED")}
                        className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
                      >
                        <Check size={13} strokeWidth={2.5} />
                        <span>Mark Posted</span>
                      </button>
                    )}

                    {post.status !== "DISMISSED" && (
                      <button
                        onClick={() => handleStatusUpdate(post.id, "DISMISSED")}
                        className="h-8 px-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-semibold transition-colors"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Single Post Regeneration Modal */}
      {regenModalId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-slate-800">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                <RotateCcw size={16} className="text-[#16324f] dark:text-blue-400" />
                <span>Regenerate Comparison Slot</span>
              </div>
              <button
                onClick={() => setRegenModalId(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Give optional custom instructions to tailor this comparison (e.g. &quot;Use Whiteboard format with Wait Time vs Outcome&quot;, &quot;Contrast WhatsApp group job listings vs Aganyu&quot;, or &quot;Focus on Accounting & Tech roles in Malawi&quot;).
            </p>

            <textarea
              value={regenInstruction}
              onChange={(e) => setRegenInstruction(e.target.value)}
              placeholder="e.g. Make it a whiteboard comparison with 3 quick metrics..."
              rows={3}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#16324f] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setRegenModalId(null)}
                className="h-9 px-4 rounded-xl border border-stone-200 text-xs font-semibold text-slate-600 hover:bg-stone-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSingleRegenerate(regenModalId)}
                disabled={regeneratingSingle}
                className="h-9 px-4 rounded-xl bg-[#16324f] text-xs font-bold text-white hover:opacity-90 dark:bg-slate-100 dark:text-slate-900 flex items-center gap-2"
              >
                {regeneratingSingle ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Regenerating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={13} />
                    <span>Regenerate Design</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
