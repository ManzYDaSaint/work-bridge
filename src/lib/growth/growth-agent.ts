import { GoogleGenerativeAI } from "@google/generative-ai";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { getMarketIntelligence, MarketIntelligenceSummary } from "./market-intelligence";

export type CreativeArchetype = "WHITEBOARD" | "BEFORE_NOW" | "METAPHOR" | "CHECKLIST" | "INBOX_VS_DASHBOARD";

export interface ComparisonMetricItem {
  label: string;
  value: string;
}

export interface ComparisonCreativeSpec {
  archetype: CreativeArchetype;
  headline: string;
  subheadline?: string;
  targetAudience: "SEEKERS" | "EMPLOYERS";
  leftSide: {
    label: string; // e.g. "Normal Job Boards / The Old Way"
    badgeColor: "rose" | "stone";
    items: string[] | ComparisonMetricItem[];
  };
  rightSide: {
    label: string; // e.g. "Aganyu System / Modern Matching"
    badgeColor: "emerald" | "blue";
    items: string[] | ComparisonMetricItem[];
  };
  visualPromptOrDesignNotes: string; // Actionable instructions for Canva/Figma/DALL-E
  suggestedAspectRatio?: "1:1" | "4:5" | "16:9";
}

export interface GeneratedPostSlot {
  targetAccount: "COMPANY"; // Focused 100% on Company social pages
  targetAudience: "SEEKERS" | "EMPLOYERS";
  targetChannel: "LINKEDIN" | "FACEBOOK" | "GENERAL";
  scheduledDay: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
  scheduledTime: string; // e.g. "08:30"
  contentPillar: string;
  openingHook: string;
  coreMessage: string;
  proposedCaption: string;
  creativeBrief: string; // Text description
  comparisonCreative: ComparisonCreativeSpec; // Structured visual comparison data
  callToAction: string;
  hashtags: string[];
}

export interface GrowthAgentRunResult {
  runId: string;
  summary: string;
  marketIntelligence: MarketIntelligenceSummary;
  suggestions: GeneratedPostSlot[];
}

export type LanguageMode = "ENGLISH" | "BILINGUAL";

/**
 * Executes a Growth Agent content planning run:
 * 1. Collects deterministic hiring & domain frequency data.
 * 2. Uses Gemini to formulate high-converting comparison creatives (Normal Job Boards vs Aganyu).
 * 3. Rotates between Job Seekers and Employers across the full week.
 * 4. Saves the suggestions and visual comparison specifications to Supabase for admin review.
 */
