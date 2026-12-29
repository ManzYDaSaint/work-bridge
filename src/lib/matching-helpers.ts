import 'server-only';
import { 
  calculateYearsExperience, 
  requiredSkillsMatch, 
  requiredCertificationsMatch,
  getQualificationRank,
  extractSeekerEducationQualification
} from "./matching-helpers-shared";

// Re-export shared functions and types
export * from "./matching-helpers-shared";

// Pre-populated cache for synchronous access
let dynamicMappings: { raw: string; domain: string }[] = [];

// Call this on app startup or periodically to refresh the cache
export async function refreshDynamicMappings() {
  const { getCachedQualificationMappings } = await import("./mapping-cache");
  const mappings = await getCachedQualificationMappings();
  dynamicMappings = mappings as { raw: string; domain: string }[];
}

const DISCIPLINE_DOMAINS: Record<string, string[]> = {
  computing: [
    "computing", "computer science", "information technology",
    "software engineering", "software development", "computer engineering",
    "information systems", "ict", "data science", "cybersecurity",
    "artificial intelligence", "programming", "computer studies",
    "network engineering", "telecommunications", "communication technology",
    "systems support", "information science", "it", "software", "web development",
  ],
  nursing_health: [
    "nursing", "midwif", "clinical medicine", "clinical science",
    "medical laboratory", "pharmacy", "pharmaceutical", "laboratory sciences",
    "biomedical", "public health", "occupational health", "health science",
    "physiotherapy", "radiography", "environmental health",
    "medical imaging", "optometry", "dentistry", "medicine", "medical",
    "doctor", "physician", "surgeon", "clinical officer", "medical officer",
    "health officer", "health", "healthcare", "hospital",
  ],
  education: [
    "education", "teaching", "pedagogy", "curriculum",
    "early childhood", "primary education", "secondary education",
    "civic education", "teacher", "tutor", "lecturer",
  ],
  finance_accounting: [
    "accountancy", "accounting", "finance", "economics", "commerce",
    "financial management", "banking", "actuarial", "audit", "taxation",
    "bcom", "acca", "cima", "cia", "accountant", "auditor",
  ],
  engineering: [
    "engineering", "civil engineering", "mechanical engineering",
    "electrical engineering", "electronics engineering", "structural engineering",
    "chemical engineering", "materials science", "telecommunication engineering",
    "engineer",
  ],
  agriculture: [
    "agriculture", "agronomy", "soil science", "agribusiness",
    "horticulture", "veterinary", "fisheries", "food science",
    "natural resources", "forestry", "climate smart agriculture",
    "environmental science", "environmental management", "biomass",
    "agricultural",
  ],
  law: ["law", "legal studies", "jurisprudence", "llb", "legal", "attorney", "lawyer", "paralegal"],
  social_science: [
    "social science", "sociology", "psychology", "social work",
    "anthropology", "political science", "development studies",
    "community development", "transformative community", "gender studies",
    "public policy", "human rights", "governance",
    "rural development", "international relations",
  ],
  humanities: [
    "humanities", "arts", "philosophy", "history", "languages", "literature", "linguistics",
  ],
  media_journalism: [
    "mass communication", "journalism", "media", "public relations",
    "communication studies", "corporate communication", "broadcasting",
    "media and development", "media and culture", "reporter", "editor",
  ],
  library_information: [
    "library science", "information management", "records management",
    "archives", "documentation", "library studies", "librarian",
  ],
  procurement_logistics: [
    "procurement", "supply chain management", "logistics management",
    "purchasing", "supply chain", "logistics", "stores officer", "inventory",
  ],
  human_resources: [
    "human resource", "human resources", "hr management", "personnel management",
    "industrial relations", "hr officer",
  ],
  business_admin: [
    "business administration", "business management", "management studies",
    "office administration", "public administration", "bba", "mba", "administrator",
  ],
  trades_construction: [
    "foreman", "construction", "building", "masonry", "carpentry",
    "plumbing", "electrical installation", "welding", "artisan",
    "site supervisor", "site foreman", "mechanic", "civil works",
    "pipefitting", "scaffolding", "bricklaying", "builder", "electrician",
  ],
  hospitality: [
    "hospitality", "food and beverages", "front office", "catering",
    "hotel management", "tourism", "restaurant management", "chef", "cook",
  ],
};

