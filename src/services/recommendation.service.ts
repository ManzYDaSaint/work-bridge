import { createSupabaseServerClient } from "@/lib/supabase-server";
import { fetchJobsWithEmployers } from "@/lib/seeker-data";
import {
  scoreJobSeekerMatch,
  SeekerProfile,
  StructuredMatchResult,
  resolveHighestEducationQualification,
  getQualificationRank,
  getQualificationDomains,
} from "@/lib/matching-helpers";
import { Job } from "@/types";
import { generateEmbedding } from "@/lib/embedding-service";
import { normalizeSkills } from "@/lib/skill-normalizer";

export interface RecommendationOptions {
  limit?: number;
  threshold?: number;
}

export interface RecommendedJob extends Job {
  similarity: number;
  hard_match_score: number;
  hard_match_breakdown: StructuredMatchResult["breakdown"];
  hard_match_reasons: string[];
  hard_match_passed: boolean;
}

export interface RecommendedCandidate extends Record<string, any> {
  similarity: number;
  hard_match_score: number;
  hard_match_breakdown: StructuredMatchResult["breakdown"];
  hard_match_reasons: string[];
  hard_match_passed: boolean;
}

export class RecommendationService {
  private static async getSupabase() {
    try {
      const { getSupabaseAdminClient } = await import("@/lib/supabase-admin");
      const admin = getSupabaseAdminClient();
      if (admin) return admin as any;
      return await createSupabaseServerClient();
    } catch {
      const { getSupabaseAdminClient } = await import("@/lib/supabase-admin");
      return getSupabaseAdminClient() as any;
    }
  }

  /**
   * Checks and consumes a quota for a specific action.
   * Returns true if the action is permitted, false otherwise.
   */
  private static async checkAndConsumeQuota(userId: string, quotaType: 'discovery' | 'recommendation' | 'invite' | 'gap_analysis', limit: number): Promise<boolean> {
    const supabase = await this.getSupabase();
    const { data: allowed, error } = await supabase.rpc('consume_quota', {
      p_user_id: userId,
      p_quota_type: quotaType,
      p_limit: limit,
    });

    if (error) {
      console.error(`[RecommendationService] Quota error for ${quotaType}:`, error);
      return false;
    }

    return !!allowed;
  }

  /**
   * Get personalized job recommendations for a seeker.
   */
  static async getRecommendedJobs(userId: string, options: RecommendationOptions = {}) {
    const { limit = 12 } = options;

    const supabase = await this.getSupabase();
    const { data: seeker, error: seekerError } = await supabase
      .from('job_seekers')
      .select('id, full_name, bio, location, skills, experience, education, qualification, embedding, domain_id, qualification_domains(name)')
      .eq('id', userId)
      .single();

    if (seekerError || !seeker) {
      return [];
    }

    let seekerEmbedding = seeker.embedding;

    // Auto-generate missing seeker embedding on-the-fly if needed
    if (!seekerEmbedding) {
      try {
        const { constructSeekerDNA, generateEmbedding } = await import("@/lib/embedding-service");
        const dna = constructSeekerDNA(seeker);
        seekerEmbedding = await generateEmbedding(dna);

        if (seekerEmbedding) {
          const { getSupabaseAdminClient } = await import("@/lib/supabase-admin");
          const adminClient = getSupabaseAdminClient();
          if (adminClient) {
            await adminClient
              .from('job_seekers')
              .update({ embedding: seekerEmbedding })
              .eq('id', userId);
          }
        }
      } catch (err: any) {
        console.warn(`[RecommendationService] On-the-fly embedding generation skipped: ${err.message}`);
      }
    }

    const seekerProfile: SeekerProfile = {
      skills: seeker.skills || [],
      experience: seeker.experience || [],
      qualification:
        resolveHighestEducationQualification(seeker.qualification, seeker.education || []) ||
        seeker.qualification ||
        null,
      education: seeker.education || [],
      certifications: [],
      _domain_name: (seeker.qualification_domains as any)?.name || null,
    };

    // Fetch active jobs domain-first (paginated), then fall back to latest global active jobs
    const jobIdSet = new Set<string>();

    if (seeker.domain_id) {
      const PAGE_SIZE = 500;
      let offset = 0;
      while (true) {
        const { data: domainJobs, error: domainErr } = await supabase
          .from('jobs')
          .select('id')
          .eq('status', 'ACTIVE')
          .eq('domain_id', seeker.domain_id)
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);

        if (domainErr || !domainJobs || domainJobs.length === 0) break;

        for (const j of domainJobs) {
          jobIdSet.add(j.id);
        }

        if (domainJobs.length < PAGE_SIZE) break;
        offset += PAGE_SIZE;
      }
    }

