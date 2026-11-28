# Changelog

All notable changes to **JobSeekeR™** are documented here.

The format follows Keep a Changelog and Semantic Versioning.

## [Unreleased]

### Added

- **Portable Per-User Configuration (`jobseeker-config.v1.json`)**: Added dependency-free validation/template contract (`src/lib/schemas/userConfig.ts`), export endpoint (`GET /api/profile/config`), atomic import/pivot endpoint (`POST /api/profile/config/import`), transactional application service (`src/lib/services/profilePivot.ts`), and UI panel (`ConfigImportExportPanel`).
- **Complete Career Pivot & Non-Fabricating CV Converter**: Added `src/intelligence/pivot/cvPivotEngine.ts`, `POST /api/profile/pivot-cv`, and `CvPivotConverter` allowing any candidate to reframe uploaded CV evidence using user-declared tools (e.g., `ScaffCalc`, `SolidWorks`) and strictly user-entered qualifications without credential fabrication.
- **Unapplied-Only Feed Reset & Document Deletion**: Added `replaceProfile` / `resetFeed` / `triggerScan` controls on `PUT /api/profile` (deleting only `NEW` `JobAd` rows with zero applications while preserving `SAVED`, `APPLIED`, and `Application` history), `mode=append|replace` + custom `knownKeywords` on `POST /api/documents/upload`, and `DELETE /api/documents/[id]`.
- **Additive PostgreSQL Migration & ADR-005**: Added idempotent migration `prisma/migrations/20261128000000_add_territory_ownership_and_profile_active/migration.sql` (`SearchTerritory.userAccountId`, `SearchProfile.isActive`, neutralized schema defaults), `docs/architecture/ADR-005-dynamic-user-config-career-pivot-and-tenant-isolation.md`, and milestone documentation (`docs/milestones/2026-11-28-dynamic-user-config-and-career-pivot.md`).
- **Regression & Edge-Case Tests**: Added multi-user isolation, export-pivot-restore rollback, oversized/malformed config rejection, cross-user document deletion isolation, user `mustHave`/`exclude` gating, non-fabrication CV pivot, and out-of-transaction `JobAdSource` tests (`user_config_pivot.test.ts`, `cvPivotEngine.test.ts`, `identity.test.ts`, `postgresql_integration.test.ts`).

### Changed

- **Zero Hardcoded Persona/Domain Defaults**: Removed hardcoded engineering roles, skills, cities, and fallback queries from registration (`POST /api/auth`), V2 seeding (`ensureV2ProfilesExist`), Swedish scrapers (`jobtech.ts`, `linkedin.ts`), document parser (`docParser.ts`), URL importer (`POST /api/jobs/import-url`), assessment defaults (`evaluator.ts`, `evidence.ts`, `matcher.ts`), UI tabs/wizards, and `prisma/seed.ts`.
- **User-Scoped Scraping & Tenant Isolation**: Extracted `runUserScopedScrape` (`src/lib/services/userScrapeService.ts`), required evaluation prior to persistence in `processScrapedVacancy`, removed `userAccountId: null` feed leakage on `/api/jobs` and `/api/applications`, and moved `upsertJobAdSourceSafe` outside `$transaction` in `resolveCanonicalJob`.
- **SQLite Final Retirement & Node 24 Alignment**: Standardized runtime, CI (`.github/workflows/main.yml`), `package.json` (`engines.node: "24.x"`, `@types/node: "^24"`), PR templates, and documentation on PostgreSQL + Node 24 LTS.

### Security & Dependencies

- **Security Patches (Zero New Dependencies)**: Updated existing packages `next` (`16.3.6` → `16.4.6`), `eslint-config-next` (`16.3.6` → `16.4.6`), and `vitest` (`4.1.11` → `4.1.12`) and refreshed transitive packages via `npm audit fix`, reducing `npm audit` findings from `18` (`1` critical, `8` high, `9` moderate) to `4` dev-CLI-only high findings inside `prisma@6.19.3` (`@prisma/config`), which remains pinned to avoid a breaking Prisma 7/8 major change.

### Documentation & Verification (Prior Mainline Baseline)

- Reconciled public documentation with the current PostgreSQL-backed authenticated web architecture.
- Clarified that SQLite remains a local/desktop deployment option rather than the universal production database.
- Documented the Phase 5 canonical identity, deduplication and concurrency milestone.
- Recorded the current repository verification baseline: 33 test files and 118 tests passing, with PostgreSQL integration coverage included.
- Explicitly separated GitHub/CI verification from live-production verification.

## [1.0.1]

Current package version in package.json.

The 1.0.1 release line includes the post-1.0 platform architecture and engineering work present in the repository.

## [Unreleased] — Dependency Maintenance Checkpoint

### Changed

- **Next.js**: Updated from `16.2.11` to `16.3.6`.
- **eslint-config-next**: Updated from `16.2.11` to `16.3.6`.
- **Vitest**: Updated from `3.2.7` to `4.1.11`.
- **Vitest configuration**: Renamed `vitest.config.ts` to `vitest.config.mts` and replaced `__dirname` with `import.meta.dirname` for forward-compatible ESM configuration.
- **Transitive dependencies**: Applied non-breaking fixes through `npm audit fix`.

### Validation

- **Production build**: Passed with Next.js `16.3.6`.
- **TypeScript**: `npx tsc --noEmit` passed.
- **Test suite**: 32 test files passed; 108 tests passed, 10 skipped.
- **Dependency audit**: Reduced reported vulnerabilities from 11 to 3 high-severity findings.

### Known Dependency Exception

- **Prisma `6.19.3`** remains unchanged.
- The remaining `deepmerge-ts` advisory is transitive through `@prisma/config@6.19.3`.
- `npm audit fix --force` was deliberately not used because npm proposes a Prisma `6.12.0` change rather than a controlled security migration.
- Prisma migration will be evaluated separately before the next major database/domain architecture change.

## [2.0.0] - 2026-08-04

### Added & Architecture Overhaul

- AXIS JobSeekeR Intelligence Framework v2.0: shifted platform focus from AI content generation to an authentic, human-centred Decision Support Platform ("AI assists. Humans decide.").
- Phase 0 & 1: competency domain model and graph engine.
- Phase 2: opportunity intelligence engine with five-tier opportunity classification.
- Phase 3: positioning intelligence engine.
- Phase 4: application coaching engine with non-fabrication guarantee and XSS sanitization.
- Phase 5: decision support engine.
- Peer Review & Architecture Guide.
- Independent Vitest unit test suites and the original 8-dimension QA audit.

## [1.0.2] - 2026-08-03

### Added & Improved

- Mobile responsive navigation.
- Mobile menu drawer and navigation actions.
- Application-wide interactive button hover and active design system.

### Fixed

- Mobile viewport overflow.

## Versioning Note

Some architecture and milestone documents use milestone/phase terminology rather than package-version terminology. These are deliberately retained as engineering history. The package version in package.json is the authoritative application version.
