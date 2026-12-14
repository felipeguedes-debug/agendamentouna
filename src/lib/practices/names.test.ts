import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AgendaError } from "@/lib/agenda/errors";
import type { PracticeContext } from "@/lib/auth/access";
import { getPracticeAccess, listPracticeAccess } from "@/lib/auth/access";
import { prisma } from "@/lib/db";
import { createPractice } from "../../../tests/helpers/auth";
import { contextAs } from "../../../tests/helpers/practice";
import { getPracticeNames, NAME_MAX_LENGTH, renameOrganization, renamePractice } from "./names";

// The names at the top of every screen (D-109): the organization above, the practice
// below. The manager renames the practice; only the organization's admin renames it.

let organizationId: string;
let practiceId: string;
let manager: PracticeContext;
let admin: PracticeContext;

beforeAll(async () => {
  ({ organizationId, practiceId } = await createPractice("Consultório Nome Antigo"));
  manager = await contextAs({ organizationId, practiceId }, "PRACTICE_MANAGER");
  admin = await contextAs({ organizationId, practiceId }, "ORG_ADMIN");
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

async function auditOf(action: string) {
  return prisma.auditEvent.findMany({ where: { practiceId, action }, select: { entityType: true, entityId: true, changedFields: true, actorUserId: true } });
}

describe("practice name", () => {
  it("lets the manager rename the practice, trimmed, with the audit naming only the field", async () => {
    await renamePractice(manager, "  Instituto Teste  ");

    expect((await prisma.practice.findUniqueOrThrow({ where: { id: practiceId } })).name).toBe("Instituto Teste");
    expect(await auditOf("practice.renamed")).toEqual([{ entityType: "Practice", entityId: practiceId, changedFields: ["name"], actorUserId: manager.user.id }]);
  });

  it("records nothing when the name does not change", async () => {
    await renamePractice(manager, "Instituto Teste");
    expect(await auditOf("practice.renamed")).toHaveLength(1);
  });

  it("asks for a name of a sensible size", async () => {
    expect(await code(renamePractice(manager, "   "))).toBe("practice_name_required");
    expect(await code(renamePractice(manager, "x".repeat(NAME_MAX_LENGTH + 1)))).toBe("invalid_text");
  });

  it("refuses the name of another practice of the same organization, not of another organization", async () => {
    await createPractice("Clínica Irmã", { organizationId });
    await createPractice("Clínica de Fora");
    expect(await code(renamePractice(manager, "clínica irmã"))).toBe("practice_name_taken");
    expect(await code(renamePractice(manager, "Clínica de Fora"))).toBe("ok");
    await renamePractice(manager, "Instituto Teste");
  });

  it("keeps the secretary and the professional out", async () => {
    const secretary = await contextAs({ organizationId, practiceId }, "SECRETARY");
    const professional = await contextAs({ organizationId, practiceId }, "PROFESSIONAL");
    expect(await code(renamePractice(secretary, "Outro"))).toBe("not_allowed");
    expect(await code(renamePractice(professional, "Outro"))).toBe("not_allowed");
    expect(await code(getPracticeNames(secretary))).toBe("not_allowed");
  });
});

describe("organization name", () => {
  it("is renamed only by the organization's admin, with the audit in the practice where it was done", async () => {
    expect(await code(renameOrganization(manager, "Operação Nova"))).toBe("not_allowed");

    await renameOrganization(admin, " Operação Nova ");

    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).name).toBe("Operação Nova");
    expect(await auditOf("organization.renamed")).toEqual([{ entityType: "Organization", entityId: organizationId, changedFields: ["name"], actorUserId: admin.user.id }]);
  });

  it("asks for a name and refuses one another organization has, so the operator's command still finds it", async () => {
    await createPractice("Consultório de outra organização").then(({ organizationId: other }) => prisma.organization.update({ where: { id: other }, data: { name: "Operação Ocupada" } }));
    expect(await code(renameOrganization(admin, ""))).toBe("organization_name_required");
    expect(await code(renameOrganization(admin, "x".repeat(NAME_MAX_LENGTH + 1)))).toBe("invalid_text");
    expect(await code(renameOrganization(admin, "operação ocupada"))).toBe("organization_name_taken");
  });

  it("tells the screen both names and whether the organization's name may change", async () => {
    expect(await getPracticeNames(manager)).toEqual({ practiceName: "Instituto Teste", organizationName: "Operação Nova", canRenameOrganization: false });
    expect(await getPracticeNames(admin)).toMatchObject({ canRenameOrganization: true });
  });

  it("reaches the access the top bar reads", async () => {
    expect(await getPracticeAccess(manager.user.id, practiceId)).toMatchObject({ practiceName: "Instituto Teste", organizationName: "Operação Nova" });
    expect(await listPracticeAccess(admin.user.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ practiceId, organizationName: "Operação Nova" })]),
    );
  });
});
