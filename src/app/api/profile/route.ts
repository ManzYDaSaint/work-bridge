import { extractSeekerEducationQualification } from "@/lib/matching-helpers-shared";
import { getQualificationDomains } from "@/lib/matching-helpers";
import { validateAuth } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";
import { buildPublicProfileSlug } from "@/lib/public-slugs";
import { NotificationService } from "@/services/notification.service";
import { syncSeekerEmbedding } from "@/lib/sync-embeddings";

export const dynamic = "force-dynamic";

export async function GET() {
    const auth = await validateAuth();
    if (auth.error) return auth.error;

    const supabase = await createSupabaseServerClient();
    const { data: profile, error } = await supabase
        .from("job_seekers")
        .select("*")
        .eq("id", auth.userId)
        .single();
    
    console.log("Profile GET result:", JSON.stringify({ profile, error }, null, 2));

    if (error && error.code !== "PGRST116") {
        console.error("Profile GET error:", error);
        return NextResponse.json({ error: "Failed to fetch profile" }, { status: 500 });
    }

    if (!profile) {
        const emptyResponse = NextResponse.json({
            full_name: "",
            bio: "",
            location: "",
            education_level: "",
            skills: [],
            completion: 0,
            hasBadge: false,
            avatarUrl: null,
            employmentStatus: null,
            searchIntent: "ACTIVELY_LOOKING",
            profileVisibility: "HIDDEN",
            publicSlug: null,
        });
        emptyResponse.headers.set("Cache-Control", "no-store, max-age=0");
        return emptyResponse;
    }

    const response = NextResponse.json({
        id: profile.id,
        full_name: profile.full_name,
        bio: profile.bio,
        location: profile.location,
        phone: profile.phone,
        whatsapp: profile.whatsapp,
        education_level: profile.education_level,
        skills: profile.skills,
        salaryExpectation: profile.salary_expectation,
        seniorityLevel: profile.seniority_level,
        employmentType: profile.employment_type,
        experience: profile.experience || [],
        education: profile.education || [],
        completion: profile.completion,
        isSubscribed: profile.is_subscribed,
        hasBadge: profile.has_badge ?? false,
        avatarUrl: profile.avatar_url ?? null,
        employmentStatus: profile.employment_status ?? null,
        searchIntent: profile.search_intent,
        profileVisibility: profile.profile_visibility,
        publicSlug: profile.public_slug || buildPublicProfileSlug(profile.full_name, profile.id),
    });
    response.headers.set("Cache-Control", "no-store, max-age=0");
    return response;
}

