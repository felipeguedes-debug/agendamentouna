import { AgendaError } from "@/lib/agenda/errors";
import type { PracticeContext } from "@/lib/auth/access";
import { can } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db";
import { cleanLocationFields } from "@/lib/locations/locations";
import { cleanPracticeName, practiceNameTaken } from "./names";

/**
 * A new practice of the organization (D-111). The organization's admin creates it from
 * Configurações and reaches it at once, as admin of every practice of the organization
 * (D-39). It comes with its first location, as the agenda's time zone comes from it (D-41),
 * and nothing else: types, professionals and users are set up on its own screens.
 *
 * A new practice lies outside the practice the admin is in, so it is written through the
 * base client, as the operator's `conta:criar` does (D-93).
 */

export type NewPracticeInput = { practiceName: string; locationName: string; address: string; timeZone: string };

/** The operator's command signs as the system; the screen, as the admin. */
export type CreationActor = { actorType: "SYSTEM" } | { actorType: "USER"; actorUserId: string };

type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** The practice and its first location, with the start of its audit trail. Fields already clean. */
export async function insertPracticeWithLocation(tx: Transaction, organizationId: string, input: NewPracticeInput, actor: CreationActor) {
  const practice = await tx.practice.create({ data: { organizationId, name: input.practiceName } });
  const location = await tx.location.create({ data: { practiceId: practice.id, name: input.locationName, address: input.address, timeZone: input.timeZone } });
  const event = (action: string, entityType: string, entityId: string, changedFields: string[]) => ({ practiceId: practice.id, ...actor, action, entityType, entityId, changedFields });
  await tx.auditEvent.createMany({
    data: [event("practice.created", "Practice", practice.id, ["name"]), event("location.created", "Location", location.id, ["name", "address", "timeZone"])],
  });
  return practice;
}

function assertOrganizationAdmin({ access }: PracticeContext) {
  if (!can(access.role, "organization:edit")) throw new AgendaError("not_allowed", "Only the organization's admin manages its practices");
}

/** The practices of the admin's organization, by name. Base client: they span practices. */
export async function listOrganizationPractices(context: PracticeContext) {
  assertOrganizationAdmin(context);
  const { organizationId, practiceId } = context.access;
  const practices = await prisma.practice.findMany({ where: { organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return practices.map((practice) => ({ ...practice, current: practice.id === practiceId }));
}

export async function createOrganizationPractice(context: PracticeContext, input: NewPracticeInput) {
  assertOrganizationAdmin(context);
  const practiceName = cleanPracticeName(input.practiceName);
  const location = cleanLocationFields({ name: input.locationName, address: input.address, timeZone: input.timeZone });
  const { organizationId } = context.access;
  if (await practiceNameTaken(organizationId, practiceName)) throw new AgendaError("practice_name_taken", "Another practice of the organization has this name");

  const practice = await prisma.$transaction((tx) =>
    insertPracticeWithLocation(tx, organizationId, { practiceName, locationName: location.name, address: location.address, timeZone: location.timeZone }, { actorType: "USER", actorUserId: context.user.id }),
  );
  return { practiceId: practice.id };
}