export async function runGrowthAgentPlanner(
  runType: "WEEKLY" | "MANUAL" = "MANUAL",
  languageMode: LanguageMode = "ENGLISH"
): Promise<GrowthAgentRunResult> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("[GrowthAgent] Supabase admin client unavailable.");
  }

  // Record run initiation
  const { data: runRecord, error: runError } = await supabase
    .from("growth_agent_runs")
    .insert({
      run_type: runType,
      status: "RUNNING",
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (runError || !runRecord) {
    throw new Error(`[GrowthAgent] Failed to create run record: ${runError?.message}`);
  }

  const runId = runRecord.id;

  try {
    // 1. Gather deterministic market intelligence
    const market = await getMarketIntelligence(30);

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("[GrowthAgent] GEMINI_API_KEY is not set in environment.");
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-3.1-flash-lite",
      generationConfig: {
        responseMimeType: "application/json",
      },
    });

    const languageInstruction = languageMode === "BILINGUAL"
      ? "LANGUAGE STYLE: Use Bilingual communication (English with natural, relatable Chichewa idioms, greetings, and expressions where fitting, especially for Facebook and community-oriented posts)."
      : "LANGUAGE STYLE: Clear, articulate English with localized Malawian context (Blantyre, Lilongwe, Zomba, Mzuzu).";

    // Randomize archetype seeds for weekly variation
    const currentWeekNumber = Math.ceil(new Date().getDate() / 7);
    const focusDomainsStr = market.topDomains.slice(0, 4).map(d => `${d.domainName} (${d.jobCount} roles)`).join(", ");
    const focusRolesStr = market.topJobTitles.slice(0, 5).map(r => r.title).join(", ");

    // 2. Formulate Prompt with Real Data Constraints & Creative Archetypes
    const prompt = `
You are the Chief Creative Director and Growth Strategist for Aganyu (the premier employment marketplace and career matchmaking platform in Malawi).
Your mission is to generate the entire upcoming week's social media content calendar (Monday to Sunday) exclusively for the AGANYU OFFICIAL COMPANY SOCIAL CHANNELS (LinkedIn, Facebook, Instagram/X).

GOAL OF EVERY POST:
Every single post must compellingly demonstrate WHY JOB SEEKERS AND EMPLOYERS SHOULD CHOOSE AGANYU OVER NORMAL/TRADITIONAL JOB BOARDS.
Contrast the friction, wasted hours, and broken mechanics of "Normal Job Boards / Traditional Methods" (email inboxes flooded with 400 unvetted PDFs, newspaper cutouts, WhatsApp rumor chains, ATS black holes, applicant ghosting) with the efficiency, verification, and precision of "Aganyu System" (verified qualifications, pre-screened shortlists, automated matchmaking, 24-48h response).

${languageInstruction}

WEEKLY ROTATION SEED:
- Week Cycle: #${currentWeekNumber}
- Active platform domains to reference in copy & examples: ${focusDomainsStr || "Accounting, Information Technology, Operations, Healthcare, Sales"}
- High-demand roles: ${focusRolesStr || "Accountant, Full Stack Developer, Operations Associate, Marketing Officer"}
- Total active verified roles: ${market.totalActiveJobs}
- Verified employers: ${market.verifiedEmployersCount}

AUDIENCE SPLIT & SCHEDULE (AFRICA/BLANTYRE LOCAL TIME):
Create exactly 6 high-impact slots for the week, evenly alternating between Employers and Job Seekers:
1. Monday 08:30 (Target: EMPLOYERS) -> Focus: CV Inbox Flood vs Verified Shortlists. Archetype: "WHITEBOARD"
2. Tuesday 10:00 (Target: SEEKERS) -> Focus: Applying to 50 jobs & getting ghosted vs Verified skill matching on Aganyu. Archetype: "BEFORE_NOW"
3. Wednesday 11:00 (Target: EMPLOYERS) -> Focus: Cost and friction of outdated job boards / WhatsApp groups vs Aganyu structured hiring. Archetype: "METAPHOR"
4. Thursday 10:00 (Target: SEEKERS) -> Focus: One-size-fits-all CVs rejected by ATS vs Direct discovery on Aganyu. Archetype: "BEFORE_NOW" or "CHECKLIST"
5. Friday 09:30 (Target: EMPLOYERS) -> Focus: Time-to-hire turnaround (Weeks vs 48 hours) for high-demand Malawian talent. Archetype: "WHITEBOARD"
6. Saturday 10:00 (Target: SEEKERS) -> Focus: Passive career upgrade (Let employers find your verified profile over the weekend). Archetype: "METAPHOR" or "INBOX_VS_DASHBOARD"

CREATIVE DESIGN ARCHETYPES (Inspired by Viral SaaS & Contrast Graphics):
- "WHITEBOARD": Like a handwritten dry-erase board split vertically. Left side: "Normal Job Boards" (red outline) with metrics like Wait Time (3-5 weeks), Outcome (400 random PDFs), Price/Effort (15 HR hours wasted). Right side: "Aganyu" (green circle) with Wait Time (24-48 hours), Outcome (Top 3 vetted matches), Price/Effort (Zero manual screening).
- "BEFORE_NOW": Clean modern layout with floating comparison badges. Left/Top card: "BEFORE / Normal Board" (One CV sent 50 times -> Filtered out / Ghosted). Right/Bottom card: "NOW / Aganyu" (Skill-verified profile -> Employer direct contact -> Hired).
- "METAPHOR": Visual metaphor (e.g. 500 applicants waiting in an endless line at a locked door labeled 'Email Application' vs a clean express entryway labeled 'Aganyu Verified Portal').
- "CHECKLIST": A strikethrough comparison checklist (Old way: Red 'X' marks vs Aganyu way: Green checkmarks).
- "INBOX_VS_DASHBOARD": A chaotic unread inbox of 300 attachments vs Aganyu's structured candidate match cards.

MAKE EVERY POST FRESH:
Vary the headlines, metrics, and domain examples so designs change noticeably every other week. Never output identical text across runs.

Output ONLY valid JSON matching this exact structure:
{
  "summary": "Executive summary of this week's creative comparison theme and market angle",
  "slots": [
    {
      "targetAccount": "COMPANY",
      "targetAudience": "SEEKERS" | "EMPLOYERS",
      "targetChannel": "LINKEDIN" | "FACEBOOK" | "GENERAL",
      "scheduledDay": "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday",
      "scheduledTime": "08:30",
      "contentPillar": "Short pillar name (e.g. Speed to Hire, Anti-Ghosting, Quality Matching)",
      "openingHook": "First 1-2 attention grabbing sentences for the social feed",
      "coreMessage": "Core comparison takeaway",
      "proposedCaption": "Full social post body including clear breakdown, benefits of Aganyu, and relevant Malawian context",
      "creativeBrief": "Summary instructions for graphic designer in Canva/Figma",
      "comparisonCreative": {
        "archetype": "WHITEBOARD" | "BEFORE_NOW" | "METAPHOR" | "CHECKLIST" | "INBOX_VS_DASHBOARD",
        "headline": "Bold graphic title (e.g. Hiring in Malawi: Normal Job Boards vs Aganyu)",
        "subheadline": "Optional subtitle",
        "targetAudience": "SEEKERS" | "EMPLOYERS",
        "leftSide": {
          "label": "Normal Job Boards",
          "badgeColor": "rose",
          "items": [
            { "label": "Wait Time", "value": "3 to 6 weeks" },
            { "label": "CV Quality", "value": "90% unvetted" },
            { "label": "Result", "value": "Inbox chaos" }
          ]
        },
        "rightSide": {
          "label": "Aganyu Platform",
          "badgeColor": "emerald",
          "items": [
            { "label": "Wait Time", "value": "24 to 48 hours" },
            { "label": "CV Quality", "value": "Verified skills & criteria" },
            { "label": "Result", "value": "Targeted shortlist" }
          ]
        },
        "visualPromptOrDesignNotes": "Detailed visual layout instructions for Canva, Figma, or AI image generator",
        "suggestedAspectRatio": "1:1"
      },
      "callToAction": "Clear next action (e.g. Post a job or complete your Aganyu profile)",
      "hashtags": ["#Aganyu", "#MalawiHiring", "#JobSearchMalawi"]
    }
  ]
}
`;
    let result: any;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        result = await model.generateContent(prompt);
        break;
      } catch (genErr: any) {
        const msg = (genErr?.message || "").toLowerCase();
        const isTransient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("high demand") ||
          msg.includes("rate limit");
        if (!isTransient || attempt === 3) throw genErr;
        await new Promise((r) => setTimeout(r, attempt * 1500));
      }
    }
    const rawResponse = result.response.text();
    
    // Clean markdown code blocks if model wrapped JSON in ```json ... ```
    let cleanJson = rawResponse.trim();
    if (cleanJson.startsWith("```json")) {
      cleanJson = cleanJson.replace(/^```json\s*/, "").replace(/\s*```$/, "");
    } else if (cleanJson.startsWith("```")) {
      cleanJson = cleanJson.replace(/^```\s*/, "").replace(/\s*```$/, "");
    }

    let parsed: any;
    try {
      parsed = JSON.parse(cleanJson);
    } catch (parseErr: any) {
      console.error("[GrowthAgent] Failed to parse model JSON:", cleanJson);
      throw new Error(`Failed to parse AI output: ${parseErr.message}`);
    }

    const suggestions: GeneratedPostSlot[] = parsed.slots || parsed.suggestions || [];

    if (suggestions.length === 0) {
      throw new Error("[GrowthAgent] Gemini returned 0 post suggestions.");
    }

    const appendUtmToCta = (cta: string, channel: string): string => {
      const source = (channel || "social").toLowerCase();
      const utm = `utm_source=${source}&utm_medium=social&utm_campaign=growth_agent`;
      if (!cta) return `https://aganyu.com?${utm}`;
      if (cta.includes("utm_source=")) return cta;
      return cta.replace(/https?:\/\/[^\s)]+/gi, (url) =>
        url.includes("?") ? `${url}&${utm}` : `${url}?${utm}`
      );
    };

    const normalizeChannel = (ch?: string): "LINKEDIN" | "FACEBOOK" | "GENERAL" => {
      const upper = (ch || "").toUpperCase();
      if (upper.includes("LINKEDIN")) return "LINKEDIN";
      if (upper.includes("FACEBOOK")) return "FACEBOOK";
      return "GENERAL";
    };

    // 3. Persist suggestions in database
    const dbRows = suggestions.map((slot) => {
      const channel = normalizeChannel(slot.targetChannel);
      return {
        run_id: runId,
        target_account: "COMPANY",
        target_channel: channel,
        content_pillar: slot.contentPillar || "Growth",
        scheduled_day: slot.scheduledDay,
        scheduled_time: slot.scheduledTime,
        timezone: "Africa/Blantyre",
        opening_hook: slot.openingHook,
        core_message: slot.coreMessage,
        proposed_caption: slot.proposedCaption,
        creative_brief: slot.creativeBrief,
        evidence_data: {
          targetAudience: slot.targetAudience,
          comparisonCreative: slot.comparisonCreative,
          topDomains: market.topDomains.slice(0, 3),
          totalActiveJobs: market.totalActiveJobs,
        },
        hashtags: slot.hashtags || [],
        call_to_action: appendUtmToCta(slot.callToAction, channel),
        status: "SUGGESTED",
      };
    });

    const { error: insertError } = await supabase
      .from("growth_agent_suggestions")
      .insert(dbRows);

    if (insertError) {
      throw new Error(`[GrowthAgent] Failed to save suggestions: ${insertError.message}`);
    }

    // 4. Update run record
    await supabase
      .from("growth_agent_runs")
      .update({
        status: "COMPLETED",
        summary: parsed.summary || "Weekly comparison content plan generated successfully.",
        metrics_snapshot: market,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runId);

    return {
      runId,
      summary: parsed.summary || "",
      marketIntelligence: market,
      suggestions,
    };
  } catch (err: any) {
    console.error("[GrowthAgent] Run failed:", err);
    await supabase
      .from("growth_agent_runs")
      .update({
        status: "FAILED",
        error_message: err.message,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runId);

    throw err;
  }
}