export function getQualificationDomains(qualString?: string | null): string[] {
  if (!qualString) return [];
  const q = qualString.toLowerCase();

  // 1. Dynamic Check
  const foundDomains: string[] = [];
  const dynamicMatch = dynamicMappings.find(m => m.raw === q);
  if (dynamicMatch) {
    foundDomains.push(dynamicMatch.domain);
  }

  // 2. Static Check (fallback/supplement)
  for (const [domain, keywords] of Object.entries(DISCIPLINE_DOMAINS)) {
    if (
      keywords.some((kw) => {
        if (kw.length <= 4) {
          const regex = new RegExp(`\\b${kw.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&")}\\b`, "i");
          return regex.test(q);
        }
        return q.includes(kw);
      })
    ) {
      if (!foundDomains.includes(domain)) foundDomains.push(domain);
    }
  }

  return foundDomains;
}

export function evaluateQualificationMatch(
  jobQualification?: string | null,
  seekerQualification?: string | null,
  jobTitle?: string | null,
  seekerSkills?: string[] | string | null,
  seekerEducation?: Array<Record<string, any>> | string[] | null,
  /** Optional: pre-resolved domain name stored on seeker (job_seekers.domain_id resolved to domain name) */
  seekerStoredDomainName?: string | null,
  /** Optional: pre-resolved domain name stored on job */
  jobStoredDomainName?: string | null,
): { passed: boolean; score: number; mismatchedDomain?: boolean } {
  // Extract full seeker education qualification text
  const fullSeekerEducationQual = extractSeekerEducationQualification(seekerQualification, seekerEducation);

  // ─── FAST PATH: use pre-stored domain names when available ──────────────
  // If job/seeker already have their domain resolved and stored in the DB,
  // use those directly — no text parsing needed on every match evaluation.
  let jobDomains: string[];
  let seekerDomains: string[];

  if (jobStoredDomainName) {
    jobDomains = [jobStoredDomainName];
  } else {
    jobDomains = Array.from(new Set([
      ...getQualificationDomains(jobQualification),
      ...getQualificationDomains(jobTitle),
    ]));
  }

  if (seekerStoredDomainName) {
    seekerDomains = [seekerStoredDomainName];
  } else {
    const seekerSkillStr = Array.isArray(seekerSkills) ? seekerSkills.join(" ") : (seekerSkills || "");
    seekerDomains = Array.from(new Set([
      ...getQualificationDomains(fullSeekerEducationQual),
      ...getQualificationDomains(seekerSkillStr),
    ]));
  }
  // ─────────────────────────────────────────────────────────────────────────

  // Domain mismatch check: if job belongs to specific discipline(s) and candidate belongs to other discipline(s)
  if (jobDomains.length > 0 && seekerDomains.length > 0) {
    const hasDomainOverlap = seekerDomains.some((sd) => jobDomains.includes(sd));
    if (!hasDomainOverlap) {
      // Cross-discipline domain mismatch (e.g. IT candidate applying for Medical Officer role)
      return { passed: false, score: 0, mismatchedDomain: true };
    }
  }

  // ─── SAFETY GATE: Job domain unresolved but seeker domain is specific ───
  // When the job's discipline cannot be detected (jobDomains is empty) but the
  // seeker clearly belongs to a specific domain, flag a mismatch only if the
  // job title or qualification text itself contains domain-like terminology
  // that we simply didn't recognise via keyword scan.
  //
  // Example: "Medical Officer" → job title hint = nursing_health domain.
  // If the seeker is computing/IT, this should still be blocked.
  // We do this by trying a broader scan: if job title yields any domain
  // (even via partial match not captured in the original combined scan),
  // and the seeker is in a DIFFERENT known domain, block.
  if (jobDomains.length === 0 && seekerDomains.length > 0) {
    // Re-check the job title individually using a slightly broader check
    const titleOnlyDomains = getQualificationDomains(jobTitle);
    if (titleOnlyDomains.length > 0) {
      const hasDomainOverlap = seekerDomains.some((sd) => titleOnlyDomains.includes(sd));
      if (!hasDomainOverlap) {
        return { passed: false, score: 0, mismatchedDomain: true };
      }
    }
  }

  if (!jobQualification || !jobQualification.trim()) {
    return { passed: true, score: 100 };
  }
  if (!fullSeekerEducationQual || !fullSeekerEducationQual.trim()) {
    return { passed: false, score: 0 };
  }

  const jobQualLower = jobQualification.toLowerCase().trim();
  const seekerQualLower = fullSeekerEducationQual.toLowerCase().trim();

  // 1. Exact string match check
  if (seekerQualLower === jobQualLower || seekerQualLower.includes(jobQualLower)) {
    return { passed: true, score: 100 };
  }

  // 2. Malawian Hierarchy Rank Evaluation
  const jobRank = getQualificationRank(jobQualification);
  const seekerRank = getQualificationRank(fullSeekerEducationQual);

  if (jobRank > 0 && seekerRank > 0) {
    if (seekerRank >= jobRank) {
      return { passed: true, score: 100 };
    }
    if (seekerRank === jobRank - 1) {
      return { passed: false, score: 40 };
    }
    return { passed: false, score: 0 };
  }

  return { passed: false, score: 0 };
}

