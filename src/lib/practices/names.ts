import { AgendaError } from "@/lib/agenda/errors";
import type { PracticeContext } from "@/lib/auth/access";
import { can } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db";

/**
 * The names at the top of every screen (D-109): the organization above, the practice below.
 * The manager renames the practice. Only the organization's admin renames the organization,
 * which every practice of it shows.
 */

export const NAME_MAX_LENGTH = 80;

export type PracticeNames = { practiceName: string; organizationName: string; canRenameOrganization: boolean };

function assertSettings({ access }: PracticeContext) {
  if (!can(access.role, "practice-settings:edit")) throw new AgendaError("not_allowed", "Only the manager renames the practice");
}

function cleanName(value: string, missing: "practice_name_required" | "organization_name_required") {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) throw new AgendaError(missing, "The name is required");
  if (name.length > NAME_MAX_LENGTH) throw new AgendaError("invalid_text", "The name is too long");
  return name;
}

/** A practice's name, as the screen and the operator's command take it (D-109, D-111). */
export function cleanPracticeName(value: string) {
  return cleanName(value, "practice_name_required");
}

/**
 * Whether another practice of the organization already has the name, ignoring case, so the
 * selector at the top never shows two alike. The other practices lie outside any one
 * practice: the base client reads only whether such a name exists.
 */
export async function practiceNameTaken(organizationId: string, name: string, exceptPracticeId?: string) {
  const twins = await prisma.practice.count({
    where: { organizationId, name: { equals: name, mode: "insensitive" }, ...(exceptPracticeId ? { id: { not: exceptPracticeId } } : {}) },
  });
  return twins > 0;
}

function auditData(context: PracticeContext, action: string, entityType: string, entityId: string) {
  return { practiceId: context.access.practiceId, actorType: "USER" as const, actorUserId: context.user.id, action, entityType, entityId, changedFields: ["name"] };
}

export async function getPracticeNames(context: PracticeContext): Promise<PracticeNames> {
  assertSettings(context);
  const { access, db } = context;
  const [practice, organization] = await Promise.all([
    db.practice.findFirstOrThrow({ select: { name: true } }),
    // The organization is shared by its practices, so it is read by the base client.
    prisma.organization.findUniqueOrThrow({ where: { id: access.organizationId }, select: { name: true } }),
  ]);
  return { practiceName: practice.name, organizationName: organization.name, canRenameOrganization: can(access.role, "organization:edit") };
}

export async function renamePractice(context: PracticeContext, value: string) {
  assertSettings(context);
  const name = cleanPracticeName(value);
  const { access, db } = context;
  const current = await db.practice.findFirstOrThrow({ select: { name: true } });
  if (current.name === name) return;
  if (await practiceNameTaken(access.organizationId, name, access.practiceId)) {
    throw new AgendaError("practice_name_taken", "Another practice of the organization has this name");
  }
  await db.$transaction(async (tx) => {
    await tx.practice.update({ where: { id: access.practiceId }, data: { name } });
    await tx.auditEvent.create({ data: auditData(context, "practice.renamed", "Practice", access.practiceId) });
  });
}

/**
 * The organization crosses practices by definition, so it goes through the base client. Its
 * name stays unique, as `conta:criar --acrescentar` finds the organization by it (D-93). The
 * audit goes to the practice where the admin made the change.
 */
export async function renameOrganization(context: PracticeContext, value: string) {
  if (!can(context.access.role, "organization:edit")) throw new AgendaError("not_allowed", "Only the organization's admin renames it");
  const name = cleanName(value, "organization_name_required");
  const { organizationId } = context.access;
  const current = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } });
  if (current.name === name) return;
  const twins = await prisma.organization.count({ where: { id: { not: organizationId }, name: { equals: name, mode: "insensitive" } } });
  if (twins > 0) throw new AgendaError("organization_name_taken", "Another organization has this name");
  await prisma.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: organizationId }, data: { name } });
    await tx.auditEvent.create({ data: auditData(context, "organization.renamed", "Organization", organizationId) });
  });
}