export async function PUT(request: Request) {
    const auth = await validateAuth(undefined, false);
    if (auth.error) return auth.error;

    const supabase = await createSupabaseServerClient();

    try {
        const body = await request.json();
        const seeker_name = (body.full_name || "").trim();

        // Ensure we have a name to satisfy NOT NULL constraint
        if (!seeker_name) {
            // Try to get existing name if available
            const { data: existing } = await supabase
                .from("job_seekers")
                .select("full_name")
                .eq("id", auth.userId)
                .single();

            if (!existing?.full_name?.trim()) {
                // Last resort fallback
                const { data: userData } = await supabase.from("users").select("email").eq("id", auth.userId).single();
                body.full_name = (userData?.email?.includes("@") ? userData.email.split("@")[0] : "") || "Job Seeker";
            } else {
                body.full_name = existing.full_name;
            }
        } else {
            body.full_name = seeker_name;
        }

        let completion = 0;
        if (body.full_name && body.full_name !== "") completion += 20;
        if (body.bio && body.bio.trim() !== "") completion += 15;
        if (body.location && body.location.trim() !== "") completion += 15;
        if (body.phone && body.phone.trim() !== "") completion += 10;
        if (body.skills && body.skills.length > 0) completion += 20;
        if (body.experience && body.experience.length > 0) completion += 10;
        if (body.education && body.education.length > 0) completion += 10;

        // Fetch current profile for slug and badge state
        const { data: currentProfile } = await supabase
            .from("job_seekers")
            .select("has_badge, public_slug")
            .eq("id", auth.userId)
            .single();

        const public_slug = currentProfile?.public_slug || buildPublicProfileSlug(body.full_name, auth.userId);

        // Auto-resolve qualification domain on profile save using education.certificate only
        const fullEduQual = extractSeekerEducationQualification(null, body.education);
        const resolvedDomains = getQualificationDomains(fullEduQual);
        let domain_id: string | null = null;
        let domain_classified_at: string | null = null;
        let domain_source: string | null = null;

        if (resolvedDomains.length > 0) {
            const { data: matchedDomain } = await supabase
                .from("qualification_domains")
                .select("id")
                .ilike("name", resolvedDomains[0])
                .maybeSingle();

            if (matchedDomain?.id) {
                domain_id = matchedDomain.id;
                domain_classified_at = new Date().toISOString();
                domain_source = "keyword_match";
            }
        }

        const upsertPayload = {
            id: auth.userId,
            full_name: body.full_name,
            bio: body.bio,
            location: body.location,
            phone: body.phone,
            whatsapp: body.whatsapp || false,
            education_level: body.education_level ?? body.educationLevel ?? body.qualification ?? null,
            skills: body.skills || [],
            experience: body.experience || [],
            education: body.education || [],
            salary_expectation: body.salaryExpectation,
            seniority_level: body.seniorityLevel,
            employment_type: body.employmentType,
            employment_status: body.employmentStatus || null,
            search_intent: body.searchIntent || "ACTIVELY_LOOKING",
            profile_visibility: body.profileVisibility || "HIDDEN",
            public_slug,
            completion,
            domain_id,
            domain_classified_at,
            domain_source,
        };
        console.log("Profile PUT upsertPayload:", JSON.stringify(upsertPayload, null, 2));

        // Upsert the profile first (without touching has_badge — the DB function owns that)
        const { data, error } = await supabase
            .from("job_seekers")
            .upsert(upsertPayload)
            .select()
            .single();

        if (error) throw error;

        // Sync embedding fire-and-forget — must not block the profile save response
        syncSeekerEmbedding(auth.userId, data).catch((err) =>
            console.error("[profile/PUT] Background embedding sync failed:", err)
        );

        // --- Domain Classification Agent ---
        // Fire-and-forget: classify the seeker's qualification/education into a domain.
        // Skips if domain_id was already set by the keyword matcher above.
        import("@/lib/agents/domain-classifier-agent").then(({ classifyDomainForRecord }) => {
            classifyDomainForRecord({
                target: "SEEKER",
                recordId: auth.userId,
                education: body.education ?? null,
                currentDomainId: domain_id ?? null,
            }).catch((err) => console.error("[DomainAgent/Seeker] Classification failed:", err));
        }).catch((err) => console.error("[DomainAgent/Seeker] Import failed:", err));

        // Fix: atomically try to grant the early-adopter badge via Postgres function.
        // This replaces the previous read-count-then-write pattern which had a race condition
        // where concurrent requests could both see count < 100 and both grant the badge.
        if (!currentProfile?.has_badge) {
            await supabase.rpc("try_grant_early_badge", { p_seeker_id: auth.userId });
        }

        if (error) throw error;

        // --- Referral Reward Logic ---
        if (completion >= 60) {
            // Atomically update the referral status to prevent concurrent requests from double-processing the referral
            const { data: updatedReferrals } = await supabase
                .from("referrals")
                .update({ status: "COMPLETED" })
                .eq("referred_id", auth.userId)
                .eq("status", "PENDING")
                .select("id, referrer_id");

            const referral = updatedReferrals?.[0];

            if (referral) {
                // Grant bonus atomically via Postgres function to prevent lost updates
                await supabase.rpc("increment_seeker_application_limit_bonus", {
                    seeker_id: referral.referrer_id,
                    increment_val: 5
                });

                // Notify referrer
                try {
                    await NotificationService.createNotification({
                        userId: referral.referrer_id,
                        title: "Referral Bonus Earned!",
                        message: `A friend you invited completed their profile. You earned 5 bonus applications!`,
                        type: "REFERRAL_BONUS",
                        link: "/dashboard/seeker"
                    });
                } catch (e) {
                    console.error("Failed to notify referrer:", e);
                }
            }
        }

        const response = NextResponse.json({ success: true, profile: data });
        response.headers.set("Cache-Control", "no-store, max-age=0");
        return response;
    } catch (error: any) {
        console.error("Profile PUT error:", error);
        return NextResponse.json({ error: error.message || "Failed to update profile" }, { status: 500 });
    }
}
