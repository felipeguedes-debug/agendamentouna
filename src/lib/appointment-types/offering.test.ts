import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AgendaError } from "@/lib/agenda/errors";
import type { PracticeContext } from "@/lib/auth/access";
import { createAppointment, rescheduleAppointment, type CreateAppointmentInput } from "@/lib/appointments/appointments";
import { prisma } from "@/lib/db";
import { inngest } from "@/lib/inngest/client";
import { contextAs, createAgendaFixture, type AgendaFixture } from "../../../tests/helpers/practice";
import { createAppointmentType, listAppointmentTypes, updateAppointmentType, type AppointmentTypeInput } from "./appointment-types";

// A type is offered by the professionals and at the locations its form marks (D-110):
// booking anything else is refused, and the form never shows who is deactivated.

vi.spyOn(inngest, "send").mockResolvedValue({ ids: [] } as never);

let fixture: AgendaFixture;
let manager: PracticeContext;
let secretary: PracticeContext;

beforeAll(async () => {
  fixture = await createAgendaFixture("Consultório Oferta de Tipos");
  manager = await contextAs(fixture, "PRACTICE_MANAGER");
  secretary = await contextAs(fixture, "SECRETARY");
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

function input(overrides: Partial<AppointmentTypeInput> = {}): AppointmentTypeInput {
  return {
    name: "Retorno da Ana",
    displayName: null,
    category: "FOLLOW_UP",
    durationMinutes: 20,
    defaultPriceCents: 0,
    color: "#0F766E",
    preparation: null,
    cadenceId: null,
    professionalIds: [fixture.professionals.ana.id],
    locationIds: [fixture.locations.aldeota.id],
    professionalPrices: [],
    ...overrides,
  };
}

let day = 0;
function booking(overrides: Partial<CreateAppointmentInput>): CreateAppointmentInput {
  day += 1;
  return {
    patientId: fixture.patient.id,
    professionalId: fixture.professionals.ana.id,
    locationId: fixture.locations.aldeota.id,
    appointmentTypeId: fixture.types.consultation.id,
    date: `2027-05-${String(day).padStart(2, "0")}`,
    time: "09:00",
    ...overrides,
  };
}

describe("who offers a type and where", () => {
  it("asks for at least one professional and one location, and prices only who offers it", async () => {
    expect(await code(createAppointmentType(manager, input({ professionalIds: [] })))).toBe("type_professionals_required");
    expect(await code(createAppointmentType(manager, input({ locationIds: [] })))).toBe("type_locations_required");
    expect(await code(createAppointmentType(manager, input({ professionalPrices: [{ professionalId: fixture.professionals.bruno.id, priceCents: 1000 }] })))).toBe(
      "professional_unavailable",
    );
  });

  it("does not accept a deactivated professional or location in a new choice", async () => {
    const gone = await fixture.db.professional.create({ data: { practiceId: fixture.practiceId, name: "Dr. Inativo Oferta", active: false } });
    expect(await code(createAppointmentType(manager, input({ professionalIds: [gone.id] })))).toBe("professional_unavailable");
  });

  it("books only who offers the type, where it is offered", async () => {
    const type = await createAppointmentType(manager, input());

    expect(await code(createAppointment(secretary, booking({ appointmentTypeId: type.id })))).toBe("ok");
    expect(await code(createAppointment(secretary, booking({ appointmentTypeId: type.id, professionalId: fixture.professionals.bruno.id })))).toBe("type_not_offered");
    expect(await code(createAppointment(secretary, booking({ appointmentTypeId: type.id, locationId: fixture.locations.manaus.id })))).toBe("type_not_offered");
  });

  it("moves an appointment only to a professional and location that offer its type", async () => {
    const type = await createAppointmentType(manager, input({ name: "Só na Aldeota" }));
    const { id } = await createAppointment(secretary, booking({ appointmentTypeId: type.id }));
    const move = booking({});

    expect(await code(rescheduleAppointment(secretary, { appointmentId: id, date: move.date, time: "10:00", locationId: fixture.locations.manaus.id }))).toBe("type_not_offered");
    expect(await code(rescheduleAppointment(secretary, { appointmentId: id, date: move.date, time: "10:00" }))).toBe("ok");
  });

  it("lists who offers each type and where, for the form and the booking", async () => {
    const type = await createAppointmentType(manager, input({ name: "Listado" }));
    const row = (await listAppointmentTypes(secretary)).find((candidate) => candidate.id === type.id);
    expect(row).toMatchObject({ professionalIds: [fixture.professionals.ana.id], locationIds: [fixture.locations.aldeota.id] });
  });

  it("shows the professional in Tipos only the types they offer", async () => {
    const type = await createAppointmentType(manager, input({ name: "Só da Ana" }));
    const ana = await contextAs(fixture, "PROFESSIONAL", { professionalId: fixture.professionals.ana.id });
    const bruno = await contextAs(fixture, "PROFESSIONAL", { professionalId: fixture.professionals.bruno.id });

    expect((await listAppointmentTypes(ana)).map((row) => row.id)).toContain(type.id);
    expect((await listAppointmentTypes(bruno)).map((row) => row.id)).not.toContain(type.id);
  });

  it("keeps the link and the price of a professional deactivated after the type was saved", async () => {
    const carla = await fixture.db.professional.create({ data: { practiceId: fixture.practiceId, name: "Dra. Carla Oferta" } });
    const type = await createAppointmentType(
      manager,
      input({ name: "Com a Carla", professionalIds: [fixture.professionals.ana.id, carla.id], professionalPrices: [{ professionalId: carla.id, priceCents: 9000 }] }),
    );
    await fixture.db.professional.update({ where: { id: carla.id }, data: { active: false } });

    // The form no longer shows her, so it sends only Ana.
    await updateAppointmentType(manager, type.id, input({ name: "Com a Carla", durationMinutes: 25 }));

    const offers = await fixture.db.appointmentTypeProfessional.findMany({ where: { appointmentTypeId: type.id }, select: { professionalId: true } });
    expect(offers.map((offer) => offer.professionalId).sort()).toEqual([fixture.professionals.ana.id, carla.id].sort());
    expect(await fixture.db.appointmentTypePrice.findMany({ where: { appointmentTypeId: type.id }, select: { professionalId: true, priceCents: true } })).toEqual([
      { professionalId: carla.id, priceCents: 9000 },
    ]);
  });

  it("stops offering a type when the manager unchecks a professional", async () => {
    const type = await createAppointmentType(manager, input({ name: "Dos dois", professionalIds: [fixture.professionals.ana.id, fixture.professionals.bruno.id] }));
    await updateAppointmentType(manager, type.id, input({ name: "Dos dois" }));

    expect(await code(createAppointment(secretary, booking({ appointmentTypeId: type.id, professionalId: fixture.professionals.bruno.id })))).toBe("type_not_offered");
    const audit = await fixture.db.auditEvent.findFirst({ where: { entityId: type.id, action: "appointment_type.updated" } });
    expect(audit?.changedFields).toEqual(["professionals"]);
  });
});
