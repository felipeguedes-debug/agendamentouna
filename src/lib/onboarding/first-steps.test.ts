import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PracticeContext } from "@/lib/auth/access";
import { changeAppointmentStatus, createAppointment } from "@/lib/appointments/appointments";
import { prisma } from "@/lib/db";
import { inngest } from "@/lib/inngest/client";
import { createPatientQuick } from "@/lib/patients/patients";
import { addMember, createPractice, createUser } from "../../../tests/helpers/auth";
import { contextAs, createAgendaFixture, type AgendaFixture } from "../../../tests/helpers/practice";
import { dismissFirstSteps, firstStepsToOpen, loadFirstSteps, type FirstSteps } from "./first-steps";

// Primeiros passos (D-112): each role's list on its first access to a practice, ticked
// by what already exists, until the person closes it in that practice.

vi.spyOn(inngest, "send").mockResolvedValue({ ids: [] } as never);

afterAll(async () => {
  await prisma.$disconnect();
});

const keys = (list: FirstSteps) => list.steps.map((step) => step.key);
const done = (list: FirstSteps) => list.steps.filter((step) => step.done).map((step) => step.key);

async function linkGoogle(professionalId: string, status: "ACTIVE" | "REVOKED" = "ACTIVE") {
  const connection = await prisma.googleConnection.create({
    data: { googleSubject: `first-steps-${randomUUID()}`, email: "google@example.com", refreshTokenEncrypted: "x", status },
  });
  await prisma.professional.update({ where: { id: professionalId }, data: { googleConnectionId: connection.id } });
}

async function connectWhatsapp(practiceId: string, professionalId: string, status: "CONNECTED" | "PENDING_QR" = "CONNECTED") {
  await prisma.whatsappInstance.create({
    data: { practiceId, professionalId, providerInstanceId: randomUUID(), apiUrl: "https://exemplo.test", tokenEncrypted: "x", status },
  });
}

async function addHours(fixture: AgendaFixture, professionalId: string) {
  await prisma.workingHours.create({
    data: { practiceId: fixture.practiceId, professionalId, locationId: fixture.locations.aldeota.id, weekday: 1, startTime: "08:00", endTime: "12:00" },
  });
}