export function qualificationMatches(
  jobQualification?: string | null,
  seekerQualification?: string | null,
  jobTitle?: string | null,
  seekerSkills?: string[] | string | null,
  seekerEducation?: Array<Record<string, any>> | string[] | null
): boolean {
  return evaluateQualificationMatch(jobQualification, seekerQualification, jobTitle, seekerSkills, seekerEducation).passed;
}

/**
 * Rule-based scoring only (no LLM).
 * Weights: Qualification=80%, Experience=10%, Skills=10%
 * Skills here are exact/normalized matches — for semantic LLM scoring use scoreJobSeekerMatchWithLLM.
 */
export function scoreJobSeekerMatch(
  job: any,
  seeker: any,
  weights: any = { qualification: 80, experience: 10, skills: 10, certifications: 0 }
): any {
  // Use stored domain names (fast-path) when seeker/job have domain_id pre-resolved via DB join.
  // Fields: seeker._domain_name (resolved from domain_id FK), job._domain_name (same pattern).
  const qualEval = evaluateQualificationMatch(
    job.qualification,
    seeker.education_level,
    (job as any).title,
    seeker.skills,
    seeker.education,
    (seeker as any)._domain_name ?? null,
    (job as any)._domain_name ?? null,
  );
  const qualificationPassed = qualEval.passed;
  const qualificationScore = qualEval.score;

  const yearsExperience = calculateYearsExperience(seeker.experience);
  const experienceRequired = job.minimum_years_experience || 0;
  
  const experienceScore = experienceRequired > 0
    ? Math.round(Math.min(yearsExperience / experienceRequired, 1) * 100)
    : 100;

  const skillMatch = requiredSkillsMatch(job.must_have_skills, seeker.skills);
  
  const skillsScore = skillMatch.required.length > 0
    ? Math.round(((skillMatch.required.length - skillMatch.missing.length) / skillMatch.required.length) * 100)
    : 100;

  const certMatch = requiredCertificationsMatch(job.required_certifications, seeker.certifications);
  const certificationsScore = certMatch.required.length > 0
    ? Math.round(((certMatch.required.length - certMatch.missing.length) / certMatch.required.length) * 100)
    : 100;

  const totalWeight = weights.qualification + weights.experience + weights.skills + weights.certifications;
  const baseScore = Math.round(
    (qualificationScore * weights.qualification +
      experienceScore * weights.experience +
      skillsScore * weights.skills +
      certificationsScore * weights.certifications) / totalWeight
  );
  
  // Qualification Gate Knockout: if candidate failed qualification gate, composite match score MUST be 0
  const score = !qualificationPassed
    ? 0
    : Math.max(0, Math.min(100, baseScore));

  // Qualification is the primary gate. Experience/Skills are now scoring factors only.
  const passed = qualificationPassed;

  const reasons: string[] = [];
  if (!qualificationPassed) {
    if ((qualEval as any).mismatchedDomain) {
      reasons.push(`Field of study mismatch: your degree is not in the required discipline for this role`);
    } else {
      reasons.push(`Qualification level not met — requires: ${job.qualification}`);
    }
  }

  return {
    passed,
    score,
    reasons,
    breakdown: {
      qualification: {
        passed: qualificationPassed,
        score: qualificationScore,
        required: job.qualification || null,
        actual: seeker.education_level || null,
      },
      experience: {
        passed: experienceRequired === 0 || yearsExperience >= experienceRequired,
        score: experienceScore,
        required: experienceRequired,
        actual: yearsExperience,
      },
      skills: {
        passed: skillMatch.passed,
        score: skillsScore,
        required: skillMatch.required,
        actual: skillMatch.seeker,
        matched: skillMatch.required.filter((skill: string) => skillMatch.seeker.includes(skill)),
        missing: skillMatch.missing,
      },
      certifications: {
        passed: certMatch.passed,
        score: certificationsScore,
        required: certMatch.required,
        actual: certMatch.seeker,
        matched: certMatch.required.filter((cert: string) => certMatch.seeker.includes(cert)),
        missing: certMatch.missing,
      },
    },
  };
}

export function passesJobHardRequirements(
  job: any,
  seeker: any
): any {
  const { passed, reasons, breakdown } = scoreJobSeekerMatch(job, seeker);
  return {
    passed,
    reasons,
    yearsExperience: breakdown.experience.actual as number,
    missingSkills: breakdown.skills.missing || [],
    missingCertifications: breakdown.certifications.missing || [],
  };
}
