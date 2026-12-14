import type { AppointmentCategory } from "@/generated/prisma/enums";
import type { PracticeContext } from "@/lib/auth/access";
import { can } from "@/lib/auth/permissions";
import { isUuid } from "@/lib/db";
import { AgendaError } from "@/lib/agenda/errors";
import { replanAppointments } from "@/lib/cadence/plan";
import { findTypeColor } from "@/lib/domain/colors";

/**
 * "Tipos de atendimento" (PRD 4; D-12, D-14, D-42). The manager and the admin edit;
 * the secretary views; the professional sees the active types they offer, at their own
 * price. Types are deactivated, never deleted: appointments keep pointing at them.
 *
 * A type is offered by the professionals and at the locations its form marks (D-110).
 * The form shows only who is active, so saving keeps the links and prices of the
 * deactivated ones, which come back with them.
 */

/** Categories a type can have. Bloqueio is for time blocks, not for appointments (D-42). */
export const TYPE_CATEGORIES = [
  "CONSULTATION",
  "FOLLOW_UP",
  "PROCEDURE",
  "EXAM",
  "TELECONSULTATION",
] as const satisfies readonly AppointmentCategory[];

export const MIN_DURATION_MINUTES = 5;
export const MAX_DURATION_MINUTES = 480;
const MAX_PRICE_CENTS = 10_000_000;
const MAX_NAME = 80;
const MAX_PREPARATION = 500;

export type AppointmentTypeInput = {
  name: string;
  displayName: string | null;
  category: AppointmentCategory;
  durationMinutes: number;
  defaultPriceCents: number;
  color: string;
  preparation: string | null;
  cadenceId: string | null;
  /** Who offers the type and where (D-110): at least one of each, all active. */
  professionalIds: string[];
  locationIds: string[];
  /** Only for professionals who offer it; the others pay the type's price. */
  professionalPrices: { professionalId: string; priceCents: number }[];
};

export type AppointmentTypeRow = Awaited<ReturnType<typeof listAppointmentTypes>>[number];

const COMPARED_FIELDS = [
  "name",
  "displayName",
  "category",
  "durationMinutes",
  "defaultPriceCents",
  "color",
  "preparation",
  "cadenceId",
] as const;

export function isValidDuration(minutes: number) {
  return Number.isInteger(minutes) && minutes >= MIN_DURATION_MINUTES && minutes <= MAX_DURATION_MINUTES;
}

export function isValidPrice(cents: number) {
  return Number.isInteger(cents) && cents >= 0 && cents <= MAX_PRICE_CENTS;
}

export async function listAppointmentTypes({ user, access, db }: PracticeContext) {
  const ownOnly = !can(access.role, "appointment-types:view");
  const ownProfessionalIds = ownOnly
    ? (await db.professional.findMany({ where: { userId: user.id }, select: { id: true } })).map((row) => row.id)
    : [];
  const types = await db.appointmentType.findMany({
    where: ownOnly ? { active: true, professionals: { some: { professionalId: { in: ownProfessionalIds } } } } : {},
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: {
      cadence: { select: { name: true } },
      prices: { include: { professional: { select: { name: true } } }, orderBy: { professional: { name: "asc" } } },
      professionals: { select: { professionalId: true } },
      locations: { select: { locationId: true } },
    },
  });
  return types.map((type) => {
    const ownPrice = type.prices.find((price) => ownProfessionalIds.includes(price.professionalId));
    return {
      id: type.id,
      name: type.name,
      displayName: type.displayName,
      category: type.category,
      durationMinutes: type.durationMinutes,
      defaultPriceCents: type.defaultPriceCents,
      // For the professional, their own price (D-40: "Vê os próprios").
      priceCents: ownPrice?.priceCents ?? type.defaultPriceCents,
      color: type.color,
      preparation: type.preparation,
      cadenceId: type.cadenceId,
      cadenceName: type.cadence?.name ?? null,
      active: type.active,
      professionalPrices: ownOnly
        ? []
        : type.prices.map((price) => ({ professionalId: price.professionalId, professionalName: price.professional.name, priceCents: price.priceCents })),
      professionalIds: ownOnly ? [] : type.professionals.map((offer) => offer.professionalId),
      locationIds: ownOnly ? [] : type.locations.map((place) => place.locationId),
    };
  });
}

