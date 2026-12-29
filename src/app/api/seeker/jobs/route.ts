import { NextRequest, NextResponse } from "next/server";
import { validateAuth } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { fetchJobsWithEmployers } from "@/lib/seeker-data";
import { 
  scoreJobSeekerMatch, 
  SeekerProfile, 
  resolveHighestEducationQualification 
} from "@/lib/matching-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await validateAuth(["JOB_SEEKER"]);
    const userId = auth.userId || auth.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "15");
    const query = searchParams.get("query") || searchParams.get("search") || "";
    const district = searchParams.get("district") || "";
    const workMode = searchParams.get("workMode") || searchParams.get("work_mode") || "";
    const type = searchParams.get("type") || "";

    const supabase = await createSupabaseServerClient();

    // 1. Fetch seeker profile for matching
    const { data: seeker, error: seekerError } = await supabase
      .from("job_seekers")
      .select("id, full_name, bio, location, skills, experience, education, education_level, domain_id, qualification_domains(name)")
      .eq("id", userId)
      .single();

    if (seekerError || !seeker) {
      return NextResponse.json({ error: "Seeker profile not found" }, { status: 404 });
    }

    const seekerProfile: SeekerProfile = {
      skills: seeker.skills || [],
      experience: seeker.experience || [],
      qualification: resolveHighestEducationQualification(null, seeker.education || []),
      education: seeker.education || [],
      certifications: [],
      _domain_name: (seeker.qualification_domains as any)?.name || null,
    };

    // 2. Build jobs query
    const today = new Date().toISOString().split("T")[0];
    let dbQuery = supabase
      .from("jobs")
      .select("id", { count: "exact" })
      .eq("status", "ACTIVE")
      .gte("deadline", today)
      .order("created_at", { ascending: false });

    if (query) {
      dbQuery = dbQuery.or(`title.ilike.%${query}%,location.ilike.%${query}%,description.ilike.%${query}%`);
    }
    if (district) {
      dbQuery = dbQuery.or(`district.ilike.%${district}%,location.ilike.%${district}%`);
    }
    if (workMode && workMode !== "All") {
      dbQuery = dbQuery.eq("work_mode", workMode);
    }
    if (type && type !== "All") {
      dbQuery = dbQuery.eq("type", type);
    }

    const offset = (page - 1) * limit;
    dbQuery = dbQuery.range(offset, offset + limit - 1);

    const { data: activeJobs, error: activeErr, count } = await dbQuery;

    if (activeErr) {
      console.error("[SeekerJobs API] Error fetching jobs:", activeErr);
      return NextResponse.json({ error: "Failed to fetch jobs" }, { status: 500 });
    }

    if (!activeJobs || activeJobs.length === 0) {
      return NextResponse.json({ jobs: [], total: 0, page, limit });
    }

    const jobIds = activeJobs.map((j: any) => j.id);
    const jobsRes = await fetchJobsWithEmployers(supabase, jobIds, { status: "ACTIVE" });
    const jobsList = jobsRes.data || [];

    // 3. Score each job against seeker profile
    const scoredJobs = jobsList.map((job: any) => {
      const structuredMatch = scoreJobSeekerMatch(job, seekerProfile);
      return {
        ...job,
        matchScore: structuredMatch.score,
        matchBreakdown: structuredMatch.breakdown,
        matchPassed: structuredMatch.passed,
        matchReasons: structuredMatch.reasons,
      };
    });

    const response = NextResponse.json({
      jobs: scoredJobs,
      total: count || scoredJobs.length,
      page,
      limit,
    });
    response.headers.set("Cache-Control", "no-store, max-age=0");
    return response;
  } catch (error: any) {
    console.error("[SeekerJobs API] Error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
