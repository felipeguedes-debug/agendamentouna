import type { PrismaClient } from "../src/generated/prisma/client";

/**
 * Every type offered by every professional, at every location of its practice (D-110),
 * as the migration did with the types that existed. For the demo seed and the e2e
 * database, which create types straight in the database. Base client: it spans the
 * practices being set up, and only adds the rows that are missing.
 */
export async function offerAllTypesEverywhere(prisma: PrismaClient) {
  await prisma.$executeRaw`
    INSERT INTO "AppointmentTypeProfessional" ("id", "practiceId", "appointmentTypeId", "professionalId")
    SELECT gen_random_uuid(), t."practiceId", t."id", p."id"
    FROM "AppointmentType" t JOIN "Professional" p ON p."practiceId" = t."practiceId"
    ON CONFLICT DO NOTHING`;
  await prisma.$executeRaw`
    INSERT INTO "AppointmentTypeLocation" ("id", "practiceId", "appointmentTypeId", "locationId")
    SELECT gen_random_uuid(), t."practiceId", t."id", l."id"
    FROM "AppointmentType" t JOIN "Location" l ON l."practiceId" = t."practiceId"
    ON CONFLICT DO NOTHING`;
}
