# JobSeekeR™ Release & Verification Checklist

This is the current release-verification record. Older v1.0 checklist claims are historical and are not current release status.

## Pre-Release Verification Checkpoint — November 28, 2026 (`feat/dynamic-user-config-and-pivot`)

- **Prisma Schema & Client (`v6.19.3`):** `npx prisma validate && npx prisma generate` passed.
- **Offline Unit Test Suite (`vitest v4.1.12`):** `npm test` — **53 test files passed (53); 300 tests passed (300); 0 failed** (`user_config_pivot.test.ts` 6/6, `cvPivotEngine.test.ts` 2/2, `identity.test.ts` 12/12; excludes the 4 PostgreSQL integration/deduplication files per `package.json`, where `postgresql_integration.test.ts` now contains 5 integration tests including Test 5 for `SearchTerritory` ownership, `SearchProfile.isActive`, and transactional career-pivot isolation).
- **TypeScript & Production Build:** `npx tsc --noEmit` (0 errors under `@types/node@^24`) and `npm run build` (`Next.js 16.4.6 --webpack`) passed cleanly.
- **Security Audit (`npm audit`):** Zero Critical or Moderate advisories and zero production runtime `next` advisories remaining; `4` dev-CLI High advisories remain in `prisma@6.19.3` (`@prisma/config`).
- **Pending Verification Gates (Required Before Live Vercel Release):**
  - [x] Docker PostgreSQL integration rehearsal (`scripts/docker_gate3_runner.sh` / `npm run test:integration`) PASSED on 2026-11-28 against disposable `127.0.0.1:15433/jobseeker_ci` (`8/8` migrations deployed including `20261128000000_add_territory_ownership_and_profile_active`; `[INTEGRATION GATE PASSED] All required suites verified.` across `postgresql_integration.test.ts`, `deduplication.test.ts`, `job_ad_source.test.ts`, and `user_session_postgresql_integration.test.ts`; clean teardown verified).
  - [ ] GitHub Issue & PR created on `feat/dynamic-user-config-and-pivot` with GitHub Actions CI green on Node 24 + PostgreSQL 16.
  - [ ] Vercel Preview smoke test (isolated dual accounts, JSON config import/export, CV pivot, and real `.pdf` upload extraction).
  - [ ] Neon production snapshot taken, `npx prisma migrate deploy` executed on production PostgreSQL, fallback Git tag created on `main`, and live post-deploy check recorded.
- **Rollback Readiness:** Migration `20261128000000_add_territory_ownership_and_profile_active` is strictly additive (`SearchTerritory.userAccountId` nullable, `SearchProfile.isActive` defaults `true`), allowing instant Vercel deployment rollback without schema breakage.

## Implementation Verification Baseline — September 6, 2026

The Phase 5 implementation baseline at commit `7afefa2` was verified with:

- TypeScript: `npx tsc --noEmit` — 0 errors.
- Repository tests: **33 test files passed; 118 tests passed; 0 skipped; 0 failed.**
- PostgreSQL integration coverage is included in the repository test suite.
- GitHub Actions: the workflow run for commit `7afefa2` completed successfully.
- Local production build: `npm run build` completed successfully in the verified run.
- The working tree was clean after the verified run and the PostgreSQL fixture repair was committed.

Documentation-only reconciliation commits followed on September 7, 2026 and also passed CI. They did not change the implementation verification baseline above.

## Production Verification Boundary

Automated CI verifies the committed repository in the CI environment. It does **not** establish that the same commit is currently serving the live production application.

A production release is fully accepted only after independently verifying the deployed commit and exercising the live persistence and authentication paths.

## Historical v1.0 Record

The original v1.0 release-candidate checklist remains historical documentation. The repository version is now `1.0.1`; the old `1.0.0` checklist must not be interpreted as the current package-version record.

## Release Discipline

Record the commit SHA, CI result, build result, test totals, database/schema verification where applicable, and separate live-production verification evidence for each production release.
