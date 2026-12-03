# VeltrixHire — Technical Stack & Context-Lock Rules

All AI assistants and contributors working in this repository MUST follow these pinned versions, conventions, and architectural boundaries.

## 1. Branding & Configuration
- **App Name**: `VeltrixHire`
- Store and read brand name from `NEXT_PUBLIC_APP_NAME` (frontend) and `APP_NAME` (backend), defaulting to `"VeltrixHire"`.

## 2. Frontend (`/frontend`)
- **Framework**: Next.js (App Router, TypeScript strict mode)
- **Styling**: Tailwind CSS v4 (`@import "tailwindcss";` in `app/globals.css`)
- **Auth & Data Client**: `@supabase/supabase-js` + `@supabase/ssr` (`createBrowserClient` in `lib/supabase/client.ts`, `createServerClient` in `lib/supabase/server.ts`)
- **Request Proxy**: Next.js 16 `proxy.ts` convention (or `middleware.ts` if downgraded) — always check installed Next.js version in `frontend/package.json` before modifying.
- **Env Vars**:
  - `NEXT_PUBLIC_APP_NAME`
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (also compatible with Supabase anon key)
  - `NEXT_PUBLIC_API_URL` (FastAPI base URL, default `http://127.0.0.1:8000`)

## 3. Backend (`/backend`)
- **Runtime**: Python 3.12 managed by `uv` (never rely on system Python 3.8)
- **Framework**: FastAPI (`async def` route handlers) + Uvicorn
- **Validation & Settings**: Pydantic v2 (`pydantic>=2.9`, `pydantic-settings`)
- **PDF Parsing**: `pymupdf` (`import fitz`)
- **AI SDK**: Official Google GenAI SDK (`google-genai`, `from google import genai`)
  - **Structured Output / Reasoning Model**: `gemini-2.5-flash` (configurable via `GEMINI_FLASH_MODEL`) using `response_mime_type="application/json"` and `response_schema=<PydanticModel>`
  - **Embeddings Model**: `gemini-embedding-001` (configurable via `GEMINI_EMBEDDING_MODEL`) with `output_dimensionality=768` and L2 normalization before storage in `pgvector`
- **Database Client**: `supabase` (`supabase-py`) using `SUPABASE_SERVICE_ROLE_KEY` strictly on the backend
- **Testing**: `pytest` + `httpx` (`fastapi.testclient.TestClient`)

## 4. Database & Vector Store (`/supabase`)
- **Platform**: Supabase (PostgreSQL + `pgvector` + Supabase Auth + Supabase Storage)
- **Vector Column Dimension**: `vector(768)` across `jobs.job_embedding` and `applications.resume_embedding`
- **Security**:
  - Row Level Security (RLS) enabled on `jobs` and `applications`
  - Never expose `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` to `/frontend` or browser clients
  - Employer API routes must validate the Supabase user JWT and verify `employer_id == user.id`

## 5. Coding Rules
1. Do not introduce mock business logic disguised as production code; keep Day-1 stubs explicitly scoped to health checks and navigation scaffolding.
2. Keep frontend and backend `.env*` files gitignored; maintain accurate `.env.example` / `.env.local.example` templates.
3. Validate external inputs at API boundaries with Pydantic schemas (`backend`) and TypeScript types (`frontend`).
