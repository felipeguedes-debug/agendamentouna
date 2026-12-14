import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AgendaError } from "@/lib/agenda/errors";
import { getPracticeAccess, listPracticeAccess, type PracticeContext } from "@/lib/auth/access";
import { prisma } from "@/lib/db";
import { createPractice } from "../../../tests/helpers/auth";
import { contextAs } from "../../../tests/helpers/practice";
import { createOrganizationPractice, listOrganizationPractices, type NewPracticeInput } from "./create";

// The organization's admin adds a practice from Configurações (D-111), instead of the
// operator's `conta:criar --acrescentar` with production's variables on a laptop.

let fixture: { organizationId: string; practiceId: string };
let admin: PracticeContext;

beforeAll(async () => {
  fixture = await createPractice(`Conta Atual ${randomUUID().slice(0, 8)}`);
  admin = await contextAs(fixture, "ORG_ADMIN");
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function code(promise: Promise<unknown>) {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof AgendaError) return error.code;
    throw error;
  }
}

function input(overrides: Partial<NewPracticeInput> = {}): NewPracticeInput {
  return { practiceName: `Clínica Nova ${randomUUID().slice(0, 8)}`, locationName: "Unidade Centro", address: "Rua Teste, 100", timeZone: "America/Fortaleza", ...overrides };
}

describe("createOrganizationPractice", () => {
  it("creates the practice in the admin's organization, with its first location", async () => {
    const { practiceId } = await createOrganizationPractice(admin, input({ practiceName: "  Clínica   Criada Teste ", timeZone: "America/Manaus" }));

    const practice = await prisma.practice.findUniqueOrThrow({ where: { id: practiceId }, include: { locations: true } });
    expect(practice).toMatchObject({ name: "Clínica Criada Teste", organizationId: fixture.organizationId });
    expect(practice.locations).toEqual([expect.objectContaining({ name: "Unidade Centro", address: "Rua Teste, 100", timeZone: "America/Manaus", active: true })]);
  });

  it("lets the admin in at once, as admin, with no invitation", async () => {
    const before = (await listPracticeAccess(admin.user.id)).length;
    const { practiceId } = await createOrganizationPractice(admin, input());

    expect(await getPracticeAccess(admin.user.id, practiceId)).toMatchObject({ role: "ORG_ADMIN", organizationId: fixture.organizationId });
    expect(await listPracticeAccess(admin.user.id)).toHaveLength(before + 1);
    expect(await prisma.invitation.count({ where: { practiceId } })).toBe(0);
  });

  it("starts the new practice's audit trail with who created it, and no value", async () => {
    const { practiceId } = await createOrganizationPractice(admin, input());
    const events = await prisma.auditEvent.findMany({ where: { practiceId }, select: { action: true, actorType: true, actorUserId: true, changedFields: true }, orderBy: { action: "desc" } });
    expect(events).toEqual([
      { action: "practice.created", actorType: "USER", actorUserId: admin.user.id, changedFields: ["name"] },
      { action: "location.created", actorType: "USER", actorUserId: admin.user.id, changedFields: ["name", "address", "timeZone"] },
    ]);
  });

  it("is only for the organization's admin", async () => {
    for (const role of ["PRACTICE_MANAGER", "SECRETARY", "PROFESSIONAL"] as const) {
      expect(await code(createOrganizationPractice(await contextAs(fixture, role), input()))).toBe("not_allowed");
    }
  });

  it("refuses the name of another practice of the organization, ignoring case", async () => {
    const name = `Clínica Gêmea ${randomUUID().slice(0, 8)}`;
    await createOrganizationPractice(admin, input({ practiceName: name }));
    expect(await code(createOrganizationPractice(admin, input({ practiceName: name.toUpperCase() })))).toBe("practice_name_taken");

    // Another organization's practice with that name is no twin.
    const other = await createPractice(`Outra ${randomUUID().slice(0, 8)}`);
    const otherAdmin = await contextAs(other, "ORG_ADMIN");
    expect(await code(createOrganizationPractice(otherAdmin, input({ practiceName: name })))).toBe("ok");
  });

  it("validates the fields", async () => {
    expect(await code(createOrganizationPractice(admin, input({ practiceName: "  " })))).toBe("practice_name_required");
    expect(await code(createOrganizationPractice(admin, input({ practiceName: "x".repeat(81) })))).toBe("invalid_text");
    expect(await code(createOrganizationPractice(admin, input({ locationName: "" })))).toBe("location_name_required");
    expect(await code(createOrganizationPractice(admin, input({ address: " " })))).toBe("location_address_required");
    expect(await code(createOrganizationPractice(admin, input({ timeZone: "Marte/Olympus" })))).toBe("invalid_time_zone");
  });
});

describe("listOrganizationPractices", () => {
  it("lists the practices of the admin's organization only, marking the current one", async () => {
    const local = await createPractice(`Lista ${randomUUID().slice(0, 8)}`);
    const localAdmin = await contextAs(local, "ORG_ADMIN");
    const { practiceId } = await createOrganizationPractice(localAdmin, input({ practiceName: "A Primeira da Lista" }));
    await createPractice(`Fora da Lista ${randomUUID().slice(0, 8)}`);

    const rows = await listOrganizationPractices(localAdmin);
    expect(rows.map((row) => row.id).sort()).toEqual([local.practiceId, practiceId].sort());
    expect(rows[0]).toMatchObject({ id: practiceId, name: "A Primeira da Lista", current: false });
    expect(rows.find((row) => row.id === local.practiceId)?.current).toBe(true);
  });

  it("is only for the organization's admin", async () => {
    expect(await code(listOrganizationPractices(await contextAs(fixture, "PRACTICE_MANAGER")))).toBe("not_allowed");
  });
});
