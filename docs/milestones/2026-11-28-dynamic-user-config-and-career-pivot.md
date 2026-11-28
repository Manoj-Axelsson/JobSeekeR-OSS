# Milestone — Dynamic Per-User Configuration, Complete Career Pivot & Multi-Tenant Isolation

## Summary

| Property | Value |
|---|---|
| Milestone Status | **VERIFIED LOCALLY (UNIT + DOCKER POSTGRESQL GATE 3) — PENDING GITHUB CI, PREVIEW & PRODUCTION CUTOVER** |
| Feature Branch | `feat/dynamic-user-config-and-pivot` |
| Target Integration Branch | `main` |
| Architecture Decision Record | [ADR-005](../architecture/ADR-005-dynamic-user-config-career-pivot-and-tenant-isolation.md) |
| Database Migration | `prisma/migrations/20261128000000_add_territory_ownership_and_profile_active/migration.sql` |

This milestone removes hardcoded persona/profession assumptions from the JobSeekeR™ runtime, enables any authenticated user to load or export an isolated configuration file (`jobseeker-config.v1.json`) or execute a complete career transition in Sweden (Phase 1) without losing historical application records, and repairs cross-account isolation and concurrency boundaries across the PostgreSQL persistence layer.

---

## 1. Objectives & Problem Solved

1. **Arbitrary Multi-User Configs:** Different users (e.g., Neurosurgeon, Car Mechanic, Scaffolder Planner) can load distinct `jobseeker-config.v1.json` files backed by isolated database records, search terms, territories, and qualifications.
2. **Complete Career Pivoting Without Residue:** An existing registered user (e.g., Systems Developer pivoting to Scaffolder Planner using `ScaffCalc` and `SolidWorks`) can replace their active profile, skills, user-entered qualifications, search tracks, and unapplied `NEW` feed jobs cleanly while strictly retaining `SAVED`, `APPLIED`, and `Application` records.
3. **Zero Hardcoded Parameters & User-Entered Qualifications:** Removed hardcoded role, skill, city, and fallback search strings from registration, V2 seeding, scrapers, URL importer, document parser, assessment defaults, UI components, and `prisma/seed.ts`.
4. **Evidence-Based Non-Fabricating CV Conversion:** Added a deterministic + optional LLM CV Pivot Converter that surfaces verifiable transferable experience and user-declared tools without fabricating unheld credentials.
5. **Security & Runtime Maintenance:** Applied non-breaking Next.js (`16.4.6`) and Vitest (`4.1.12`) security updates with zero new dependencies, aligned Node 24 LTS across local/CI/`@types/node`, and finalized SQLite retirement across repository documentation.

---

## 2. Architecture & Data Flow

```
User JSON Config / CV Pivot UI / Profile Form
   │
   ├─► validateUserSearchConfig (src/lib/schemas/userConfig.ts)  [Phase 1: Sweden "SE", size/type guards]
   │
   ├─► applyUserConfiguration (src/lib/services/profilePivot.ts) [Atomic $transaction]
   │      ├─ Upserts user-owned SearchTerritory & CareerProfile (qualifications, skills, roles)
   │      ├─ Replaces or appends active SearchProfile tracks
   │      └─ Deletes ONLY { userAccountId, status: "NEW", applications: { none: {} } }
   │
   └─► runUserScopedScrape(userId) (src/lib/services/userScrapeService.ts)
          ├─ Skips external queries if user has 0 configured search terms
          ├─ Queries JobTech + LinkedIn + Webbjobb strictly for user terms (SE)
          ├─ processScrapedVacancy evaluates exclude/mustHave/territory/score BEFORE write
          └─ resolveCanonicalJob writes user-owned JobAd inside tx + JobAdSource outside tx
```

---

## 3. Delivered Surface Inventory

