-- Add SearchTerritory ownership and SearchProfile active state, and neutralize hardcoded legacy column defaults.
-- Additive and idempotent: safe to apply prior to application rollout without breaking prior app instances.

-- 1. SearchTerritory: Add userAccountId column, index, foreign key, and neutral defaults
ALTER TABLE "SearchTerritory" ADD COLUMN IF NOT EXISTS "userAccountId" TEXT;
ALTER TABLE "SearchTerritory" ALTER COLUMN "name" SET DEFAULT 'Sweden Territory';
ALTER TABLE "SearchTerritory" ALTER COLUMN "countries" SET DEFAULT '["SE"]';
ALTER TABLE "SearchTerritory" ALTER COLUMN "regions" SET DEFAULT '[]';
ALTER TABLE "SearchTerritory" ALTER COLUMN "municipalities" SET DEFAULT '[]';
ALTER TABLE "SearchTerritory" ALTER COLUMN "cities" SET DEFAULT '[]';

CREATE INDEX IF NOT EXISTS "SearchTerritory_userAccountId_idx" ON "SearchTerritory"("userAccountId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'SearchTerritory_userAccountId_fkey'
  ) THEN
    ALTER TABLE "SearchTerritory" ADD CONSTRAINT "SearchTerritory_userAccountId_fkey"
      FOREIGN KEY ("userAccountId") REFERENCES "UserAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. SearchProfile: Add isActive flag and neutral default track name
ALTER TABLE "SearchProfile" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SearchProfile" ALTER COLUMN "name" SET DEFAULT 'Primary Search';

-- 3. Neutralize remaining hardcoded persona/domain defaults on UserProfile, CareerProfile, and Application
ALTER TABLE "UserProfile" ALTER COLUMN "name" SET DEFAULT 'Candidate';
ALTER TABLE "UserProfile" ALTER COLUMN "headline" SET DEFAULT '';
ALTER TABLE "UserProfile" ALTER COLUMN "location" SET DEFAULT 'Sweden';
ALTER TABLE "UserProfile" ALTER COLUMN "languages" SET DEFAULT '';

ALTER TABLE "CareerProfile" ALTER COLUMN "headline" SET DEFAULT '';

ALTER TABLE "Application" ALTER COLUMN "resumeVersion" SET DEFAULT 'Primary CV';