async function validate({ db }: PracticeContext, input: AppointmentTypeInput) {
  const name = input.name.trim();
  if (!name) throw new AgendaError("type_name_required", "Name is required");
  const displayName = input.displayName?.trim() || null;
  const preparation = input.preparation?.trim() || null;
  if (name.length > MAX_NAME || (displayName?.length ?? 0) > MAX_NAME || (preparation?.length ?? 0) > MAX_PREPARATION) {
    throw new AgendaError("invalid_text", "Text too long");
  }
  if (!(TYPE_CATEGORIES as readonly string[]).includes(input.category)) throw new AgendaError("invalid_category", `Invalid category ${input.category}`);
  if (!isValidDuration(input.durationMinutes)) throw new AgendaError("invalid_duration", "Invalid duration");
  if (!isValidPrice(input.defaultPriceCents)) throw new AgendaError("invalid_price", "Invalid price");
  const color = findTypeColor(input.color);
  if (!color) throw new AgendaError("invalid_color", `Color ${input.color} is not in the palette`);

  let cadenceId: string | null = null;
  if (input.cadenceId) {
    const cadence = isUuid(input.cadenceId) ? await db.cadence.findUnique({ where: { id: input.cadenceId } }) : null;
    if (!cadence) throw new AgendaError("cadence_unavailable", "Cadence not found in the practice");
    cadenceId = cadence.id;
  }

  const professionalIds = [...new Set(input.professionalIds)];
  if (professionalIds.length === 0) throw new AgendaError("type_professionals_required", "Nobody offers the type");
  if (!professionalIds.every(isUuid) || (await db.professional.count({ where: { id: { in: professionalIds }, active: true } })) !== professionalIds.length) {
    throw new AgendaError("professional_unavailable", "Professional not found in the practice or inactive");
  }
  const locationIds = [...new Set(input.locationIds)];
  if (locationIds.length === 0) throw new AgendaError("type_locations_required", "The type is offered nowhere");
  if (!locationIds.every(isUuid) || (await db.location.count({ where: { id: { in: locationIds }, active: true } })) !== locationIds.length) {
    throw new AgendaError("location_unavailable", "Location not found in the practice or inactive");
  }

  const pricedIds = input.professionalPrices.map((price) => price.professionalId);
  if (new Set(pricedIds).size !== pricedIds.length || !pricedIds.every((id) => professionalIds.includes(id))) {
    throw new AgendaError("professional_unavailable", "A price for a professional who does not offer the type");
  }
  if (!input.professionalPrices.every((price) => isValidPrice(price.priceCents))) throw new AgendaError("invalid_price", "Invalid professional price");

  return {
    fields: {
      name,
      displayName,
      category: input.category,
      durationMinutes: input.durationMinutes,
      defaultPriceCents: input.defaultPriceCents,
      color: color.hex,
      preparation,
      cadenceId,
    },
    professionalIds,
    locationIds,
    professionalPrices: input.professionalPrices,
  };
}

function assertCanEdit({ access }: PracticeContext) {
  if (!can(access.role, "appointment-types:edit")) throw new AgendaError("not_allowed", "Cannot edit appointment types");
}

export async function createAppointmentType(context: PracticeContext, input: AppointmentTypeInput) {
  assertCanEdit(context);
  const { fields, professionalIds, locationIds, professionalPrices } = await validate(context, input);
  const { user, access, db } = context;
  return db.$transaction(async (tx) => {
    const type = await tx.appointmentType.create({ data: { practiceId: access.practiceId, ...fields } });
    await tx.appointmentTypeProfessional.createMany({ data: professionalIds.map((professionalId) => ({ practiceId: access.practiceId, appointmentTypeId: type.id, professionalId })) });
    await tx.appointmentTypeLocation.createMany({ data: locationIds.map((locationId) => ({ practiceId: access.practiceId, appointmentTypeId: type.id, locationId })) });
    if (professionalPrices.length > 0) {
      await tx.appointmentTypePrice.createMany({
        data: professionalPrices.map((price) => ({ practiceId: access.practiceId, appointmentTypeId: type.id, ...price })),
      });
    }
    await tx.auditEvent.create({
      data: { practiceId: access.practiceId, actorType: "USER", actorUserId: user.id, action: "appointment_type.created", entityType: "AppointmentType", entityId: type.id, changedFields: [] },
    });
    return type;
  });
}