- **Schema & Migration:** `prisma/schema.prisma`, `prisma/migrations/20261128000000_add_territory_ownership_and_profile_active/migration.sql`, `prisma/seed.ts` (neutralized).
- **Schema Validation & Services:** `src/lib/schemas/userConfig.ts`, `src/lib/services/profilePivot.ts`, `src/lib/services/userScrapeService.ts`, `src/lib/services/scraperEvaluator.ts`, `src/lib/services/identity.ts`, `src/lib/services/jobtech.ts`, `src/lib/services/linkedin.ts`, `src/lib/services/docParser.ts`, `src/lib/services/matcher.ts`, `src/lib/services/pipeline/{seedV2,eligibility,scoring,classifier}.ts`.
- **Intelligence & Pivot Engine:** `src/intelligence/pivot/cvPivotEngine.ts`, `src/intelligence/assessment/{evaluator,evidence,requirements,intent,match,enrichmentEngine,candidatePositioning}.ts`.
- **API Endpoints:** `/api/profile/config` (`GET`), `/api/profile/config/import` (`POST`), `/api/profile/pivot-cv` (`POST`), `/api/profile` (`GET`/`PUT`), `/api/documents/upload` (`GET`/`POST`), `/api/documents/[id]` (`DELETE`), `/api/cron/scrape` (`GET`/`POST`), `/api/auth`, `/api/jobs`, `/api/jobs/import-url`, `/api/applications`.
- **UI Components:** `src/components/ConfigImportExportPanel.tsx`, `src/components/CvPivotConverter.tsx`, `src/components/tabs/CompetenceProfileTab.tsx`, `src/components/DocumentUploader.tsx`, `src/components/OnboardingWizard.tsx`, `src/app/page.tsx`.
- **Dependency & Node 24 Alignment:** `package.json` (`engines.node: "24.x"`, `next@16.4.6`, `eslint-config-next@16.4.6`, `vitest@4.1.12`, `@types/node@^24`), `package-lock.json`, `.github/workflows/main.yml` (`node-version: 24`).
- **Tests:** `src/lib/services/__tests__/user_config_pivot.test.ts`, `src/intelligence/pivot/__tests__/cvPivotEngine.test.ts`, `src/lib/services/__tests__/identity.test.ts`, `src/lib/services/__tests__/matcher.test.ts`, `src/lib/services/__tests__/account_scoping.test.ts`, `src/app/api/cron/scrape/__tests__/route.test.ts`, `src/lib/services/__tests__/postgresql_integration.test.ts`.

---

## 4. Verification Status & Explicit Boundaries

- **Offline / Mocked Checks (Verified Post-Edit on `feat/dynamic-user-config-and-pivot`):**
  - `npx prisma validate && npx prisma generate` (Prisma `6.19.3`) — passed.
  - `npm test` (`vitest v4.1.12`, mocked DB) — **53 test files passed (53), 300 tests passed (300), 0 failed**; excludes the 4 PostgreSQL integration/dedup files per `package.json`.
  - `npx tsc --noEmit` & `npm run build` (`Next.js 16.4.6`) — passed with 0 errors.
  - `npm audit`: reduced from 18 advisories (1 Critical, 8 High, 9 Moderate) to 4 High dev-CLI-only advisories (`prisma@6.19.3` → `@prisma/config`). Zero production runtime `next` advisories remain.
- **Docker PostgreSQL Gate 3 Rehearsal (Verified on Disposable Local PostgreSQL 16 `127.0.0.1:15433/jobseeker_ci`):**
  - `bash scripts/docker_gate3_runner.sh` exited `0` (`[GATE 3 COMPLETE]`): applied all `8` migrations (`npx prisma migrate deploy`, including `20261128000000_add_territory_ownership_and_profile_active`), passed `npm run test:integration` (`[INTEGRATION GATE PASSED] All required suites verified.` across `postgresql_integration.test.ts`, `deduplication.test.ts`, `job_ad_source.test.ts`, and `user_session_postgresql_integration.test.ts`), and tore down the container/network cleanly.
- **Pending Verification Required Before Vercel Production Cutover:**
  1. GitHub Issue creation, scoped commits on `feat/dynamic-user-config-and-pivot`, Draft PR, and GitHub Actions CI run on Node 24 + PostgreSQL 16.
  2. Vercel Preview smoke check (two isolated accounts, JSON import/export, CV pivot, real `.pdf` CV upload verification).
  3. Neon production DB backup/snapshot + pre-deploy `npx prisma migrate deploy`, fallback Git tag on `main`, merge to `main`, and live post-deploy verification check.
