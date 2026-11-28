import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Intentionally neutral database bootstrap script.
 * JobSeekeR-OSS never seeds hardcoded professions, skills, cities, or unowned profiles;
 * each user initializes an empty profile upon registration or imports a portable
 * `jobseeker-config.v1.json` via `POST /api/profile/config/import`.
 */
async function main() {
  await prisma.$connect();
  console.log(
    "Database connection verified. No hardcoded profiles or domain defaults seeded; configure each user via registration, UI onboarding, or POST /api/profile/config/import."
  );
}

main()
  .catch((e) => {
    console.error("Failed to verify database connectivity during seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
