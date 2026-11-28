## Description

Summary of the changes introduced in this Pull Request.

## Type of Change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Documentation update
- [ ] Accessibility enhancement

## Verification Checklist

- [ ] `npx tsc --noEmit` passes cleanly with 0 errors.
- [ ] `npm test` passes with zero failures.
- [ ] `npm run build` compiles successfully.
- [ ] Persistence boundaries are preserved: PostgreSQL is the sole active database engine with strict `UserAccount` ownership boundaries (SQLite retired).
- [ ] Additive migration and rollback/fallback path verified (no breaking schema changes without documented rollback).
- [ ] Accessibility requirements remain satisfied for changed user-facing interfaces.
