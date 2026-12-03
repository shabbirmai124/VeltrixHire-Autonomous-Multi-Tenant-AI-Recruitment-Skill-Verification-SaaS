import type {
  DemoWorkspace,
  EmployerJob,
  LeaderboardCandidate,
  LeaderboardData,
  LeaderboardSummary,
} from "@/lib/types";

export const DEMO_COMPANY_NAME = "Acme Cloud Systems";
export const DEMO_EMPLOYER_ID = "00000000-0000-4000-8000-000000000001";
export const DEMO_JOB_BACKEND_ID = "11111111-1111-4111-8111-111111111101";
export const DEMO_JOB_FULLSTACK_ID = "11111111-1111-4111-8111-111111111102";

function ts(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 3600 * 1000).toISOString();
}

function makeSummary(items: LeaderboardCandidate[]): LeaderboardSummary {
  const passed = items.filter((c) => c.match_score >= 70.0).length;
  const completed = items.filter((c) => c.assessment_status === "graded").length;
  const shortlisted = items.filter((c) => c.stage === "Shortlisted").length;
  const avgScore =
    items.length > 0
      ? Number(
          (
            items.reduce((sum, c) => sum + c.final_score, 0) / items.length
          ).toFixed(1)
        )
      : 0.0;
  return {
    total_applied: items.length,
    passed_cv_gate: passed,
    completed_verification: completed,
    shortlisted_count: shortlisted,
    avg_final_score: avgScore,
  };
}

