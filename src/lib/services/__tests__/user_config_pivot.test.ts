import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import {
  validateUserSearchConfig,
  createBlankUserConfigTemplate,
} from "@/lib/schemas/userConfig";
import { fetchSwedishJobs, jobTechAdToSourceVacancy } from "@/lib/services/jobtech";
import { extractDocumentCompetencies } from "@/lib/services/docParser";
import { ensureV2ProfilesExist } from "@/lib/services/pipeline/seedV2";

interface MockRecord {
  id: string;
  userAccountId?: string | null;
  [key: string]: unknown;
}

interface MockStore {
  userAccount: Map<string, MockRecord>;
  userSession: Map<string, MockRecord>;
  userProfile: Map<string, MockRecord>;
  careerProfile: Map<string, MockRecord>;
  searchProfile: Map<string, MockRecord>;
  searchTerritory: Map<string, MockRecord>;
  userDocument: Map<string, MockRecord>;
  jobAd: Map<string, MockRecord>;
  jobAdSearchProfile: Map<string, MockRecord>;
  jobAdSource: Map<string, MockRecord>;
  application: Map<string, MockRecord>;
  scanLog: Map<string, MockRecord>;
}

vi.mock("@/lib/db", () => {
  const store: MockStore = {
    userAccount: new Map<string, MockRecord>(),
    userSession: new Map<string, MockRecord>(),
    userProfile: new Map<string, MockRecord>(),
    careerProfile: new Map<string, MockRecord>(),
    searchProfile: new Map<string, MockRecord>(),
    searchTerritory: new Map<string, MockRecord>(),
    userDocument: new Map<string, MockRecord>(),
    jobAd: new Map<string, MockRecord>(),
    jobAdSearchProfile: new Map<string, MockRecord>(),
    jobAdSource: new Map<string, MockRecord>(),
    application: new Map<string, MockRecord>(),
    scanLog: new Map<string, MockRecord>(),
  };

  const matchOrFilter = (record: MockRecord, orList?: Array<Record<string, unknown>>) => {
    if (!orList || orList.length === 0) return true;
    return orList.some((cond) => {
      if ("userAccountId" in cond && record.userAccountId === cond.userAccountId) return true;
      if (
        "userAccount" in cond &&
        typeof cond.userAccount === "object" &&
        cond.userAccount !== null
      ) {
        const ua = store.userAccount.get(String(record.userAccountId || ""));
        const expectedEmail = (cond.userAccount as { email?: string }).email;
        if (ua && ua.email === expectedEmail) return true;
      }
      return false;
    });
  };

  const client: Record<string, unknown> & {
    _store: MockStore;
    $transaction?: (cb: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
  } = {
    _store: store,
    userAccount: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id) return store.userAccount.get(where.id) || null;
        if (where.email) {
          for (const u of store.userAccount.values()) {
            if (u.email === where.email) return u;
          }
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `usr_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { createdAt: new Date(), updatedAt: new Date(), ...data, id };
        store.userAccount.set(id, rec);
        return rec;
      }),
    },
    userSession: {
      findUnique: vi.fn(async ({ where }: { where: { sessionTokenHash?: string } }) => {
        if (!where.sessionTokenHash) return null;
        for (const sess of store.userSession.values()) {
          if (sess.sessionTokenHash === where.sessionTokenHash) {
            const userAccount = store.userAccount.get(String(sess.userAccountId)) || null;
            return { ...sess, userAccount };
          }
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `sess_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { createdAt: new Date(), updatedAt: new Date(), ...data, id };
        store.userSession.set(id, rec);
        return rec;
      }),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    userProfile: {
      findFirst: vi.fn(async ({ where }: { where?: { userAccountId?: string | null } } = {}) => {
        for (const p of store.userProfile.values()) {
          if (where?.userAccountId !== undefined && p.userAccountId !== where.userAccountId) {
            continue;
          }
          return p;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `up_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { createdAt: new Date(), updatedAt: new Date(), ...data, id };
        store.userProfile.set(id, rec);
        return rec;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const existing = store.userProfile.get(where.id);
          if (!existing) throw new Error("UserProfile not found");
          const updated: MockRecord = { ...existing, ...data, updatedAt: new Date() };
          store.userProfile.set(where.id, updated);
          return updated;
        }
      ),
    },
    careerProfile: {
      findFirst: vi.fn(
        async ({ where }: { where?: { id?: string; userAccountId?: string | null } } = {}) => {
          for (const cp of store.careerProfile.values()) {
            if (where?.id && cp.id !== where.id) continue;
            if (where?.userAccountId !== undefined && cp.userAccountId !== where.userAccountId) {
              continue;
            }
            return cp;
          }
          return null;
        }
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `cp_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { createdAt: new Date(), updatedAt: new Date(), ...data, id };
        store.careerProfile.set(id, rec);
        return rec;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const existing = store.careerProfile.get(where.id);
          if (!existing) throw new Error("CareerProfile not found");
          const updated: MockRecord = { ...existing, ...data, updatedAt: new Date() };
          store.careerProfile.set(where.id, updated);
          return updated;
        }
      ),
    },
    searchTerritory: {
      findFirst: vi.fn(async ({ where }: { where?: { userAccountId?: string | null } } = {}) => {
        for (const st of store.searchTerritory.values()) {
          if (where?.userAccountId !== undefined && st.userAccountId !== where.userAccountId) {
            continue;
          }
          return st;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `st_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { createdAt: new Date(), updatedAt: new Date(), ...data, id };
        store.searchTerritory.set(id, rec);
        return rec;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const existing = store.searchTerritory.get(where.id);
          if (!existing) throw new Error("SearchTerritory not found");
          const updated: MockRecord = { ...existing, ...data, updatedAt: new Date() };
          store.searchTerritory.set(where.id, updated);
          return updated;
        }
      ),
    },
    searchProfile: {
      findFirst: vi.fn(
        async ({
          where,
          include,
        }: {
          where?: { userAccountId?: string; isActive?: boolean };
          include?: { territory?: boolean };
        } = {}) => {
          for (const sp of store.searchProfile.values()) {
            if (where?.userAccountId !== undefined && sp.userAccountId !== where.userAccountId)
              continue;
            if (where?.isActive !== undefined && sp.isActive !== where.isActive) continue;
            const territory =
              include?.territory && sp.territoryId
                ? store.searchTerritory.get(String(sp.territoryId)) || null
                : undefined;
            return include?.territory ? { ...sp, territory } : sp;
          }
          return null;
        }
      ),
      findMany: vi.fn(
        async ({
          where,
          include,
        }: {
          where?: { userAccountId?: string | null; isActive?: boolean; name?: { in?: string[] } };
          include?: { territory?: boolean };
        } = {}) => {
          const out: MockRecord[] = [];
          for (const sp of store.searchProfile.values()) {
            if (where?.userAccountId !== undefined && sp.userAccountId !== where.userAccountId)
              continue;
            if (where?.isActive !== undefined && sp.isActive !== where.isActive) continue;
            if (where?.name?.in && !where.name.in.includes(String(sp.name))) continue;
            const territory =
              include?.territory && sp.territoryId
                ? store.searchTerritory.get(String(sp.territoryId)) || null
                : undefined;
            out.push(include?.territory ? { ...sp, territory } : sp);
          }
          return out;
        }
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `sp_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = {
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
          id,
        };
        store.searchProfile.set(id, rec);
        return rec;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const existing = store.searchProfile.get(where.id);
          if (!existing) throw new Error("SearchProfile not found");
          const updated: MockRecord = { ...existing, ...data, updatedAt: new Date() };
          store.searchProfile.set(where.id, updated);
          return updated;
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where?: { userAccountId?: string; id?: { in?: string[] } };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const [id, sp] of store.searchProfile.entries()) {
            if (where?.userAccountId !== undefined && sp.userAccountId !== where.userAccountId)
              continue;
            if (where?.id?.in && !where.id.in.includes(id)) continue;
            store.searchProfile.set(id, { ...sp, ...data });
            count++;
          }
          return { count };
        }
      ),
      deleteMany: vi.fn(async ({ where }: { where?: { userAccountId?: string } } = {}) => {
        let count = 0;
        for (const [id, sp] of store.searchProfile.entries()) {
          if (where?.userAccountId !== undefined && sp.userAccountId !== where.userAccountId)
            continue;
          store.searchProfile.delete(id);
          count++;
        }
        return { count };
      }),
    },
    userDocument: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where?: { id?: string; userAccountId?: string; fileType?: { in?: string[] } };
        } = {}) => {
          const docs = Array.from(store.userDocument.values()).reverse();
          for (const doc of docs) {
            if (where?.id && doc.id !== where.id) continue;
            if (where?.userAccountId !== undefined && doc.userAccountId !== where.userAccountId)
              continue;
            if (where?.fileType?.in && !where.fileType.in.includes(String(doc.fileType))) continue;
            return doc;
          }
          return null;
        }
      ),
      findMany: vi.fn(async ({ where }: { where?: { userAccountId?: string } } = {}) => {
        return Array.from(store.userDocument.values()).filter(
          (d) => where?.userAccountId === undefined || d.userAccountId === where.userAccountId
        );
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `doc_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { uploadedAt: new Date(), ...data, id };
        store.userDocument.set(id, rec);
        return rec;
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const rec = store.userDocument.get(where.id);
        store.userDocument.delete(where.id);
        return rec;
      }),
    },
    jobAd: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        for (const job of store.jobAd.values()) {
          if (where.id && job.id !== where.id) continue;
          if (where.externalId && job.externalId !== where.externalId) continue;
          if (where.canonicalUrl && job.canonicalUrl !== where.canonicalUrl) continue;
          if (where.canonicalHash && job.canonicalHash !== where.canonicalHash) continue;
          if (where.userAccountId !== undefined && job.userAccountId !== where.userAccountId)
            continue;
          if (!matchOrFilter(job, where.OR as Array<Record<string, unknown>> | undefined)) continue;
          return job;
        }
        return null;
      }),
      findMany: vi.fn(
        async ({
          where,
          include,
        }: { where?: Record<string, unknown>; include?: Record<string, unknown> } = {}) => {
          const res: MockRecord[] = [];
          for (const job of store.jobAd.values()) {
            if (where?.userAccountId !== undefined && job.userAccountId !== where.userAccountId)
              continue;
            if (where?.status && job.status !== where.status) continue;
            if (!matchOrFilter(job, where?.OR as Array<Record<string, unknown>> | undefined))
              continue;
            const apps = Array.from(store.application.values()).filter((a) => a.jobId === job.id);
            const evals = Array.from(store.jobAdSearchProfile.values())
              .filter((e) => e.jobId === job.id)
              .map((e) => ({
                ...e,
                searchProfile: store.searchProfile.get(String(e.searchProfileId)) || null,
              }));
            res.push(include ? { ...job, applications: apps, profileEvaluations: evals } : job);
          }
          return res;
        }
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `job_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = {
          feedType: "PRIMARY",
          eligibilityStatus: "ELIGIBLE",
          capabilityScore: 0,
          intentScore: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
          id,
        };
        store.jobAd.set(id, rec);
        return rec;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const existing = store.jobAd.get(where.id);
          if (!existing) throw new Error("JobAd not found");
          const updated: MockRecord = { ...existing, ...data, updatedAt: new Date() };
          store.jobAd.set(where.id, updated);
          return updated;
        }
      ),
      updateMany: vi.fn(async () => ({ count: 0 })),
      deleteMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => {
        let count = 0;
        for (const [id, job] of store.jobAd.entries()) {
          if (where?.userAccountId !== undefined && job.userAccountId !== where.userAccountId)
            continue;
          if (where?.status !== undefined && job.status !== where.status) continue;
          if (where?.applications && (where.applications as { none?: Record<string, unknown> }).none) {
            const hasApps = Array.from(store.application.values()).some((a) => a.jobId === id);
            if (hasApps) continue;
          }
          store.jobAd.delete(id);
          count++;
        }
        return { count };
      }),
    },
    jobAdSearchProfile: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { jobId_searchProfileId: { jobId: string; searchProfileId: string } };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const key = `${where.jobId_searchProfileId.jobId}::${where.jobId_searchProfileId.searchProfileId}`;
          const existing = store.jobAdSearchProfile.get(key);
          const rec: MockRecord = existing ? { ...existing, ...update } : { id: key, ...create };
          store.jobAdSearchProfile.set(key, rec);
          return rec;
        }
      ),
    },
    jobAdSource: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { source_externalId: { source: string; externalId: string } };
        }) => {
          const key = `${where.source_externalId.source}::${where.source_externalId.externalId}`;
          return store.jobAdSource.get(key) || null;
        }
      ),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { source_externalId: { source: string; externalId: string } };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const key = `${where.source_externalId.source}::${where.source_externalId.externalId}`;
          const existing = store.jobAdSource.get(key);
          const rec: MockRecord = existing ? { ...existing, ...update } : { id: key, ...create };
          store.jobAdSource.set(key, rec);
          return rec;
        }
      ),
    },
    application: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => {
        return Array.from(store.application.values()).filter((a) => {
          if (where?.userAccountId !== undefined && a.userAccountId !== where.userAccountId)
            return false;
          if (!matchOrFilter(a, where?.OR as Array<Record<string, unknown>> | undefined))
            return false;
          return true;
        });
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = (data.id as string) || `app_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { createdAt: new Date(), updatedAt: new Date(), ...data, id };
        store.application.set(id, rec);
        return rec;
      }),
    },
    scanLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `log_${crypto.randomUUID().slice(0, 8)}`;
        const rec: MockRecord = { ...data, id };
        store.scanLog.set(id, rec);
        return rec;
      }),
    },
  };

  client.$transaction = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(client));

  return { db: client };
});

import { db } from "@/lib/db";
import { GET as exportConfigRoute } from "@/app/api/profile/config/route";
import { POST as importConfigRoute } from "@/app/api/profile/config/import/route";
import { GET as getProfileRoute, PUT as putProfileRoute } from "@/app/api/profile/route";
import { GET as getJobsRoute } from "@/app/api/jobs/route";
import { POST as triggerScrapeRoute } from "@/app/api/cron/scrape/route";
import { POST as pivotCvRoute } from "@/app/api/profile/pivot-cv/route";
import { DELETE as deleteDocumentRoute } from "@/app/api/documents/[id]/route";

function getMockStore(): MockStore {
  return (db as unknown as { _store: MockStore })._store;
}

function createAuthedRequest(url: string, userId: string, init: RequestInit = {}): NextRequest {
  const rawToken = crypto.createHash("sha256").update(userId).digest("hex").slice(0, 64);
  const sessionTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  getMockStore().userSession.set(sessionTokenHash, {
    id: `sess_${userId}`,
    sessionTokenHash,
    userAccountId: userId,
    expiresAt: new Date(Date.now() + 86400000),
  });
  const headers = new Headers(init.headers || {});
  headers.set("cookie", `jobseeker_session=${rawToken}`);
  const { signal, ...rest } = init;
  return new NextRequest(url, { ...rest, signal: signal ?? undefined, headers });
}

describe("Multi-User Config Files, Domain-Agnostic Search & Complete Career Pivot Suite", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    const store = getMockStore();
    Object.values(store).forEach((m) => m.clear());
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("1. Validates UserSearchConfigV1 strictly for Sweden Phase 1 and user-entered qualifications", () => {
    const template = createBlankUserConfigTemplate();
    expect(template.territory.countries).toEqual(["SE"]);
    expect(template.careerProfile.skills).toEqual([]);
    expect(template.careerProfile.qualifications).toEqual([]);

    const validScaffolder = validateUserSearchConfig({
      schemaVersion: "1.0",
      pivotMode: "REPLACE",
      clearUnappliedFeed: true,
      careerProfile: {
        headline: "Scaffolder Planner",
        skills: ["ScaffCalc", "SolidWorks", "Load Calculations"],
        qualifications: ["B-körkort", "Ställningsutbildning >9m"],
        languages: ["Swedish", "English"],
      },
      searchProfiles: [
        {
          name: "Scaffolding Track",
          isPrimary: true,
          targetOccupations: ["Ställningsbyggare", "Ställningsplanerare"],
          prefer: ["ScaffCalc", "SolidWorks"],
          minMatchScore: 35,
        },
      ],
      territory: {
        countries: ["SE"],
        regions: ["Östergötland"],
        municipalities: ["Linköping"],
        cities: ["Linköping"],
        remotePolicy: "NO_REMOTE",
        discoveryPolicy: "SHOW_SEPARATELY",
      },
    });
    expect(validScaffolder.valid).toBe(true);

    const nonSwedenRejected = validateUserSearchConfig({
      schemaVersion: "1.0",
      careerProfile: {
        headline: "Mechanic",
        skills: ["OBD-II"],
        qualifications: [],
        languages: [],
      },
      searchProfiles: [{ name: "Main", targetOccupations: ["Mechanic"] }],
      territory: {
        countries: ["NO"],
        regions: [],
        municipalities: [],
        cities: [],
        remotePolicy: "ALLOWED",
        discoveryPolicy: "SHOW_SEPARATELY",
      },
    });
    expect(nonSwedenRejected.valid).toBe(false);
    if (!nonSwedenRejected.valid) {
      expect(nonSwedenRejected.errors.some((e) => e.includes('Sweden ("SE")'))).toBe(true);
    }
  });

  it("2. Neutral initialization & JobTech zero-hardcoding: no engineering keywords or fallback queries leak", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    await ensureV2ProfilesExist("fresh-user-1");
    const cp = await db.careerProfile.findFirst({ where: { userAccountId: "fresh-user-1" } });
    const spList = await db.searchProfile.findMany({ where: { userAccountId: "fresh-user-1" } });
    const terr = await db.searchTerritory.findFirst({ where: { userAccountId: "fresh-user-1" } });

    expect(JSON.parse(cp!.skills)).toEqual([]);
    expect(JSON.parse(cp!.qualifications)).toEqual([]);
    expect(JSON.parse(spList[0].targetOccupations)).toEqual([]);
    expect(JSON.parse(spList[0].prefer)).toEqual([]);
    expect(JSON.parse(terr!.cities)).toEqual([]);
    expect(JSON.parse(terr!.countries)).toEqual(["SE"]);

    const ads = await fetchSwedishJobs([]);
    expect(ads).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();

    const mapped = jobTechAdToSourceVacancy({
      id: "jt-scaff-1",
      headline: "Ställningsplanerare",
      description: { text: "Planering och beräkningar av byggställningar." },
      employer: { name: "Nordic Scaffold AB" },
      workplace_address: { city: "Linköping", municipality: "Linköping", region: "Östergötland" },
      publication_date: new Date().toISOString(),
      must_have: { skills: [{ label: "ScaffCalc" }, { label: "SolidWorks" }] },
      nice_to_have: { skills: [{ label: "B-körkort" }] },
    });
    expect(mapped.requiredSkills).toEqual(["ScaffCalc", "SolidWorks"]);
    expect(mapped.preferredSkills).toEqual(["B-körkort"]);

    const extracted = extractDocumentCompetencies(
      "Tools: ScaffCalc, SolidWorks\nQualifications: B-körkort\nExperienced with load calculations and scaffolding erection planning."
    );
    expect(extracted).toContain("ScaffCalc");
    expect(extracted).toContain("SolidWorks");
    expect(extracted).toContain("B-körkort");
  });

  it("3. Multi-user config isolation: Brain Surgeon vs Car Mechanic maintain completely separate DB state, queries & feeds", async () => {
    await db.userAccount.create({
      data: { id: "user-surgeon", email: "surgeon@se.test", name: "Dr. A", passwordHash: "h1" },
    });
    await db.userAccount.create({
      data: { id: "user-mechanic", email: "mechanic@se.test", name: "Mech B", passwordHash: "h2" },
    });

    const surgeonConfig = {
      schemaVersion: "1.0",
      pivotMode: "REPLACE",
      clearUnappliedFeed: true,
      triggerScan: false,
      careerProfile: {
        headline: "Consultant Neurosurgeon",
        skills: ["Neurokirurgi", "Mikrokirurgi", "Neuronavigation"],
        qualifications: ["Läkarlegitimation", "Specialistbevis Neurokirurgi"],
        languages: ["Swedish", "English"],
      },
      searchProfiles: [
        {
          name: "Neurosurgery Search",
          isPrimary: true,
          targetOccupations: ["Neurokirurg", "Överläkare Neurokirurgi"],
          prefer: ["Mikrokirurgi", "Neuronavigation"],
          minMatchScore: 30,
        },
      ],
      territory: {
        countries: ["SE"],
        regions: ["Västra Götaland"],
        municipalities: ["Göteborg"],
        cities: ["Göteborg"],
        remotePolicy: "NO_REMOTE",
        discoveryPolicy: "SHOW_SEPARATELY",
      },
    };

    const mechanicConfig = {
      schemaVersion: "1.0",
      pivotMode: "REPLACE",
      clearUnappliedFeed: true,
      triggerScan: false,
      careerProfile: {
        headline: "Bilmekaniker / Fordonstekniker",
        skills: ["OBD-II Diagnostik", "Bromssystem", "Motorservice"],
        qualifications: ["B-körkort", "AC-certifikat"],
        languages: ["Swedish"],
      },
      searchProfiles: [
        {
          name: "Automotive Service Search",
          isPrimary: true,
          targetOccupations: ["Bilmekaniker", "Fordonstekniker"],
          prefer: ["OBD-II Diagnostik", "Bromssystem"],
          minMatchScore: 30,
        },
      ],
      territory: {
        countries: ["SE"],
        regions: ["Skåne"],
        municipalities: ["Malmö"],
        cities: ["Malmö"],
        remotePolicy: "NO_REMOTE",
        discoveryPolicy: "SHOW_SEPARATELY",
      },
    };

    const resImpA = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-surgeon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(surgeonConfig),
      })
    );
    expect(resImpA.status).toBe(200);

    const resImpB = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-mechanic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mechanicConfig),
      })
    );
    expect(resImpB.status).toBe(200);

    const expARes = await exportConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config", "user-surgeon")
    );
    const expA = await expARes.json();
    expect(expA.careerProfile.qualifications).toEqual([
      "Läkarlegitimation",
      "Specialistbevis Neurokirurgi",
    ]);
    expect(expA.territory.cities).toEqual(["Göteborg"]);
    expect(expA.searchProfiles[0].targetOccupations).toContain("Neurokirurg");
    expect(expA.searchProfiles[0].targetOccupations).not.toContain("Bilmekaniker");

    const expBRes = await exportConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config", "user-mechanic")
    );
    const expB = await expBRes.json();
    expect(expB.careerProfile.qualifications).toEqual(["B-körkort", "AC-certifikat"]);
    expect(expB.territory.cities).toEqual(["Malmö"]);
    expect(expB.searchProfiles[0].targetOccupations).toContain("Bilmekaniker");
    expect(expB.searchProfiles[0].targetOccupations).not.toContain("Neurokirurg");

    // Timestamp slightly in the past relative to scan startTime so publicationFreshness accepts it
    const publishedIso = new Date(Date.now() - 60_000).toISOString();
    const queriedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      queriedUrls.push(url);
      if (url.includes("jobsearch.api.jobtechdev.se")) {
        if (url.includes("Neurokirurg") || url.includes("Mikrokirurgi")) {
          return new Response(
            JSON.stringify({
              hits: [
                {
                  id: "shared-ext-900",
                  headline: "Neurokirurg till Sahlgrenska",
                  description: { text: "Neurokirurgi, mikrokirurgi och neuronavigation i Göteborg." },
                  employer: { name: "Sahlgrenska Universitetssjukhuset" },
                  workplace_address: { city: "Göteborg", region: "Västra Götaland" },
                  publication_date: publishedIso,
                  must_have: { skills: [{ label: "Neurokirurgi" }] },
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("Bilmekaniker") || url.includes("OBD-II")) {
          return new Response(
            JSON.stringify({
              hits: [
                {
                  id: "shared-ext-900",
                  headline: "Bilmekaniker till Malmö Verkstad",
                  description: {
                    text: "Felsökning med OBD-II Diagnostik, bromssystem och motorservice i Malmö.",
                  },
                  employer: { name: "Skåne Bilservice AB" },
                  workplace_address: { city: "Malmö", region: "Skåne" },
                  publication_date: publishedIso,
                  must_have: { skills: [{ label: "OBD-II Diagnostik" }] },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ hits: [] }), { status: 200 });
      }
      return new Response("", { status: 200 });
    }) as unknown as typeof fetch;

    const scrapeA = await triggerScrapeRoute(
      createAuthedRequest("http://localhost:3000/api/cron/scrape", "user-surgeon", {
        method: "POST",
        headers: { "x-jobseeker-trigger": "manual" },
      })
    );
    expect(scrapeA.status).toBe(200);

    const scrapeB = await triggerScrapeRoute(
      createAuthedRequest("http://localhost:3000/api/cron/scrape", "user-mechanic", {
        method: "POST",
        headers: { "x-jobseeker-trigger": "manual" },
      })
    );
    expect(scrapeB.status).toBe(200);

    expect(queriedUrls.some((u) => u.includes("engineer%20developer"))).toBe(false);

    const jobsARes = await getJobsRoute(
      createAuthedRequest("http://localhost:3000/api/jobs", "user-surgeon")
    );
    const jobsA = (await jobsARes.json()).jobs as Array<{ title: string }>;
    expect(jobsA).toHaveLength(1);
    expect(jobsA[0].title).toBe("Neurokirurg till Sahlgrenska");

    const jobsBRes = await getJobsRoute(
      createAuthedRequest("http://localhost:3000/api/jobs", "user-mechanic")
    );
    const jobsB = (await jobsBRes.json()).jobs as Array<{ title: string }>;
    expect(jobsB).toHaveLength(1);
    expect(jobsB[0].title).toBe("Bilmekaniker till Malmö Verkstad");
  });

  it("4. Complete career pivot: Systems Developer switches CV & profile to Scaffolder (ScaffCalc/SolidWorks), clearing stale NEW dev jobs while preserving Saved & Applied", async () => {
    await db.userAccount.create({
      data: { id: "user-pivot", email: "pivot@se.test", name: "Manoj", passwordHash: "hp" },
    });

    await db.jobAd.create({
      data: {
        id: "old-new-dev",
        userAccountId: "user-pivot",
        externalId: "dev-1",
        title: "Senior React Developer",
        company: "WebCo",
        location: "Stockholm",
        description: "React TypeScript",
        publishedAt: new Date(Date.now() - 120_000),
        matchScore: 88,
        matchedSkills: "[]",
        missingSkills: "[]",
        domainScores: "{}",
        status: "NEW",
      },
    });
    await db.jobAd.create({
      data: {
        id: "old-saved-dev",
        userAccountId: "user-pivot",
        externalId: "dev-2",
        title: "Saved Cloud Architect",
        company: "CloudCo",
        location: "Stockholm",
        description: "AWS",
        publishedAt: new Date(Date.now() - 120_000),
        matchScore: 80,
        matchedSkills: "[]",
        missingSkills: "[]",
        domainScores: "{}",
        status: "SAVED",
      },
    });
    const appliedJob = await db.jobAd.create({
      data: {
        id: "old-applied-dev",
        userAccountId: "user-pivot",
        externalId: "dev-3",
        title: "Applied Systems Engineer",
        company: "SysCo",
        location: "Linköping",
        description: "Systems",
        publishedAt: new Date(Date.now() - 120_000),
        matchScore: 90,
        matchedSkills: "[]",
        missingSkills: "[]",
        domainScores: "{}",
        status: "APPLIED",
      },
    });
    await db.application.create({
      data: {
        id: "app-preserved",
        userAccountId: "user-pivot",
        jobId: appliedJob.id,
        status: "APPLIED",
        resumeVersion: "dev-cv.pdf",
        monthlyTag: "2026-11",
      },
    });

    const publishedIso = new Date(Date.now() - 60_000).toISOString();
    const seenJobTechQueries: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("jobsearch.api.jobtechdev.se")) {
        seenJobTechQueries.push(url);
        return new Response(
          JSON.stringify({
            hits: [
              {
                id: "scaff-job-101",
                headline: "Ställningsplanerare / Scaffolder (ScaffCalc & SolidWorks)",
                description: {
                  text: "Vi söker dig som kan göra lastberäkningar, arbetsberedning och ritningar för byggställning i ScaffCalc och SolidWorks i Linköping.",
                },
                employer: { name: "Östgöta Ställningar AB" },
                workplace_address: { city: "Linköping", region: "Östergötland" },
                publication_date: publishedIso,
                must_have: { skills: [{ label: "ScaffCalc" }, { label: "SolidWorks" }] },
              },
              {
                id: "unrelated-java-999",
                headline: "Senior Java Banking Developer",
                description: { text: "COBOL and Java backend programming." },
                employer: { name: "Bank AB" },
                workplace_address: { city: "Kiruna", region: "Norrbotten" },
                publication_date: publishedIso,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("", { status: 200 });
    }) as unknown as typeof fetch;

    const pivotRes = await pivotCvRoute(
      createAuthedRequest("http://localhost:3000/api/profile/pivot-cv", "user-pivot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceCvText:
            "Systems developer experienced in structural load calculations, 3D CAD design, planning and risk analysis.",
          targetRole: "Ställningsplanerare",
          targetOccupations: ["Ställningsbyggare", "Ställningsplanerare"],
          targetFocus: "Load calculations, erection planning, and accounting for scaffolding plans",
          userDeclaredTools: ["ScaffCalc", "SolidWorks"],
          userDeclaredQualifications: ["B-körkort"],
          territory: {
            regions: ["Östergötland"],
            cities: ["Linköping"],
            remotePolicy: "NO_REMOTE",
          },
          language: "sv",
          useAiRefinement: false,
          saveAsDocument: true,
          applyAndSearch: true,
        }),
      })
    );

    expect(pivotRes.status).toBe(200);
    const pivotJson = await pivotRes.json();
    expect(pivotJson.success).toBe(true);
    expect(pivotJson.pivotSummary.clearedNewJobsCount).toBe(1);
    expect(pivotJson.savedDocument.fileType).toBe("PIVOT_CV");

    expect(
      seenJobTechQueries.some(
        (u) => u.includes("St%C3%A4llningsbyggare") || u.includes("ScaffCalc")
      )
    ).toBe(true);
    expect(seenJobTechQueries.some((u) => u.includes("React") || u.includes("TypeScript"))).toBe(
      false
    );

    const jobsRes = await getJobsRoute(
      createAuthedRequest("http://localhost:3000/api/jobs", "user-pivot")
    );
    const feedJobs = (await jobsRes.json()).jobs as Array<{ title: string }>;
    const titles = feedJobs.map((j) => j.title);
    expect(titles).not.toContain("Senior React Developer");
    expect(titles).not.toContain("Senior Java Banking Developer");
    expect(titles).toContain("Saved Cloud Architect");
    expect(titles).toContain("Applied Systems Engineer");
    expect(titles).toContain("Ställningsplanerare / Scaffolder (ScaffCalc & SolidWorks)");

    const apps = await db.application.findMany({ where: { userAccountId: "user-pivot" } });
    expect(apps).toHaveLength(1);

    const putRes = await putProfileRoute(
      createAuthedRequest("http://localhost:3000/api/profile", "user-pivot", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qualifications: ["B-körkort", "Ställningsutbildning 2-9m"],
        }),
      })
    );
    expect(putRes.status).toBe(200);
    const getProf = await getProfileRoute(
      createAuthedRequest("http://localhost:3000/api/profile", "user-pivot")
    );
    const profJson = await getProf.json();
    expect(profJson.qualifications).toEqual(["B-körkort", "Ställningsutbildning 2-9m"]);
  });

  it("5. Rollback safety: exporting Config A before pivoting to Config B allows lossless restoration of Config A", async () => {
    await db.userAccount.create({
      data: { id: "user-rollback", email: "rollback@se.test", name: "User R", passwordHash: "hr" },
    });

    const configA = {
      schemaVersion: "1.0",
      pivotMode: "REPLACE",
      clearUnappliedFeed: true,
      triggerScan: false,
      careerProfile: {
        name: "User R",
        headline: "Scaffolder Planner",
        summary: "Load calculations and erection planning",
        skills: ["ScaffCalc", "SolidWorks"],
        qualifications: ["B-körkort", "Ställningsutbildning >9m"],
        languages: ["Swedish", "English"],
      },
      searchProfiles: [
        {
          name: "Scaffolding Track",
          isPrimary: true,
          targetOccupations: ["Ställningsplanerare", "Ställningsbyggare"],
          prefer: ["ScaffCalc", "SolidWorks"],
          mustHave: [],
          niceToHave: [],
          exclude: [],
          explore: [],
          minMatchScore: 35,
        },
      ],
      territory: {
        countries: ["SE"],
        regions: ["Östergötland"],
        municipalities: ["Linköping"],
        cities: ["Linköping"],
        remotePolicy: "NO_REMOTE",
        discoveryPolicy: "SHOW_SEPARATELY",
      },
    };

    const configB = {
      schemaVersion: "1.0",
      pivotMode: "REPLACE",
      clearUnappliedFeed: true,
      triggerScan: false,
      careerProfile: {
        name: "User R",
        headline: "Bilmekaniker",
        summary: "Vehicle diagnostics",
        skills: ["OBD-II Diagnostik", "Bromssystem"],
        qualifications: ["AC-certifikat"],
        languages: ["Swedish"],
      },
      searchProfiles: [
        {
          name: "Automotive Track",
          isPrimary: true,
          targetOccupations: ["Bilmekaniker"],
          prefer: ["OBD-II Diagnostik"],
          minMatchScore: 30,
        },
      ],
      territory: {
        countries: ["SE"],
        regions: ["Skåne"],
        municipalities: ["Malmö"],
        cities: ["Malmö"],
        remotePolicy: "NO_REMOTE",
        discoveryPolicy: "SHOW_SEPARATELY",
      },
    };

    const impA = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configA),
      })
    );
    expect(impA.status).toBe(200);

    const exportedBeforePivot = await exportConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config", "user-rollback")
    );
    expect(exportedBeforePivot.status).toBe(200);
    const snapshotJsonText = await exportedBeforePivot.text();

    // Pivot completely to Config B
    const impB = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configB),
      })
    );
    expect(impB.status).toBe(200);

    const afterPivotRes = await exportConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config", "user-rollback")
    );
    const afterPivot = await afterPivotRes.json();
    expect(afterPivot.careerProfile.headline).toBe("Bilmekaniker");
    expect(afterPivot.territory.cities).toEqual(["Malmö"]);

    // Restore Config A from snapshot
    const restoreRes = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: snapshotJsonText,
      })
    );
    expect(restoreRes.status).toBe(200);

    const restoredRes = await exportConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config", "user-rollback")
    );
    const restored = await restoredRes.json();
    expect(restored.careerProfile.headline).toBe("Scaffolder Planner");
    expect(restored.careerProfile.skills).toEqual(["ScaffCalc", "SolidWorks"]);
    expect(restored.careerProfile.qualifications).toEqual([
      "B-körkort",
      "Ställningsutbildning >9m",
    ]);
    expect(restored.searchProfiles[0].targetOccupations).toEqual([
      "Ställningsplanerare",
      "Ställningsbyggare",
    ]);
    expect(restored.searchProfiles[0].targetOccupations).not.toContain("Bilmekaniker");
    expect(restored.territory.cities).toEqual(["Linköping"]);
  });

  it("6. Edge cases: enforces cross-user document delete isolation, rejects malformed/oversized configs, and applies mustHave/exclude rules", async () => {
    await db.userAccount.create({
      data: { id: "user-edge-a", email: "edge-a@se.test", name: "Edge A", passwordHash: "ha" },
    });
    await db.userAccount.create({
      data: { id: "user-edge-b", email: "edge-b@se.test", name: "Edge B", passwordHash: "hb" },
    });

    const docA = await db.userDocument.create({
      data: {
        id: "doc-edge-a-1",
        userAccountId: "user-edge-a",
        filename: "scaffolder-cv.pdf",
        fileType: "CV",
        extractedText: "ScaffCalc SolidWorks",
        extractedSkills: JSON.stringify(["ScaffCalc", "SolidWorks"]),
      },
    });

    // Cross-user delete attempt fails closed with 404 and preserves document
    const forbiddenDel = await deleteDocumentRoute(
      createAuthedRequest(`http://localhost:3000/api/documents/${docA.id}`, "user-edge-b", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docA.id }) }
    );
    expect(forbiddenDel.status).toBe(404);
    const stillExists = await db.userDocument.findFirst({ where: { id: docA.id } });
    expect(stillExists).not.toBeNull();

    // Owner delete succeeds
    const ownerDel = await deleteDocumentRoute(
      createAuthedRequest(`http://localhost:3000/api/documents/${docA.id}`, "user-edge-a", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: docA.id }) }
    );
    expect(ownerDel.status).toBe(200);
    const afterDelete = await db.userDocument.findFirst({ where: { id: docA.id } });
    expect(afterDelete).toBeNull();

    // Malformed JSON and invalid schema are rejected with 400
    const badJsonRes = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-edge-a", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not-valid-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    const emptyTracksRes = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-edge-a", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0",
          careerProfile: { headline: "Test", skills: [], qualifications: [], languages: [] },
          searchProfiles: [],
        }),
      })
    );
    expect(emptyTracksRes.status).toBe(400);

    // Oversized (> 1 MB) multipart upload rejected with 400
    const oversizedForm = new FormData();
    oversizedForm.append(
      "file",
      new File(["a".repeat(1024 * 1024 + 128)], "oversized.json", { type: "application/json" })
    );
    const oversizedRes = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-edge-a", {
        method: "POST",
        body: oversizedForm,
      })
    );
    expect(oversizedRes.status).toBe(400);

    // Valid config with mustHave and exclude rules filters scraped ads cleanly
    const ruleConfigRes = await importConfigRoute(
      createAuthedRequest("http://localhost:3000/api/profile/config/import", "user-edge-a", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1.0",
          pivotMode: "REPLACE",
          clearUnappliedFeed: true,
          triggerScan: false,
          careerProfile: {
            headline: "Scaffolder Planner",
            skills: ["ScaffCalc", "SolidWorks"],
            qualifications: ["B-körkort"],
            languages: ["Swedish"],
          },
          searchProfiles: [
            {
              name: "Strict Scaffolding",
              isPrimary: true,
              targetOccupations: ["Ställningsplanerare"],
              mustHave: ["ScaffCalc"],
              prefer: ["SolidWorks"],
              exclude: ["Praktikant"],
              minMatchScore: 20,
            },
          ],
          territory: {
            countries: ["SE"],
            regions: [],
            municipalities: [],
            cities: [],
            remotePolicy: "ALLOWED",
            discoveryPolicy: "SHOW_SEPARATELY",
          },
        }),
      })
    );
    expect(ruleConfigRes.status).toBe(200);

    const publishedIso = new Date(Date.now() - 60_000).toISOString();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("jobsearch.api.jobtechdev.se")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                id: "edge-excluded-1",
                headline: "Praktikant Ställningsplanerare",
                description: { text: "Praktikant som använder ScaffCalc och SolidWorks." },
                employer: { name: "Test AB" },
                workplace_address: { city: "Linköping", region: "Östergötland" },
                publication_date: publishedIso,
              },
              {
                id: "edge-missing-must-2",
                headline: "Ställningsplanerare",
                description: { text: "SolidWorks planering utan specialprogram." },
                employer: { name: "Test AB" },
                workplace_address: { city: "Linköping", region: "Östergötland" },
                publication_date: publishedIso,
              },
              {
                id: "edge-compliant-3",
                headline: "Ställningsplanerare",
                description: { text: "Beräkningar i ScaffCalc och ritningar i SolidWorks." },
                employer: { name: "Nordic Scaffold AB" },
                workplace_address: { city: "Linköping", region: "Östergötland" },
                publication_date: publishedIso,
                must_have: { skills: [{ label: "ScaffCalc" }, { label: "SolidWorks" }] },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("", { status: 200 });
    }) as unknown as typeof fetch;

    const scanRes = await triggerScrapeRoute(
      createAuthedRequest("http://localhost:3000/api/cron/scrape", "user-edge-a", {
        method: "POST",
        headers: { "x-jobseeker-trigger": "manual" },
      })
    );
    expect(scanRes.status).toBe(200);

    const jobsRes = await getJobsRoute(
      createAuthedRequest("http://localhost:3000/api/jobs", "user-edge-a")
    );
    const jobs = (await jobsRes.json()).jobs as Array<{ externalId: string }>;
    expect(jobs.map((j) => j.externalId)).toEqual(["edge-compliant-3"]);
  });
});