describe("the setup list of the manager and the admin", () => {
  it("follows the guide's order and starts all pending in an empty practice", async () => {
    const empty = await createPractice(`Conta Vazia ${randomUUID().slice(0, 8)}`);
    const admin = await loadFirstSteps(await contextAs(empty, "ORG_ADMIN"));
    expect(keys(admin)).toEqual(["two_factor", "professionals", "hours", "types", "team", "google", "whatsapp", "cadence", "patients"]);
    expect(done(admin)).toEqual([]);
    expect(admin.title).toBe("Primeiros passos da conta");

    const manager = await loadFirstSteps(await contextAs(empty, "PRACTICE_MANAGER"));
    expect(keys(manager)).toEqual(keys(admin));
    expect(manager.steps.find((step) => step.key === "hours")?.href).toBe(`/conta/${empty.practiceId}/unidades/horarios`);
    expect(manager.steps.find((step) => step.key === "two_factor")?.href).toBe("/seguranca");
  });

  it("ticks what the practice has, and needs every active professional for hours, Google and WhatsApp", async () => {
    const fixture = await createAgendaFixture(`Conta Montada ${randomUUID().slice(0, 8)}`);
    const manager = await contextAs(fixture, "PRACTICE_MANAGER");
    const { ana, bruno } = fixture.professionals;

    // The fixture has professionals, types, a cadence and a patient; nobody else is on the team.
    expect(done(await loadFirstSteps(manager))).toEqual(["professionals", "types", "cadence", "patients"]);

    await addHours(fixture, ana.id);
    await linkGoogle(ana.id);
    await connectWhatsapp(fixture.practiceId, ana.id);
    await linkGoogle(bruno.id, "REVOKED");
    await connectWhatsapp(fixture.practiceId, bruno.id, "PENDING_QR");
    expect(done(await loadFirstSteps(manager))).toEqual(["professionals", "types", "cadence", "patients"]);

    // A deactivated professional no longer holds the practice back.
    await prisma.professional.update({ where: { id: bruno.id }, data: { active: false } });
    expect(done(await loadFirstSteps(manager))).toEqual(["professionals", "hours", "types", "google", "whatsapp", "cadence", "patients"]);

    const secretary = await createUser("first-steps-team");
    await addMember(secretary.id, fixture.practiceId, "SECRETARY");
    await prisma.user.update({ where: { id: manager.user.id }, data: { twoFactorEnabled: true } });
    const list = await loadFirstSteps(manager);
    expect(list.steps.every((step) => step.done)).toBe(true);
    expect(await firstStepsToOpen(manager)).toBeNull();
  });

  it("does not count a revoked member nor the person reading", async () => {
    const fixture = await createPractice(`Conta Equipe ${randomUUID().slice(0, 8)}`);
    const manager = await contextAs(fixture, "PRACTICE_MANAGER");
    const former = await createUser("first-steps-former");
    await addMember(former.id, fixture.practiceId, "SECRETARY", { revoked: true });
    expect(done(await loadFirstSteps(manager))).not.toContain("team");

    await prisma.invitation.create({
      data: {
        practiceId: fixture.practiceId,
        email: "convidada@example.com",
        role: "SECRETARY",
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    expect(done(await loadFirstSteps(manager))).toContain("team");
  });
});

describe("the secretary's list", () => {
  let fixture: AgendaFixture;
  let secretary: PracticeContext;

  beforeAll(async () => {
    fixture = await createAgendaFixture(`Conta Secretária ${randomUUID().slice(0, 8)}`);
    secretary = await contextAs(fixture, "SECRETARY");
  });

  it("ticks her own first patient, appointment and status change, not someone else's", async () => {
    const list = await loadFirstSteps(secretary);
    expect(keys(list)).toEqual(["two_factor", "first_patient", "first_appointment", "first_status"]);
    expect(list.title).toBe("Primeiros passos na agenda");

    // A colleague's work does not count for her.
    const colleague = await contextAs(fixture, "SECRETARY");
    await createPatientQuick(colleague, { name: "Paciente da Colega", phone: "+5585997001001" });
    expect(done(await loadFirstSteps(secretary))).toEqual([]);

    const patient = await createPatientQuick(secretary, { name: "Paciente Primeiro Passo", phone: "+5585997001002" });
    const { id } = await createAppointment(secretary, {
      patientId: patient.id,
      professionalId: fixture.professionals.ana.id,
      locationId: fixture.locations.aldeota.id,
      appointmentTypeId: fixture.types.consultation.id,
      date: "2027-06-01",
      time: "09:00",
    });
    expect(done(await loadFirstSteps(secretary))).toEqual(["first_patient", "first_appointment"]);

    await changeAppointmentStatus(secretary, { appointmentId: id, to: "CONFIRMED" });
    expect(done(await loadFirstSteps(secretary))).toEqual(["first_patient", "first_appointment", "first_status"]);
  });
});

describe("the professional's list", () => {
  it("ticks their own Google and a device with alerts on", async () => {
    const fixture = await createAgendaFixture(`Conta Profissional ${randomUUID().slice(0, 8)}`);
    const { ana, bruno } = fixture.professionals;
    const professional = await contextAs(fixture, "PROFESSIONAL", { professionalId: ana.id });

    const list = await loadFirstSteps(professional);
    expect(keys(list)).toEqual(["two_factor", "own_google", "phone_app"]);
    expect(list.steps.find((step) => step.key === "phone_app")?.href).toBe(`/pwa/${fixture.practiceId}`);
    expect(list.steps.find((step) => step.key === "own_google")?.href).toBe(`/conta/${fixture.practiceId}/perfil`);

    // Another professional's Google is not theirs.
    await linkGoogle(bruno.id);
    expect(done(await loadFirstSteps(professional))).toEqual([]);

    await linkGoogle(ana.id);
    const session = await prisma.session.create({ data: { userId: professional.user.id, token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) } });
    await prisma.pushSubscription.create({ data: { userId: professional.user.id, sessionId: session.id, endpointHash: randomUUID(), keysEncrypted: "x" } });
    expect(done(await loadFirstSteps(professional))).toEqual(["own_google", "phone_app"]);
  });
});

describe("opening and closing", () => {
  it("opens until the person closes it in that practice, on any device", async () => {
    const first = await createPractice(`Conta Fechar A ${randomUUID().slice(0, 8)}`);
    const second = await createPractice(`Conta Fechar B ${randomUUID().slice(0, 8)}`, { organizationId: first.organizationId });
    const admin = await contextAs(first, "ORG_ADMIN");
    const adminElsewhere = await contextAs(second, "ORG_ADMIN");
    const sameAdminElsewhere: PracticeContext = { ...adminElsewhere, user: admin.user };

    expect((await firstStepsToOpen(admin))?.steps.length).toBe(9);
    await dismissFirstSteps(admin);
    await dismissFirstSteps(admin);
    expect(await firstStepsToOpen(admin)).toBeNull();
    // Closed in one practice only: the new practice still opens it.
    expect(await firstStepsToOpen(sameAdminElsewhere)).not.toBeNull();
    // And someone else in the same practice still gets it.
    expect(await firstStepsToOpen(await contextAs(first, "PRACTICE_MANAGER"))).not.toBeNull();
    // Closed, the list still loads for the user menu.
    expect(keys(await loadFirstSteps(admin))).toHaveLength(9);
    expect(await prisma.firstStepsDismissal.count({ where: { practiceId: first.practiceId, userId: admin.user.id } })).toBe(1);
  });
});