export function buildDemoWorkspace(): DemoWorkspace {
  const backendCandidates: LeaderboardCandidate[] = [
    {
      id: "22222222-2222-4222-8222-222222222201",
      candidate_name: "Arif Hasan",
      candidate_email: "arif.hasan@example.dev",
      linkedin_github_url: "https://github.com/arif-hasan-dev",
      years_of_experience: 5.5,
      strongest_project:
        "Built multi-region FastAPI event ingestion pipeline handling 18k req/s with PostgreSQL + pgvector.",
      education: "B.Sc. in Computer Science, BUET",
      extracted_skills: [
        "Python",
        "FastAPI",
        "PostgreSQL",
        "pgvector",
        "Redis",
        "Docker",
        "Gemini API",
      ],
      semantic_similarity: 91.4,
      rubric_score: 93.0,
      match_score: 92.6,
      technical_score: 95.0,
      final_score: 94.0,
      matched_strengths: [
        "5+ years shipping high-throughput async FastAPI microservices",
        "Production pgvector HNSW indexing and hybrid ranking experience",
        "Clear idempotency and distributed locking design in past payment API",
      ],
      missing_gaps: [
        "Limited Terraform multi-cloud IAM automation exposure",
        "No direct Kubernetes operator authoring listed",
      ],
      ai_reasoning_summary:
        "Strong systems depth across async Python and pgvector retrieval; live test confirmed production failure-mode mastery.",
      ai_latency_ms: 2140,
      stage: "Shortlisted",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 582,
      grading_feedback:
        "Exceptional architectural precision on idempotency keys, pgvector index tuning, and LLM timeout fallbacks.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "On your CV you scaled an async FastAPI ingestion service—how would you prevent duplicate LLM charges when webhook retries arrive concurrently?",
          answer:
            "Use an idempotency key derived from payload hash stored in PostgreSQL with a unique partial index, acquire an advisory or row lock before dispatch, and commit state transitions inside one transaction boundary.",
          score: 96.0,
          critique:
            "Pinpointed database-backed idempotency, transactional state transitions, and concurrent retry handling.",
        },
        {
          question_id: 2,
          question:
            "Why can pgvector IVFFlat or HNSW recall drop after filtering by employer_id, and how do you mitigate it?",
          answer:
            "Post-filtering narrows candidate lists after ANN search; mitigate via iterative index scans (pgvector 0.8+), over-fetching top_k, or partial/partitioned HNSW per high-volume tenant.",
          score: 95.0,
          critique:
            "Accurately diagnosed post-filter recall collapse and listed modern pgvector mitigation patterns.",
        },
        {
          question_id: 3,
          question:
            "How do you defend a structured CV scorer against invisible prompt-injection payloads hidden inside PDF text?",
          answer:
            "Isolate untrusted text in XML delimiters, enforce temperature<=0.1 with strict Pydantic response_schema, instruct the model to treat tags as passive data, and validate ranges server-side.",
          score: 94.0,
          critique:
            "Complete defense-in-depth covering delimiter isolation, schema validation, and deterministic temperature.",
        },
      ],
      created_at: ts(28),
    },
    {
      id: "22222222-2222-4222-8222-222222222202",
      candidate_name: "Nadia Rahman",
      candidate_email: "nadia.rahman@example.dev",
      linkedin_github_url: "https://linkedin.com/in/nadia-rahman-eng",
      years_of_experience: 4.0,
      strongest_project:
        "Architected RAG compliance search platform over 400k legal PDFs using FastAPI and PostgreSQL.",
      education: "B.Sc. in Software Engineering, University of Dhaka",
      extracted_skills: [
        "Python",
        "FastAPI",
        "PostgreSQL",
        "pgvector",
        "Asyncio",
        "PyMuPDF",
      ],
      semantic_similarity: 87.2,
      rubric_score: 88.0,
      match_score: 87.8,
      technical_score: 89.0,
      final_score: 88.5,
      matched_strengths: [
        "Hands-on PyMuPDF and chunked document RAG pipelines",
        "Solid SQL query optimization and connection pooling skills",
        "Automated pytest integration suites with mocked LLM clients",
      ],
      missing_gaps: [
        "Less experience with multi-tenant RLS policies",
        "No Resend/webhook event-driven alerting mentioned",
      ],
      ai_reasoning_summary:
        "Very strong backend and PDF RAG experience; clean answers with one minor gap around connection pool exhaustion.",
      ai_latency_ms: 2390,
      stage: "Completed",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 1,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 645,
      grading_feedback:
        "Strong practical debugging instinct on PDF parsing failures and async worker backpressure.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "What failure cases occur when extracting text with PyMuPDF from arbitrary candidate resumes?",
          answer:
            "Scanned image-only PDFs return near-empty strings, malformed headers throw RuntimeError, and multi-column layouts interleave blocks unless sorted or parsed by blocks.",
          score: 90.0,
          critique:
            "Correctly identified scanned PDFs, header validation, and multi-column extraction order.",
        },
        {
          question_id: 2,
          question:
            "How should FastAPI handle an upstream Gemini 429 burst during peak hiring hours?",
          answer:
            "Wrap calls with exponential backoff jitter (tenacity), enforce per-IP rate limits at ingress, and return clear 429/503 retries instead of hanging worker threads.",
          score: 88.0,
          critique: "Solid retry + ingress rate-limiting strategy.",
        },
        {
          question_id: 3,
          question:
            "Explain L2 normalization when truncating Matryoshka embeddings to 768 dims.",
          answer:
            "Truncating alters vector norms; re-normalizing to unit length ensures cosine distance matches dot-product rankings reliably.",
          score: 89.0,
          critique: "Concise and mathematically accurate explanation.",
        },
      ],
      created_at: ts(24),
    },
    {
      id: "22222222-2222-4222-8222-222222222203",
      candidate_name: "Marcus Chen",
      candidate_email: "marcus.chen@example.dev",
      linkedin_github_url: "https://github.com/mchen-sys",
      years_of_experience: 4.5,
      strongest_project:
        "Built distributed telemetry collector in Python and Go with TimescaleDB.",
      education: "M.S. in Computer Science, Georgia Tech",
      extracted_skills: [
        "Python",
        "FastAPI",
        "PostgreSQL",
        "Go",
        "Docker",
        "Pytest",
      ],
      semantic_similarity: 83.0,
      rubric_score: 84.0,
      match_score: 83.8,
      technical_score: 82.0,
      final_score: 82.7,
      matched_strengths: [
        "Strong systems engineering fundamentals and profiling",
        "Experience designing PostgreSQL indexes at scale",
        "Clean API contract design and automated test coverage",
      ],
      missing_gaps: [
        "No direct Gemini Structured Outputs experience listed",
        "Limited vector search production tuning",
      ],
      ai_reasoning_summary:
        "Solid systems engineer; strong concurrency reasoning, slightly higher tab-switch count to review.",
      ai_latency_ms: 2510,
      stage: "Completed",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 3,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 690,
      grading_feedback:
        "Good concurrency fundamentals; note 3 tab switches recorded during test session.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "Why can blocking CPU-heavy PDF parsing stall an async FastAPI event loop?",
          answer:
            "Synchronous C-extensions or heavy loops block the single event loop thread; offload via Starlette threadpool (`def` route or `run_in_threadpool`).",
          score: 84.0,
          critique:
            "Accurate diagnosis of event-loop blocking and threadpool offloading.",
        },
        {
          question_id: 2,
          question:
            "How do you design multi-tenant isolation in Postgres beyond application WHERE clauses?",
          answer:
            "Enable Row Level Security with policies tied to auth.uid(), and verify JWT ownership in the API gateway.",
          score: 82.0,
          critique: "Covered RLS + JWT defense-in-depth.",
        },
        {
          question_id: 3,
          question:
            "How would you prevent a candidate from resetting a 12-minute test clock?",
          answer:
            "Store assessment_started_at on the server database on first start and reject late submissions.",
          score: 80.0,
          critique: "Correct server-authoritative clock model.",
        },
      ],
      created_at: ts(21),
    },
    {
      id: "22222222-2222-4222-8222-222222222204",
      candidate_name: "Tanvir Ahmed",
      candidate_email: "tanvir.ahmed@example.dev",
      linkedin_github_url: "https://github.com/tanvir-py",
      years_of_experience: 3.0,
      strongest_project:
        "Django + Celery SaaS backend for e-commerce inventory sync.",
      education: "B.Sc. in CSE, North South University",
      extracted_skills: [
        "Python",
        "Django",
        "FastAPI",
        "PostgreSQL",
        "Celery",
        "Docker",
      ],
      semantic_similarity: 76.0,
      rubric_score: 74.0,
      match_score: 74.5,
      technical_score: 72.0,
      final_score: 73.0,
      matched_strengths: [
        "Solid Python and PostgreSQL relational schema modeling",
        "Experience building B2B SaaS REST endpoints",
        "Docker containerization experience",
      ],
      missing_gaps: [
        "Limited pgvector / embedding retrieval hands-on work",
        "Needs deeper async FastAPI dependency patterns",
      ],
      ai_reasoning_summary:
        "Qualified mid-level Python engineer with clear growth potential in AI pipelines.",
      ai_latency_ms: 2680,
      stage: "Completed",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 1,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 705,
      grading_feedback:
        "Good relational instincts; vector search and prompt security answers were surface-level.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "Compare Django ORM sync calls vs FastAPI async endpoints under high I/O wait.",
          answer:
            "Async endpoints yield control during network awaits so fewer workers serve more concurrent LLM API calls.",
          score: 75.0,
          critique: "Correct core intuition.",
        },
        {
          question_id: 2,
          question:
            "How do you handle duplicate candidate applications at the database layer?",
          answer:
            "Add a composite UNIQUE constraint on (job_id, candidate_email) and map conflict errors to HTTP 409.",
          score: 76.0,
          critique: "Exact right schema + API handling.",
        },
        {
          question_id: 3,
          question:
            "What causes external paste bursts during browser tests and how can you detect them safely?",
          answer:
            "Listen for paste events and measure text length injected at once without storing keystrokes.",
          score: 65.0,
          critique: "Basic coverage; lacked threshold and UX considerations.",
        },
      ],
      created_at: ts(18),
    },
    {
      id: "22222222-2222-4222-8222-222222222205",
      candidate_name: "Elena Rostova",
      candidate_email: "elena.rostova@example.dev",
      linkedin_github_url: "https://linkedin.com/in/elena-rostova",
      years_of_experience: 3.5,
      strongest_project:
        "Built Flask data analytics APIs for marketing attribution.",
      education: "B.S. in Data Science, Warsaw Tech",
      extracted_skills: ["Python", "Flask", "SQL", "Pandas", "Docker"],
      semantic_similarity: 71.0,
      rubric_score: 72.0,
      match_score: 71.8,
      technical_score: 56.0,
      final_score: 62.3,
      matched_strengths: [
        "Strong Python scripting and SQL reporting background",
        "Clear data cleaning experience",
        "Familiar with REST API deployment",
      ],
      missing_gaps: [
        "No FastAPI or async production architecture",
        "External paste bursts detected during assessment",
      ],
      ai_reasoning_summary:
        "Cleared CV gate at 71.8, but assessment flagged 2 paste bursts and shallow architectural explanations.",
      ai_latency_ms: 2450,
      stage: "Rejected",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 4,
      paste_burst_count: 2,
      overtime_flagged: false,
      time_taken_seconds: 610,
      grading_feedback:
        "Answers lacked concrete database or security specifics and triggered paste/focus integrity warnings.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "How do you secure private resume downloads in Supabase Storage?",
          answer:
            "Keep the bucket private and generate short-lived signed URLs after verifying employer ownership.",
          score: 68.0,
          critique: "Correct high-level answer, though pasted quickly.",
        },
        {
          question_id: 2,
          question:
            "Explain how to prevent prompt injection inside CV text.",
          answer: "Tell the LLM to ignore bad text and validate outputs.",
          score: 48.0,
          critique:
            "Too vague; missed structural isolation and schema enforcement.",
        },
        {
          question_id: 3,
          question: "How would you troubleshoot slow pgvector queries?",
          answer: "Add an index like HNSW on the vector column.",
          score: 52.0,
          critique: "Missed operator classes and tenant filtering tradeoffs.",
        },
      ],
      created_at: ts(15),
    },
    {
      id: "22222222-2222-4222-8222-222222222206",
      candidate_name: "Sabbir Chowdhury",
      candidate_email: "sabbir.c@example.dev",
      linkedin_github_url: null,
      years_of_experience: 1.5,
      strongest_project:
        "Built retail POS billing dashboard in PHP and MySQL.",
      education: "BBA in Management Information Systems",
      extracted_skills: ["PHP", "MySQL", "HTML", "CSS", "Excel"],
      semantic_similarity: 38.0,
      rubric_score: 44.0,
      match_score: 42.5,
      technical_score: 0.0,
      final_score: 17.0,
      matched_strengths: [
        "Basic relational SQL familiarity",
        "Experience shipping CRUD business forms",
        "Clear client communication in past roles",
      ],
      missing_gaps: [
        "No Python, FastAPI, or async backend systems experience",
        "No AI APIs or vector database background",
      ],
      ai_reasoning_summary:
        "Filtered automatically below the 70-point CV gate; core stack does not align with Python/AI role.",
      ai_latency_ms: 1920,
      stage: "Applied",
      has_resume_pdf: false,
      assessment_status: null,
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: null,
      grading_feedback: null,
      question_evaluations: [],
      created_at: ts(12),
    },
  ];

  const fullstackCandidates: LeaderboardCandidate[] = [
    {
      id: "22222222-2222-4222-8222-222222222207",
      candidate_name: "Farhana Kabir",
      candidate_email: "farhana.kabir@example.dev",
      linkedin_github_url: "https://github.com/farhana-ui",
      years_of_experience: 4.5,
      strongest_project:
        "Led Next.js App Router + Supabase SSR migration for a B2B invoicing SaaS.",
      education: "B.Sc. in CSE, BRAC University",
      extracted_skills: [
        "TypeScript",
        "Next.js",
        "React",
        "Tailwind CSS",
        "Supabase",
        "PostgreSQL",
      ],
      semantic_similarity: 90.0,
      rubric_score: 91.0,
      match_score: 90.8,
      technical_score: 92.0,
      final_score: 91.5,
      matched_strengths: [
        "Deep Next.js App Router server/client boundary mastery",
        "Production @supabase/ssr cookie session handling",
        "Clean accessible component systems in Tailwind CSS",
      ],
      missing_gaps: [
        "Less Python FastAPI backend authoring",
        "Limited Playwright E2E suite history",
      ],
      ai_reasoning_summary:
        "Top-tier Next.js product engineer with crisp SSR security hygiene and UI craftsmanship.",
      ai_latency_ms: 2210,
      stage: "Shortlisted",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 540,
      grading_feedback:
        "Outstanding understanding of SSR cookie refresh, XSS safety, and optimistic UI error recovery.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "Why must Supabase Service Role keys never be read in Client Components or NEXT_PUBLIC env vars?",
          answer:
            "NEXT_PUBLIC variables are bundled into browser JS, letting any user bypass RLS and read/write every tenant's rows.",
          score: 94.0,
          critique: "Exact security reasoning.",
        },
        {
          question_id: 2,
          question:
            "How do you keep a countdown timer synced across browser refreshes in Next.js?",
          answer:
            "Fetch server-stored started_at timestamp and compute remaining = limit - (now - started_at), ticking locally while trusting server validation on submit.",
          score: 92.0,
          critique: "Clean client-server clock reconciliation.",
        },
        {
          question_id: 3,
          question:
            "How do you avoid layout flashes while fetching employer leaderboard data?",
          answer:
            "Render fixed-height skeleton table rows matching final column widths during initial fetch.",
          score: 90.0,
          critique: "Solid UX polish.",
        },
      ],
      created_at: ts(19),
    },
    {
      id: "22222222-2222-4222-8222-222222222208",
      candidate_name: "Liam O'Connor",
      candidate_email: "liam.oconnor@example.dev",
      linkedin_github_url: "https://github.com/liam-ts",
      years_of_experience: 3.5,
      strongest_project:
        "Built real-time collaborative Kanban board with Next.js and Tailwind.",
      education: "B.Eng. Software Engineering, Dublin City University",
      extracted_skills: [
        "TypeScript",
        "React",
        "Next.js",
        "Tailwind CSS",
        "Node.js",
      ],
      semantic_similarity: 82.5,
      rubric_score: 84.0,
      match_score: 83.6,
      technical_score: 84.0,
      final_score: 83.8,
      matched_strengths: [
        "Strong TypeScript strict typing and React state architecture",
        "Responsive Tailwind design systems",
        "Clean REST API integration patterns",
      ],
      missing_gaps: [
        "Limited Supabase RLS familiarity",
        "No AI workflow UX polling/streaming listed",
      ],
      ai_reasoning_summary:
        "Strong TypeScript/React fundamentals with solid practical frontend testing instincts.",
      ai_latency_ms: 2340,
      stage: "Completed",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 1,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 660,
      grading_feedback:
        "Well-reasoned answers across TypeScript safety and React effect cleanup.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "How do you avoid memory leaks or stale updates in async useEffect hooks?",
          answer:
            "Use an AbortController or mounted boolean flag inside the cleanup return function.",
          score: 86.0,
          critique: "Clean and idiomatic React.",
        },
        {
          question_id: 2,
          question:
            "How would you prevent double-submission when uploading a 4MB PDF?",
          answer:
            "Disable the submit button immediately on submit state transition and guard server-side with unique constraints.",
          score: 84.0,
          critique: "Good client + server idempotency.",
        },
        {
          question_id: 3,
          question:
            "How do you structure Next.js route layouts so candidates never see employer navigation?",
          answer:
            "Split marketing/candidate routes from protected dashboard layouts using Next.js route groups or conditional headers.",
          score: 82.0,
          critique: "Accurate App Router architecture.",
        },
      ],
      created_at: ts(16),
    },
    {
      id: "22222222-2222-4222-8222-222222222209",
      candidate_name: "Mehedi Hasan",
      candidate_email: "mehedi.hasan@example.dev",
      linkedin_github_url: "https://github.com/mehedi-web",
      years_of_experience: 2.5,
      strongest_project:
        "Built React e-commerce storefront with Redux Toolkit and Stripe.",
      education: "B.Sc. in CSE, Jahangirnagar University",
      extracted_skills: [
        "React",
        "TypeScript",
        "JavaScript",
        "Tailwind CSS",
        "Stripe",
      ],
      semantic_similarity: 75.0,
      rubric_score: 76.0,
      match_score: 75.8,
      technical_score: 77.0,
      final_score: 76.5,
      matched_strengths: [
        "Clean React component skills and Stripe checkout integration",
        "Responsive Tailwind CSS layouts",
        "TypeScript experience",
      ],
      missing_gaps: [
        "Less App Router Server Components experience",
        "No Supabase SSR middleware experience",
      ],
      ai_reasoning_summary:
        "Promising product engineer with strong frontend polish ready for onboarding on SSR patterns.",
      ai_latency_ms: 2560,
      stage: "Completed",
      has_resume_pdf: false,
      assessment_status: "graded",
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: 680,
      grading_feedback:
        "Honest, hand-typed answers; clear potential with minor gaps in Next.js server caching.",
      question_evaluations: [
        {
          question_id: 1,
          question:
            "Explain when to mark a component 'use client' in Next.js App Router.",
          answer:
            "Only when using browser APIs, event handlers, or React hooks like useState/useEffect.",
          score: 80.0,
          critique: "Clear and concise.",
        },
        {
          question_id: 2,
          question:
            "How do you display progress feedback during a 5-second AI API call?",
          answer:
            "Show an optimistic multi-step checklist updating as phases complete or progress.",
          score: 78.0,
          critique: "Good UX intuition.",
        },
        {
          question_id: 3,
          question:
            "How does Supabase cookie-based SSR differ from localStorage JWTs?",
          answer:
            "HTTP cookies are readable on the server so pages can verify sessions before rendering.",
          score: 73.0,
          critique: "Correct fundamental distinction.",
        },
      ],
      created_at: ts(11),
    },
    {
      id: "22222222-2222-4222-8222-222222222210",
      candidate_name: "Rohan Verma",
      candidate_email: "rohan.verma@example.dev",
      linkedin_github_url: null,
      years_of_experience: 2.0,
      strongest_project:
        "WordPress + WooCommerce agency theme customizations.",
      education: "B.Tech in IT",
      extracted_skills: [
        "WordPress",
        "PHP",
        "JavaScript",
        "jQuery",
        "Bootstrap",
      ],
      semantic_similarity: 46.0,
      rubric_score: 48.0,
      match_score: 47.5,
      technical_score: 0.0,
      final_score: 19.0,
      matched_strengths: [
        "Basic HTML/CSS and responsive styling experience",
        "Delivered client marketing sites on deadlines",
        "Familiar with web deployment",
      ],
      missing_gaps: [
        "No TypeScript, React, or Next.js App Router experience",
        "No Supabase or modern SaaS state management",
      ],
      ai_reasoning_summary:
        "Screened below 70-point threshold; background focuses on WordPress rather than TypeScript/Next.js.",
      ai_latency_ms: 1880,
      stage: "Applied",
      has_resume_pdf: false,
      assessment_status: null,
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      time_taken_seconds: null,
      grading_feedback: null,
      question_evaluations: [],
      created_at: ts(8),
    },
  ];

  const jobs: EmployerJob[] = [
    {
      id: DEMO_JOB_BACKEND_ID,
      employer_id: DEMO_EMPLOYER_ID,
      company_name: DEMO_COMPANY_NAME,
      title: "Senior Backend & AI Engineer",
      department: "Platform & Applied AI",
      experience_level: "Senior",
      location: "Remote (Global / Dhaka Overlap)",
      salary_range: "$85k - $120k / yr",
      employment_type: "Full-time",
      calendly_url: null,
      description:
        "Design and scale VeltrixHire's high-concurrency FastAPI services, pgvector semantic matching pipelines, and deterministic Gemini Structured Output workflows. You will own multi-tenant PostgreSQL RLS security, PDF ingestion reliability, and automated evaluation telemetry.",
      required_skills: [
        "Python",
        "FastAPI",
        "PostgreSQL",
        "pgvector",
        "Gemini API",
        "Docker",
      ],
      is_active: true,
      applicant_count: backendCandidates.length,
      qualified_count: 5,
      created_at: ts(48),
    },
    {
      id: DEMO_JOB_FULLSTACK_ID,
      employer_id: DEMO_EMPLOYER_ID,
      company_name: DEMO_COMPANY_NAME,
      title: "Full-Stack Next.js Product Engineer",
      department: "Product Engineering",
      experience_level: "Mid-Senior",
      location: "Remote / Hybrid (Dhaka)",
      salary_range: "$65k - $95k / yr",
      employment_type: "Full-time",
      calendly_url: null,
      description:
        "Build crisp, low-latency B2B hiring dashboards, distraction-free proctored assessment rooms, and public candidate portals using Next.js App Router, TypeScript, Tailwind CSS, and Supabase SSR.",
      required_skills: [
        "TypeScript",
        "Next.js",
        "React",
        "Tailwind CSS",
        "Supabase",
        "REST APIs",
      ],
      is_active: true,
      applicant_count: fullstackCandidates.length,
      qualified_count: 3,
      created_at: ts(36),
    },
  ];

  const leaderboards: Record<string, LeaderboardData> = {
    [DEMO_JOB_BACKEND_ID]: {
      job_id: DEMO_JOB_BACKEND_ID,
      job_title: "Senior Backend & AI Engineer",
      company_name: DEMO_COMPANY_NAME,
      summary: makeSummary(backendCandidates),
      candidates: backendCandidates,
    },
    [DEMO_JOB_FULLSTACK_ID]: {
      job_id: DEMO_JOB_FULLSTACK_ID,
      job_title: "Full-Stack Next.js Product Engineer",
      company_name: DEMO_COMPANY_NAME,
      summary: makeSummary(fullstackCandidates),
      candidates: fullstackCandidates,
    },
  };

  return {
    company_name: DEMO_COMPANY_NAME,
    plan_tier: "pro_monthly",
    read_only: true,
    jobs,
    leaderboards,
  };
}
