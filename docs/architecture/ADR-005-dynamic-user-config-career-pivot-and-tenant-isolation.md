# ADR-005: Dynamic Per-User Configuration, Complete Career Pivot & Multi-Tenant Isolation

- **Status:** Docker PostgreSQL Gate 3 passed locally — pending PR/CI review, Vercel Preview, and live production deployment verification
- **Date:** 2026-11-28
- **Extends / Supersedes:** Extends [ADR-002](../adr/ADR-002-production-persistence-and-account-ownership.md) and [ADR-004](ADR-004-decoupled-career-search-and-territory-domain-model.md); confirms complete runtime retirement of [ADR-001](ADR-001-local-first-architecture.md) SQLite fallback
- **Source of Truth:** Database structure is governed by [`prisma/schema.prisma`](../../prisma/schema.prisma) and [`prisma/migrations/20261128000000_add_territory_ownership_and_profile_active/migration.sql`](../../prisma/migrations/20261128000000_add_territory_ownership_and_profile_active/migration.sql)

---

## 1. Context & Problem Statement

Prior to this decision, the domain decoupling laid out in ADR-004 was only partially realized in runtime code and database scoping:

1. **Hardcoded Persona & Occupation Bias:** Account registration (`POST /api/auth`), V2 seeding (`ensureV2ProfilesExist`), URL import (`POST /api/jobs/import-url`), document parsing (`extractDocumentCompetencies`), legacy scrapers (`fetchSwedishJobs`, `fetchLinkedInSwedishJobs`), assessment defaults (`evidence.ts`, `matcher.ts`), and `prisma/seed.ts` injected hardcoded engineering/developer roles, skills (`React`, `TypeScript`, `Systems Engineering`), or Swedish cities into profiles and external search queries.
2. **No Per-User Portable Configuration or Full Domain Pivot:** Users could not load their own domain configuration file (e.g., medical specialist vs. automotive technician vs. scaffolding planner), nor replace an outdated career profile cleanly without carrying old roles/skills/unapplied feed items forward.
3. **Static Qualification Lists:** Statutory and trade credentials must be explicitly entered by each candidate rather than assumed or inferred dynamically from unrelated professions.
4. **Multi-User Database & Concurrency Hazards:** `SearchTerritory` lacked direct `userAccountId` ownership, `resolveCanonicalJob` placed `JobAdSource(source, externalId)` upserts inside `dbClient.$transaction(...)` (where a cross-account `23505` unique conflict aborts a user's `JobAd` PostgreSQL transaction with `25P02`), and `GET /api/jobs` / `GET /api/applications` still queried `userAccountId: null` records.
5. **Residual SQLite References:** Although PostgreSQL had already become the active schema engine, `src/lib/db.ts`, CI, and documentation still carried inconsistent SQLite fallback strings.

---

## 2. Architectural Decisions

### 2.1 Portable Configuration Contract (`jobseeker-config.v1.json`)

- **Schema & Validator:** [`src/lib/schemas/userConfig.ts`](../../src/lib/schemas/userConfig.ts) defines `UserSearchConfigV1`, `validateUserSearchConfig`, and `createBlankUserConfigTemplate` using dependency-free runtime TypeScript validation.
- **Zero-Hardcoding Invariant:** Empty search terms in `fetchSwedishJobs` (`src/lib/services/jobtech.ts`) and `fetchLinkedInSwedishJobs` (`src/lib/services/linkedin.ts`) return `[]` instead of falling back to hardcoded developer keywords. `runUserScopedScrape` (`src/lib/services/userScrapeService.ts`) exits early with an explicit setup prompt if a user has no search terms configured.
- **User-Entered Qualifications:** Qualifications, licenses, and certificates (`careerProfile.qualifications`) live exclusively as candidate-supplied entries across schema validation, API persistence (`GET/PUT /api/profile`, `POST /api/profile/config/import`), and opportunity assessment (`assessOpportunity`, `createCandidateEvidenceModel`).
- **Sweden Phase 1 Territorial Boundary:** `validateUserSearchConfig` and `applyUserConfiguration` enforce `territory.countries = ["SE"]` for Phase 1. Leaving `cities`, `municipalities`, and `regions` empty matches jobs nationwide across Sweden rather than imposing a default city (`src/lib/services/pipeline/eligibility.ts`).

### 2.2 Complete Career Pivot & Protected Feed Reset

- **Transactional Application (`applyUserConfiguration` in [`src/lib/services/profilePivot.ts`](../../src/lib/services/profilePivot.ts)):**
  - `pivotMode: "REPLACE"` updates `UserProfile` and `CareerProfile`, deletes and recreates `SearchProfile` tracks from the validated configuration, updates the user-owned `SearchTerritory`, and executes inside `$transaction`.
  - `pivotMode: "ADD_TRACK"` merges unique skills/qualifications/roles and appends active search tracks.
- **Unapplied-Only Feed Reset:** When `clearUnappliedFeed: true` (or `resetFeed: true` on `PUT /api/profile`), cleanup runs with:
  ```ts
  where: {
    userAccountId,
    status: "NEW",
    applications: { none: {} },
  }
  ```
  `SAVED` jobs, `APPLIED` jobs, and all `Application` history rows are strictly preserved across complete domain transitions (e.g., Systems Developer → Scaffolder Planner).

### 2.3 Evidence-Based, Non-Fabricating CV Pivot Engine

- **Engine & API:** [`src/intelligence/pivot/cvPivotEngine.ts`](../../src/intelligence/pivot/cvPivotEngine.ts) (`generateCvPivot`) and `POST /api/profile/pivot-cv` ([`src/app/api/profile/pivot-cv/route.ts`](../../src/app/api/profile/pivot-cv/route.ts)).
- **Deterministic Baseline + Optional AI Refinement:** Generates transferable evidence mappings across quantitative calculation, 3D CAD/spatial modeling, execution planning, quality/safety, material accounting, diagnostics, and team coordination grounded strictly in the candidate's uploaded CV text, structured experience, and user-declared tools (e.g., `ScaffCalc`, `SolidWorks`).
- **Non-Fabrication Invariant:** Neither deterministic assembly nor optional Gemini/OpenAI refinement may invent employers, dates, years of experience, software tools, or statutory credentials not present in `userDeclaredQualifications`. Explicit `verificationNotices` flag unentered requirements for manual candidate confirmation.

### 2.4 Multi-User Database Isolation & PostgreSQL Concurrency Boundaries

- **Account-Scoped Schema & Queries:**
  - `SearchTerritory.userAccountId` + `@@index([userAccountId])` (`onDelete: Cascade`) binds territory settings per user account.
  - `SearchProfile.isActive` controls active scan tracks per user.
  - `GET/PATCH/DELETE /api/jobs`, `GET/PATCH /api/applications`, `GET/POST /api/documents/upload`, and `DELETE /api/documents/[id]` filter strictly by the session-derived authenticated user (`OR: [{ userAccountId: user.id }]` / `userAccountId: user.id`), removing `userAccountId: null` bleed.
- **Evaluate Before Persisting:** `processScrapedVacancy` (`src/lib/services/scraperEvaluator.ts`) evaluates all active `SearchProfile` criteria (`exclude`, `mustHave`, territory, `minMatchScore`) *before* calling `resolveCanonicalJob`, preventing unmatched or excluded vacancies from being written to `JobAd`.
- **Per-User Scan Execution:** `runUserScopedScrape(userAccountId)` (`src/lib/services/userScrapeService.ts`) runs manual scans exclusively for the authenticated user and iterates scheduled `CRON_SECRET` scans independently per distinct active `userAccountId` (`src/app/api/cron/scrape/route.ts`).
- **Out-of-Transaction Provenance Resolution (`src/lib/services/identity.ts`):**
  - `resolveCanonicalJob` scopes in-process locks and PostgreSQL advisory locks (`pg_advisory_xact_lock`) by `${targetUserAccountId ?? "global"}::${canonicalHash}`.
  - `upsertJobAdSourceSafe` executes **after** `$transaction` completes so that concurrent ingestion of the same external `(source, externalId)` vacancy by two accounts cannot abort the second user's PostgreSQL `JobAd` write transaction with `25P02` if a `23505` unique constraint race occurs on `JobAdSource`.

### 2.5 PostgreSQL-Only Persistence, Security Patches & Runtime Alignment

- **SQLite Permanently Retired:** `src/lib/db.ts`, `prisma/seed.ts`, CI, PR templates, and architecture docs enforce PostgreSQL (`postgresql://` / `postgres://`) as the sole active engine. Historical `prisma/dev.db` and migration helper scripts remain offline/disconnected from runtime and CI pipelines.
- **Runtime Alignment:** `package.json` (`engines.node: "24.x"`, `@types/node: "^24"`) and `.github/workflows/main.yml` (`node-version: 24`) align local development, TypeScript compilation, and GitHub Actions on Node 24 LTS.
- **Security Patch Baseline (Zero New Dependencies):** Updated existing packages only (`next` & `eslint-config-next` to `16.4.6`, `vitest` to `4.1.12`) and refreshed `package-lock.json` via `npm audit fix`, clearing all Critical (`1 → 0`) and Moderate (`9 → 0`) audit findings while retaining `prisma@6.19.3` (remaining 4 High advisories are dev-CLI-only inside `@prisma/config`).

---

## 3. Failure, Deviation & Leak Diagnostic Map

If an issue is suspected after deployment or during maintenance, use this index to jump directly to the owning invariant and regression test:

| Symptom / Risk | Owning File & Symbol | Enforced Invariant | Regression Test / Check |
| :--- | :--- | :--- | :--- |
| One user's jobs, apps, docs, or territory appear under another user | `src/app/api/jobs/route.ts`, `src/app/api/applications/route.ts`, `src/app/api/documents/[id]/route.ts`, `src/lib/services/profilePivot.ts` | Session-derived `userAccountId` filters; zero `userAccountId: null` bleed | `user_config_pivot.test.ts` (Tests 3, 6), `account_scoping.test.ts`, `account_ownership_security.test.ts`, `postgresql_integration.test.ts` (Tests 3, 5) |
| Legacy developer keywords (`React`, `TypeScript`, `engineer`) appear in scans or onboarding | `src/app/api/auth/route.ts`, `src/lib/services/pipeline/seedV2.ts` (`ensureV2ProfilesExist`), `src/lib/services/jobtech.ts`, `src/lib/services/linkedin.ts`, `src/app/api/jobs/import-url/route.ts`, `prisma/seed.ts` | Empty profiles/keywords stay empty; scrapers return `[]` on empty terms; URL importer reads user DB profile | `user_config_pivot.test.ts` (Tests 2, 4), `account_scoping.test.ts` |
| Old `NEW` jobs remain after profile pivot or `SAVED`/`APPLIED` jobs vanish | `src/lib/services/profilePivot.ts` (`applyUserConfiguration`), `src/app/api/profile/route.ts` (`PUT`) | Delete only `{ userAccountId, status: "NEW", applications: { none: {} } }` when `clearUnappliedFeed`/`resetFeed` is true | `user_config_pivot.test.ts` (Test 4), `postgresql_integration.test.ts` (Test 5) |
| Non-Sweden config imported or empty city list filters out Swedish jobs | `src/lib/schemas/userConfig.ts` (`validateUserSearchConfig`), `src/lib/services/pipeline/eligibility.ts` (`evaluateEligibility`) | Phase 1 rejects `countries !== ["SE"]`; empty `cities`/`municipalities`/`regions` yields `inTerritory = true` for Sweden | `user_config_pivot.test.ts` (Test 1), `pipeline.test.ts` |
| Unheld certifications/licenses fabricated in converted CV or `exclude`/`mustHave` ignored | `src/intelligence/pivot/cvPivotEngine.ts` (`generateCvPivot`), `src/intelligence/assessment/evaluator.ts` (`assessOpportunity`) | Credentials come solely from `userDeclaredQualifications`; `exclude` discards (`DISCARDED`), missing `mustHave` fails (`INELIGIBLE`) | `cvPivotEngine.test.ts` (Tests 1, 2), `user_config_pivot.test.ts` (Test 6) |
| Prisma `P2022` column-not-found (`userAccountId` / `isActive`) after deploy | `prisma/schema.prisma`, `prisma/migrations/20261128000000_add_territory_ownership_and_profile_active/migration.sql` | Versioned additive SQL migration must be applied to PostgreSQL prior to serving the new build | `npx prisma migrate deploy` (Docker Gate 3) / `.github/workflows/main.yml` |
| Concurrent multi-user scan fails on `JobAdSource(source, externalId)` unique collision (`25P02`) | `src/lib/services/identity.ts` (`resolveCanonicalJob`, `upsertJobAdSourceSafe`) | Advisory locks scoped by `${userAccountId}::${canonicalHash}`; provenance upsert executes outside `$transaction` | `identity.test.ts` (Test 12), `job_ad_source.test.ts`, `deduplication.test.ts` |
| Uploaded `.json` config malformed or `> 1 MB` corrupts profile | `src/app/api/profile/config/import/route.ts` (`POST`), `src/lib/schemas/userConfig.ts` | Validates size (`MAX_CONFIG_BYTES`), JSON syntax, and full schema before any DB transaction begins | `user_config_pivot.test.ts` (Test 6) |
| Uploaded PDF throws in `pdf-parse` or misses user's custom tools | `src/lib/services/docParser.ts` (`extractDocumentCompetencies`, `parseAndSaveDocument`), `next.config.ts` | Matches user `knownKeywords` + EN/SV clauses; dynamic ESM import with UTF-8 fallback (`serverExternalPackages: ["pdf-parse"]`) | `docParser.test.ts`, `user_config_pivot.test.ts` (Test 2) + manual `.pdf` smoke check |
| LLM API key absent/unavailable or timeout during CV pivot | `src/intelligence/pivot/cvPivotEngine.ts` (`tryAiRefinement`) | 12s timeout + strict JSON field guard gracefully falls back to `buildDeterministicPivot` (`engineMode: "deterministic"`) | `cvPivotEngine.test.ts` (Tests 1, 2) |

---

## 4. Fallback & Rollback Strategy (Multi-Layer)

To ensure deviations or unexpected regressions can be reversed safely without data loss:

1. **Zero-Downtime Additive Database Rollout & Instant App Rollback:**
   - Apply `20261128000000_add_territory_ownership_and_profile_active/migration.sql` **before** merging/deploying the application code.
   - Because `SearchTerritory.userAccountId` is nullable and `SearchProfile.isActive` defaults to `true`, the previous production commit remains 100% schema-compatible if instant Vercel deployment rollback is triggered.
2. **Pre-Release Git & PostgreSQL Checkpoints:**
   - Before merging the PR to `main`, create a lightweight fallback Git tag on `main` (e.g., `git tag pre-config-pivot-<date> <main-sha>`), and create a Neon PostgreSQL branch/snapshot before applying `prisma migrate deploy`.
   - **Emergency Offline Down-Migration SQL** (execute **only** after application code has already been rolled back to pre-ADR-005 code if full schema reversal is desired):
     ```sql
     ALTER TABLE "SearchProfile" DROP COLUMN IF EXISTS "isActive";
     ALTER TABLE "SearchTerritory" DROP CONSTRAINT IF EXISTS "SearchTerritory_userAccountId_fkey";
     DROP INDEX IF EXISTS "SearchTerritory_userAccountId_idx";
     ALTER TABLE "SearchTerritory" DROP COLUMN IF EXISTS "userAccountId";
     ```
3. **Per-User Profile Restore (`GET /api/profile/config` → `POST /api/profile/config/import`):**
   - Exporting `jobseeker-config.v1.json` before pivoting preserves exact skills, qualifications, search tracks, and territory settings. Re-importing that JSON with `pivotMode: "REPLACE"` restores the user's prior search state immediately. Because `SAVED`, `APPLIED`, and `Application` records are never purged by `clearUnappliedFeed`, tracked applications remain intact through both pivot and restore.
4. **External & AI Provider Fallback:**
   - `generateCvPivot` falls back deterministically (`engineMode: "deterministic"`) on missing keys, network errors, timeouts, or malformed model output. `runUserScopedScrape` isolates provider fetches (`fetchSwedishJobs`, `fetchLinkedInSwedishJobs`, `fetchWebbjobbVacancies`).

---

## Related Records

- [ADR-001 — Local-First Architecture (Superseded & Retired)](ADR-001-local-first-architecture.md)
- [ADR-002 — Production Persistence & Dual Account Ownership](../adr/ADR-002-production-persistence-and-account-ownership.md)
- [ADR-004 — Decoupled Career, Search & Territory Domain Model](ADR-004-decoupled-career-search-and-territory-domain-model.md)
- [Milestone — Dynamic Per-User Config, Career Pivot & Multi-Tenant Isolation (2026-11-28)](../milestones/2026-11-28-dynamic-user-config-and-career-pivot.md)