    if (jobIdSet.size === 0) {
      const { data: activeJobs, error: activeErr } = await supabase
        .from('jobs')
        .select('id')
        .eq('status', 'ACTIVE')
        .order('created_at', { ascending: false })
        .limit(100);

      if (activeErr || !activeJobs || activeJobs.length === 0) {
        return [];
      }

      for (const j of activeJobs) {
        jobIdSet.add(j.id);
      }
    }

    const jobIds = Array.from(jobIdSet);
    const jobsRes = await fetchJobsWithEmployers(supabase, jobIds, { status: "ACTIVE" });
    const jobsList = jobsRes.data || [];

    if (jobsList.length === 0) {
      return [];
    }

    const scoredJobs: RecommendedJob[] = jobsList
      .map((job: any) => {
        const structuredMatch = scoreJobSeekerMatch(job, seekerProfile);
        // similarity = qualification score (0-1), the primary match signal.
        // hard_match_score = weighted composite (qual 80% + exp 10% + skills 10%).
        const qualScore = structuredMatch.breakdown.qualification.score / 100;
        return {
          ...job,
          similarity: qualScore,
          hard_match_score: structuredMatch.score,
          hard_match_breakdown: structuredMatch.breakdown,
          hard_match_passed: structuredMatch.passed,
          hard_match_reasons: structuredMatch.reasons,
        } as RecommendedJob;
      });

    const MIN_RELEVANCE_SCORE = 50;

    // First pass: jobs that actually pass all hard requirements
    const passedJobs = scoredJobs.filter(
      (j) => j.hard_match_passed && j.hard_match_score >= MIN_RELEVANCE_SCORE
    );

    // Second pass fallback: if not enough passed jobs, include high-scoring
    // failed jobs (e.g. missing 1 yr experience, but MUST pass the Qualification Gate)
    const fallbackJobs =
      passedJobs.length < 3
        ? scoredJobs.filter(
            (j) => !j.hard_match_passed && j.hard_match_breakdown.qualification.passed && j.hard_match_score >= MIN_RELEVANCE_SCORE
          )
        : [];

    const result = [...passedJobs, ...fallbackJobs]
      .sort((a, b) => b.hard_match_score - a.hard_match_score)
      .slice(0, limit);