async function findType({ db }: PracticeContext, id: string) {
  const type = isUuid(id)
    ? await db.appointmentType.findUnique({
        where: { id },
        include: {
          prices: { include: { professional: { select: { active: true } } } },
          professionals: { include: { professional: { select: { active: true } } } },
          locations: { include: { location: { select: { active: true } } } },
        },
      })
    : null;
  if (!type) throw new AgendaError("type_unavailable", "Appointment type not found");
  return type;
}

/**
 * Changing a type never touches the values of appointments already booked: they
 * hold copies (D-12). A new cadence replans their dispatches after the next 24 h
 * (PRD 6, rule 7).
 */
export async function updateAppointmentType(context: PracticeContext, id: string, input: AppointmentTypeInput) {
  assertCanEdit(context);
  const current = await findType(context, id);
  const valid = await validate(context, input);
  const { fields } = valid;
  // The form shows only who is active: what it cannot show stays as it was.
  const professionalIds = [...valid.professionalIds, ...current.professionals.filter((offer) => !offer.professional.active).map((offer) => offer.professionalId)];
  const locationIds = [...valid.locationIds, ...current.locations.filter((place) => !place.location.active).map((place) => place.locationId)];
  const professionalPrices = [
    ...valid.professionalPrices,
    ...current.prices.filter((price) => !price.professional.active).map(({ professionalId, priceCents }) => ({ professionalId, priceCents })),
  ];
  const changedFields: string[] = COMPARED_FIELDS.filter((field) => current[field] !== fields[field]);
  const key = (values: string[]) => [...values].sort().join();
  if (key(current.professionals.map((offer) => offer.professionalId)) !== key(professionalIds)) changedFields.push("professionals");
  if (key(current.locations.map((place) => place.locationId)) !== key(locationIds)) changedFields.push("locations");
  const priceKey = (prices: { professionalId: string; priceCents: number }[]) => key(prices.map((price) => `${price.professionalId}:${price.priceCents}`));
  if (priceKey(current.prices) !== priceKey(professionalPrices)) changedFields.push("prices");
  if (changedFields.length === 0) return current;

  const { user, access, db } = context;
  const updated = await db.$transaction(async (tx) => {
    const type = await tx.appointmentType.update({ where: { id: current.id }, data: fields });
    if (changedFields.includes("professionals")) {
      await tx.appointmentTypeProfessional.deleteMany({ where: { appointmentTypeId: current.id, professionalId: { notIn: professionalIds } } });
      await tx.appointmentTypeProfessional.createMany({
        data: professionalIds.map((professionalId) => ({ practiceId: access.practiceId, appointmentTypeId: current.id, professionalId })),
        skipDuplicates: true,
      });
    }
    if (changedFields.includes("locations")) {
      await tx.appointmentTypeLocation.deleteMany({ where: { appointmentTypeId: current.id, locationId: { notIn: locationIds } } });
      await tx.appointmentTypeLocation.createMany({
        data: locationIds.map((locationId) => ({ practiceId: access.practiceId, appointmentTypeId: current.id, locationId })),
        skipDuplicates: true,
      });
    }
    if (changedFields.includes("prices")) {
      await tx.appointmentTypePrice.deleteMany({ where: { appointmentTypeId: current.id } });
      await tx.appointmentTypePrice.createMany({
        data: professionalPrices.map((price) => ({ practiceId: access.practiceId, appointmentTypeId: current.id, ...price })),
      });
    }
    await tx.auditEvent.create({
      data: { practiceId: access.practiceId, actorType: "USER", actorUserId: user.id, action: "appointment_type.updated", entityType: "AppointmentType", entityId: current.id, changedFields },
    });
    return type;
  });
  if (changedFields.includes("cadenceId")) await replanAppointments(db, { appointmentTypeId: current.id }, new Date());
  return updated;
}

export async function setAppointmentTypeActive(context: PracticeContext, id: string, active: boolean) {
  assertCanEdit(context);
  const current = await findType(context, id);
  if (current.active === active) return;
  const { user, access, db } = context;
  await db.$transaction(async (tx) => {
    await tx.appointmentType.update({ where: { id: current.id }, data: { active } });
    await tx.auditEvent.create({
      data: {
        practiceId: access.practiceId,
        actorType: "USER",
        actorUserId: user.id,
        action: active ? "appointment_type.reactivated" : "appointment_type.deactivated",
        entityType: "AppointmentType",
        entityId: current.id,
        changedFields: ["active"],
      },
    });
  });
}