/**
 * Regenerates an individual post suggestion with custom refinement instructions
 */
export async function regenerateSinglePostSlot(
  suggestionId: string,
  userCustomInstruction?: string,
  languageMode: LanguageMode = "ENGLISH"
): Promise<GeneratedPostSlot> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("[GrowthAgent] Supabase admin client unavailable.");
  }

  const { data: existing, error } = await supabase
    .from("growth_agent_suggestions")
    .select("*")
    .eq("id", suggestionId)
    .single();

  if (error || !existing) {
    throw new Error(`[GrowthAgent] Suggestion not found: ${suggestionId}`);
  }

  const market = await getMarketIntelligence(30);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("[GrowthAgent] GEMINI_API_KEY is not set in environment.");
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: "gemini-3.1-flash-lite",
    generationConfig: {
      responseMimeType: "application/json",
    },
  });

  const existingAudience = existing.evidence_data?.targetAudience || (existing.content_pillar?.toLowerCase().includes("employer") ? "EMPLOYERS" : "SEEKERS");

  const prompt = `
You are rewriting a single comparison social media post slot for Aganyu's official company channels.
TARGET AUDIENCE: ${existingAudience}
DAY & TIME: ${existing.scheduled_day} at ${existing.scheduled_time}
PREVIOUS PILLAR: ${existing.content_pillar}
PREVIOUS HOOK: ${existing.opening_hook}
PREVIOUS CAPTION: ${existing.proposed_caption}

${userCustomInstruction ? `USER SPECIFIC REVISION INSTRUCTION: "${userCustomInstruction}"` : "Please produce a fresh, engaging, high-impact comparison contrasting Normal Job Boards with Aganyu."}

LANGUAGE STYLE: ${languageMode === "BILINGUAL" ? "Bilingual (English with natural, relatable Chichewa expressions/idioms)" : "Articulate English with authentic Malawian context"}

MARKET CONTEXT (Top Domains: ${JSON.stringify(market.topDomains.slice(0, 3))}, Top Roles: ${JSON.stringify(market.topJobTitles.slice(0, 4))})

Output ONLY valid JSON matching this structure:
{
  "targetAccount": "COMPANY",
  "targetAudience": "${existingAudience}",
  "targetChannel": "${existing.target_channel || "LINKEDIN"}",
  "scheduledDay": "${existing.scheduled_day}",
  "scheduledTime": "${existing.scheduled_time}",
  "contentPillar": "${existing.content_pillar}",
  "openingHook": "First 1-2 attention grabbing sentences",
  "coreMessage": "Core takeaway for the reader",
  "proposedCaption": "Complete rewritten post body comparing Normal Job Boards to Aganyu",
  "creativeBrief": "Instructions for graphic designer in Canva/Figma",
  "comparisonCreative": {
    "archetype": "WHITEBOARD" | "BEFORE_NOW" | "METAPHOR" | "CHECKLIST" | "INBOX_VS_DASHBOARD",
    "headline": "Bold graphic title comparing Normal Job Boards vs Aganyu",
    "subheadline": "Optional subtitle",
    "targetAudience": "${existingAudience}",
    "leftSide": {
      "label": "Normal Job Boards",
      "badgeColor": "rose",
      "items": [
        { "label": "Metric/Item 1", "value": "Old way pain" },
        { "label": "Metric/Item 2", "value": "Old way pain" }
      ]
    },
    "rightSide": {
      "label": "Aganyu System",
      "badgeColor": "emerald",
      "items": [
        { "label": "Metric/Item 1", "value": "Aganyu advantage" },
        { "label": "Metric/Item 2", "value": "Aganyu advantage" }
      ]
    },
    "visualPromptOrDesignNotes": "Detailed instructions for Canva or AI image generation",
    "suggestedAspectRatio": "1:1"
  },
  "callToAction": "Clear next action",
  "hashtags": ["#Aganyu", "#MalawiHiring"]
}
`;

  const result = await model.generateContent(prompt);
  let cleanText = result.response.text().trim();
  if (cleanText.startsWith("```json")) {
    cleanText = cleanText.replace(/^```json\s*/, "").replace(/\s*```$/, "");
  } else if (cleanText.startsWith("```")) {
    cleanText = cleanText.replace(/^```\s*/, "").replace(/\s*```$/, "");
  }
  const parsed: GeneratedPostSlot = JSON.parse(cleanText);

  // Update in database
  const updatedEvidence = {
    ...(existing.evidence_data || {}),
    targetAudience: parsed.targetAudience,
    comparisonCreative: parsed.comparisonCreative,
  };

  await supabase
    .from("growth_agent_suggestions")
    .update({
      opening_hook: parsed.openingHook,
      core_message: parsed.coreMessage,
      proposed_caption: parsed.proposedCaption,
      creative_brief: parsed.creativeBrief,
      evidence_data: updatedEvidence,
      call_to_action: parsed.callToAction,
      hashtags: parsed.hashtags,
      updated_at: new Date().toISOString(),
    })
    .eq("id", suggestionId);

  return parsed;
}