    return result;
  }

  /**
   * Discover talents based on a job's requirements.
   */
  static async discoverTalent(jobOrId: string | any, employerId: string, options: RecommendationOptions = {}) {
    const { limit = 10 } = options;

    // 1. Quota Check (Free users: 30 candidate profile views/month)
    try {
      const isAllowed = await this.checkAndConsumeQuota(employerId, 'discovery', 30);
      if (!isAllowed) {
        console.warn(`[RecommendationService] Discovery quota limit reached for employer ${employerId}`);
      }
    } catch (quotaErr: any) {
      console.warn(`[RecommendationService] Quota check failed gracefully:`, quotaErr?.message);
    }

    // 2. Resolve job object (either passed directly or fetched by ID)
    const supabase = await this.getSupabase();
    let job: any = null;

    if (typeof jobOrId === "object" && jobOrId !== null) {
      job = {
        ...jobOrId,
        _domain_name: jobOrId._domain_name || (jobOrId.qualification_domains as any)?.name || null,
      };
    } else if (typeof jobOrId === "string") {
      const { data, error } = await supabase
        .from('jobs')
        .select('*, qualification_domains(name)')
        .eq('id', jobOrId)
        .maybeSingle();
      
      if (!error && data) {
        job = {
          ...data,
          _domain_name: (data.qualification_domains as any)?.name || null,
        };
      }
    }

    if (!job) {
      throw new Error("Unable to retrieve job requirements for candidate matching.");
    }

    // 3. Fetch candidate job seekers domain-first (paginated)
    let seekerRows: any[] = [];
    if (job.domain_id) {
      const PAGE_SIZE = 500;
      let offset = 0;
      while (true) {
        const { data: domainRows, error: domainErr } = await supabase
          .from('job_seekers')
          .select('id, full_name, bio, location, skills, completion, experience, education, qualification, seniority_level, employment_status, profile_visibility, avatar_url, domain_id, qualification_domains(name)')
          .eq('domain_id', job.domain_id)
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);

        if (domainErr) {
          console.error("[RecommendationService] Error fetching domain candidate rows:", domainErr);
          break;
        }
        if (!domainRows || domainRows.length === 0) break;

        seekerRows.push(...domainRows);
        if (domainRows.length < PAGE_SIZE) break;
        offset += PAGE_SIZE;
      }
    } else {
      const { data: fallbackRows, error: seekerRowsError } = await supabase
        .from('job_seekers')
        .select('id, full_name, bio, location, skills, completion, experience, education, qualification, seniority_level, employment_status, profile_visibility, avatar_url, domain_id, qualification_domains(name)')
        .limit(200);

      if (seekerRowsError) {
        console.error("[RecommendationService] Error fetching candidate rows:", seekerRowsError);
        return [];
      }
      seekerRows = fallbackRows || [];
    }

    const filteredSeekers = (seekerRows || []).filter((seeker: any) => {
      if (seeker.profile_visibility === 'HIDDEN') return false;
      const hasSkills = Array.isArray(seeker.skills) && seeker.skills.length > 0;
      const hasBio = typeof seeker.bio === 'string' && seeker.bio.trim().length > 10;
      const isCompleteEnough = (seeker.completion ?? 0) >= 25;
      return isCompleteEnough || hasSkills || hasBio || seeker.qualification;
    });

    // Fetch verified certificates for filtered candidates
    const filteredSeekerIds = filteredSeekers.map((s: any) => s.id);
    let seekerCertsMap: Record<string, string[]> = {};
    if (filteredSeekerIds.length > 0) {
      const { data: certRows } = await supabase
        .from('certificates')
        .select('seeker_id, title')
        .in('seeker_id', filteredSeekerIds);

      if (certRows) {
        for (const cert of certRows) {
          if (!cert.title) continue;
          if (!seekerCertsMap[cert.seeker_id]) {
            seekerCertsMap[cert.seeker_id] = [];
          }
          seekerCertsMap[cert.seeker_id].push(cert.title);
        }
      }
    }

    // Score all candidates using scoreJobSeekerMatch
    const evaluatedCandidates = filteredSeekers
      .map((seeker: any) => {
        const certList = seekerCertsMap[seeker.id] || [];
        const seekerProfile: SeekerProfile = {
          skills: seeker.skills || [],
          experience: seeker.experience || [],
          qualification:
            resolveHighestEducationQualification(seeker.qualification, seeker.education || []) ||
            seeker.qualification ||
            null,
          education: seeker.education || [],
          certifications: certList,
          _domain_name: (seeker.qualification_domains as any)?.name || null,
        };

        const structuredMatch = scoreJobSeekerMatch(job, seekerProfile);

        return {
          seeker: {
            ...seeker,
            verified_certificates: certList,
          },
          structuredMatch,
        };
      });

    // Pass 1: candidates passing all hard requirements
    // Pass 2 fallback: candidates passing qualification gate (domain & level match)
    const pass1 = evaluatedCandidates.filter((item: any) => item.structuredMatch.passed);
    const pass2 = evaluatedCandidates.filter((item: any) => !item.structuredMatch.passed && item.structuredMatch.breakdown.qualification.passed);

    const finalCandidatesPool = pass1.length >= 3 ? pass1 : [...pass1, ...pass2];

    // Optionally fetch cached vector similarities once for match percentages (does not expand domain pool)
    const vectorSimilarityMap = new Map<string, number>();
    if (job.embedding) {
      const { data: vectorMatches, error: rpcError } = await supabase.rpc("match_candidates", {
        query_embedding: job.embedding,
        match_threshold: 0.0,
        match_count: 200,
      });
      if (!rpcError && Array.isArray(vectorMatches)) {
        for (const m of vectorMatches) {
          vectorSimilarityMap.set(m.id, m.similarity || 0);
        }
      }
    }

    const seekerMatches: RecommendedCandidate[] = finalCandidatesPool
      .map(({ seeker, structuredMatch }: any) => {
        const vectorSim = vectorSimilarityMap.get(seeker.id);
        return {
          ...seeker,
          similarity: typeof vectorSim === "number" ? vectorSim : structuredMatch.score / 100,
          hard_match_score: structuredMatch.score,
          hard_match_breakdown: structuredMatch.breakdown,
          hard_match_reasons: structuredMatch.reasons,
          hard_match_passed: structuredMatch.passed,
        };
      })
      .sort((a: any, b: any) => b.hard_match_score - a.hard_match_score)
      .slice(0, limit);

    let validCandidatesWithRoles = seekerMatches;

    if (validCandidatesWithRoles.length > 0) {
        const { getSupabaseAdminClient } = await import("@/lib/supabase-admin");
        const adminClient = getSupabaseAdminClient();
        if (adminClient) {
            const seekerIds = validCandidatesWithRoles.map((c: any) => c.id);
            const { data: userRoles } = await adminClient
                .from("users")
                .select("id, role")
                .in("id", seekerIds);
            
            if (userRoles) {
                const validIds = new Set(userRoles.filter(u => u.role === "JOB_SEEKER").map(u => u.id));
                validCandidatesWithRoles = validCandidatesWithRoles.filter((c: any) => validIds.has(c.id));
            }
        }
    }

    return validCandidatesWithRoles;
  }

  /**
   * Fallback: find jobs with similar qualification and skill requirements when embedding-based
   * similarity is not available or returns no matches.
   * Domain-aware: only returns jobs that share the same qualification domain as the anchor job.
   */
  private static async getQualificationBasedSimilarJobs(jobId: string, limit: number) {
    const supabase = await this.getSupabase();

    const { data: anchorJob, error: anchorError } = await supabase
      .from('jobs')
      .select('id, title, type, work_mode, qualification, minimum_years_experience, skills, must_have_skills, nice_to_have_skills, location, status, public_slug, display_company_name, employer_id, created_at, domain_id, qualification_domains(name)')
      .eq('id', jobId)
      .maybeSingle();

    if (anchorError || !anchorJob) {
      return [];
    }

    // Determine the anchor job's discipline domains from its qualification + title
    const anchorDomains = [
      ...getQualificationDomains(anchorJob.qualification),
      ...getQualificationDomains(anchorJob.title),
    ];

    const { data: jobs, error: jobsError } = await supabase
      .from('jobs')
      .select('id, title, type, work_mode, qualification, minimum_years_experience, skills, must_have_skills, nice_to_have_skills, location, status, public_slug, display_company_name, employer_id, created_at, domain_id, qualification_domains(name)')
      .eq('status', 'ACTIVE')
      .neq('id', jobId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (jobsError || !jobs || jobs.length === 0) {
      return [];
    }

    const currentSkills = new Set(
      normalizeSkills([
        ...(anchorJob.must_have_skills || []),
        ...(anchorJob.skills || []),
        ...(anchorJob.nice_to_have_skills || []),
      ])
    );
    const currentQualification = anchorJob.qualification || null;
    const currentQualificationRank = getQualificationRank(currentQualification);
    const currentMinExp = Number(anchorJob.minimum_years_experience ?? 0) || 0;

    const scoredJobs = jobs
      .map((candidate: any) => {
        const candidateDomains = [
          ...getQualificationDomains(candidate.qualification),
          ...getQualificationDomains(candidate.title),
        ];

        // Domain mismatch penalty: if both jobs have identifiable domains and they don't overlap, skip
        const hasDomainOverlap =
          anchorDomains.length === 0 ||
          candidateDomains.length === 0 ||
          candidateDomains.some((d) => anchorDomains.includes(d));

        if (!hasDomainOverlap) return null;

        const candidateSkills = normalizeSkills([
          ...(candidate.must_have_skills || []),
          ...(candidate.skills || []),
          ...(candidate.nice_to_have_skills || []),
        ]);
        const candidateSkillSet = new Set(candidateSkills);

        const overlap = [...currentSkills].filter((skill) => candidateSkillSet.has(skill));
        const skillOverlapRatio = currentSkills.size > 0
          ? overlap.length / Math.max(currentSkills.size, 1)
          : 0;

        const candidateQualificationRank = getQualificationRank(candidate.qualification || null);
        let qualificationScore = 0;

        if (currentQualification && candidate.qualification) {
          const currentLower = currentQualification.toLowerCase();
          const candidateLower = candidate.qualification.toLowerCase();

          if (currentLower === candidateLower || candidateLower.includes(currentLower) || currentLower.includes(candidateLower)) {
            qualificationScore = 1;
          } else if (currentQualificationRank > 0 && candidateQualificationRank > 0) {
            const delta = Math.abs(currentQualificationRank - candidateQualificationRank);
            if (delta === 0) qualificationScore = 1;
            else if (delta === 1) qualificationScore = 0.75;
            else if (delta === 2) qualificationScore = 0.4;
            else qualificationScore = 0.15;
          } else {
            qualificationScore = 0.5;
          }
        } else if (!currentQualification && candidate.qualification) {
          qualificationScore = 0.4;
        } else if (currentQualification && !candidate.qualification) {
          qualificationScore = 0.2;
        } else {
          qualificationScore = 0.5;
        }

        const candidateMinExp = Number(candidate.minimum_years_experience ?? 0) || 0;
        const expDelta = Math.abs(currentMinExp - candidateMinExp);
        let experienceScore = 0.5;
        if (currentMinExp > 0) {
          if (expDelta <= 1) experienceScore = 1;
          else if (expDelta <= 3) experienceScore = 0.75;
          else if (expDelta <= 5) experienceScore = 0.45;
          else experienceScore = 0.2;
        }

        const typeBonus = anchorJob.type && candidate.type && anchorJob.type === candidate.type ? 0.15 : 0;
        const workModeBonus = anchorJob.work_mode && candidate.work_mode && anchorJob.work_mode === candidate.work_mode ? 0.1 : 0;
        const locationBonus = anchorJob.location && candidate.location && anchorJob.location.toLowerCase() === candidate.location.toLowerCase() ? 0.1 : 0;
        // Extra bonus for same-domain (at least one domain overlap)
        const domainBonus = hasDomainOverlap && anchorDomains.length > 0 ? 0.2 : 0;

        const score = (
          qualificationScore * 50 +
          skillOverlapRatio * 30 +
          experienceScore * 15 +
          typeBonus * 100 +
          workModeBonus * 100 +
          locationBonus * 100 +
          domainBonus * 100
        );

        return {
          ...candidate,
          _similarity_score: score,
          _overlap_count: overlap.length,
          _shared_skills: overlap,
          _domains: candidateDomains,
        };
      })
      .filter((candidate: any): candidate is NonNullable<typeof candidate> => {
        if (!candidate) return false;
        const hasRelevantSignal = candidate._similarity_score >= 25 || candidate._overlap_count > 0;
        return hasRelevantSignal;
      })
      .sort((a: any, b: any) => b._similarity_score - a._similarity_score)
      .slice(0, limit)
      .map(({ _similarity_score, _overlap_count, ...candidate }: any) => candidate);

    return scoredJobs;
  }

  /**
   * Find jobs similar to a given job — domain-aware.
   * Uses pgvector similarity as primary signal, then post-filters by qualification domain.
   * Falls back to qualification+skill scoring if no embedding is available.
   */
  static async getSimilarJobs(jobId: string, options: RecommendationOptions = {}) {
    const { limit = 5 } = options;

    const supabase = await this.getSupabase();

    // Fetch anchor job's embedding + fields needed for domain resolution
    const { data: anchorJob, error: anchorError } = await supabase
      .from('jobs')
      .select('id, title, qualification, embedding, must_have_skills, skills, nice_to_have_skills, domain_id, qualification_domains(name)')
      .eq('id', jobId)
      .single();

    if (anchorError || !anchorJob) {
      return this.getQualificationBasedSimilarJobs(jobId, limit);
    }

    // Derive the anchor job's domain(s)
    const anchorDomains = [
      ...getQualificationDomains(anchorJob.qualification),
      ...getQualificationDomains(anchorJob.title),
    ];

    if (!anchorJob.embedding) {
      return this.getQualificationBasedSimilarJobs(jobId, limit);
    }

    try {
      // Fetch more than needed so we can post-filter by domain
      const { data: similarJobs, error: simError } = await supabase.rpc('find_similar_jobs', {
        query_embedding: anchorJob.embedding,
        exclude_job_id: jobId,
        match_count: Math.max(limit * 5, 25),
      });

      if (simError || !Array.isArray(similarJobs) || similarJobs.length === 0) {
        return this.getQualificationBasedSimilarJobs(jobId, limit);
      }

      // Post-filter by domain — only keep jobs in the same discipline
      const domainFiltered = similarJobs.filter((job: any) => {
        if (anchorDomains.length === 0) return true; // anchor has no domain signal, allow all
        const jobDomains = [
          ...getQualificationDomains(job.qualification),
          ...getQualificationDomains(job.title),
        ];
        if (jobDomains.length === 0) return true; // candidate has no domain signal, allow through
        return jobDomains.some((d) => anchorDomains.includes(d));
      });

      // Annotate with shared skills for richer card display
      const anchorSkills = new Set(
        normalizeSkills([
          ...(anchorJob.must_have_skills || []),
          ...(anchorJob.skills || []),
          ...(anchorJob.nice_to_have_skills || []),
        ])
      );

      const annotated = domainFiltered.slice(0, limit).map((job: any) => {
        const jobSkills = normalizeSkills([
          ...(job.must_have_skills || []),
          ...(job.skills || []),
          ...(job.nice_to_have_skills || []),
        ]);
        const sharedSkills = jobSkills.filter((s) => anchorSkills.has(s));
        return { ...job, _shared_skills: sharedSkills };
      });

      if (annotated.length > 0) return annotated;

      // If domain filtering wiped out all results, fall back to qualification-based
      return this.getQualificationBasedSimilarJobs(jobId, limit);
    } catch {
      return this.getQualificationBasedSimilarJobs(jobId, limit);
    }
  }

  /**
   * Rank applicants for a job based on AI match score.
   */
  static async rankApplicants(jobId: string) {
    const supabase = await this.getSupabase();
    const { data: ranked, error } = await supabase.rpc('rank_applicants', {
      p_job_id: jobId,
    });

    if (error) throw error;

    return ranked;
  }

  /**
   * Semantic search for jobs using a free-text query.
   */
  static async semanticSearchJobs(query: string, limit = 20) {
    const embedding = await generateEmbedding(query);

    const supabase = await this.getSupabase();
    const { data: results, error } = await supabase.rpc('semantic_search_jobs', {
      query_embedding: embedding,
      match_count: limit,
    });

    if (error) throw error;

    return results;
  }

  /**
   * Semantic search for seekers using a free-text query.
   */
  static async semanticSearchSeekers(query: string, limit = 20) {
    const embedding = await generateEmbedding(query);

    const supabase = await this.getSupabase();
    const { data: results, error } = await supabase.rpc('semantic_search_seekers', {
      query_embedding: embedding,
      match_count: limit,
    });

    if (error) throw error;

    return results;
  }
}
