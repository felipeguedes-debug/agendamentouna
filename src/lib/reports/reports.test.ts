import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppointmentStatus, LeadSource } from "@/generated/prisma/enums";
import type { PracticeContext } from "@/lib/auth/access";
import { prisma } from "@/lib/db";
import { contextAs, createAgendaFixture, type AgendaFixture } from "../../../tests/helpers/practice";
import { exportReport } from "./export";
import { loadBilling, loadBirthdays, loadNoShows, loadPatientsReport, loadReactivation, loadRepeatNoShows } from "./reports";

// The reports of D-113 read through the practice-scoped client. Numbers counted by hand.

// Tuesday, 15 December 2026, noon in Fortaleza.
const NOW = new Date("2026-12-15T15:00:00Z");
const MONTH = "2026-12";

let phone = 0;
async function patient(fixture: AgendaFixture, name: string, data: { birthDate?: string; insurance?: string; anonymizedAt?: Date; leadSource?: LeadSource; referredBy?: string } = {}) {
  phone += 1;
  return fixture.db.patient.create({
    data: { practiceId: fixture.practiceId, name, phone: `+55859770${String(phone).padStart(5, "0")}`, ...data, birthDate: data.birthDate ? new Date(`${data.birthDate}T00:00:00Z`) : null },
  });
}

type Extra = { professional?: "ana" | "bruno"; type?: "consultation" | "procedure"; location?: "aldeota" | "manaus"; insurance?: string; leadSource?: LeadSource; priceCents?: number };

/** `local` is the wall clock of Fortaleza. */
function visit(fixture: AgendaFixture, patientId: string, local: string, status: AppointmentStatus, extra: Extra = {}) {
  const startsAt = new Date(`${local}:00-03:00`);
  return fixture.db.appointment.create({
    data: {
      practiceId: fixture.practiceId,
      patientId,
      professionalId: fixture.professionals[extra.professional ?? "ana"].id,
      locationId: fixture.locations[extra.location ?? "aldeota"].id,
      appointmentTypeId: fixture.types[extra.type ?? "consultation"].id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      durationMinutes: 30,
      priceCents: extra.priceCents ?? 45000,
      status,
      insurance: extra.insurance ?? "Particular",
      leadSource: extra.leadSource ?? null,
    },
  });
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("billing", () => {
  let fixture: AgendaFixture;
  let manager: PracticeContext;

  beforeAll(async () => {
    fixture = await createAgendaFixture("Consultório Faturamento");
    manager = await contextAs(fixture, "PRACTICE_MANAGER");
    const { id } = fixture.patient;
    await visit(fixture, id, "2026-12-01T09:00", "COMPLETED", { insurance: "Unimed", leadSource: "INSTAGRAM" });
    await visit(fixture, id, "2026-12-02T09:00", "COMPLETED", { professional: "bruno", type: "procedure", priceCents: 80000 });
    await visit(fixture, id, "2026-12-03T09:00", "NO_SHOW");
    await visit(fixture, id, "2026-12-04T09:00", "CONFIRMED"); // Sem baixa
    await visit(fixture, id, "2026-12-15T16:00", "SCHEDULED"); // later today: not Sem baixa
    await visit(fixture, id, "2026-12-16T09:00", "CANCELED_BY_PATIENT");
    // 00:30 of 1 January in Fortaleza is still 31 December in Manaus.
    await visit(fixture, id, "2027-01-01T00:30", "SCHEDULED", { location: "manaus", priceCents: 10000 });
    await visit(fixture, id, "2027-01-01T00:30", "SCHEDULED", { professional: "bruno" });
    await visit(fixture, id, "2026-11-30T23:30", "COMPLETED", { priceCents: 20000 });
  });

  it("adds the month on the calendar of each location", async () => {
    const report = await loadBilling(manager, MONTH, NOW);
    // 450 + 800 + 450 + 450 + 450 + 100 of Manaus.
    expect(report.total).toEqual({ predictedCents: 270000, realizedCents: 125000, withoutClosingCents: 45000, completed: 2, averageTicketCents: 62500 });
    expect(report.byProfessional.map((row) => [row.label, row.realizedCents, row.predictedCents])).toEqual([
      ["Dr. Bruno Teste", 80000, 80000],
      ["Dra. Ana Teste", 45000, 190000],
    ]);
    expect(report.byInsurance.map((row) => [row.label, row.realizedCents])).toEqual([
      ["Particular", 80000],
      ["Unimed", 45000],
    ]);
    expect(report.byLocation.map((row) => [row.label, row.predictedCents])).toEqual([
      ["Unidade Aldeota", 260000],
      ["Unidade Manaus", 10000],
    ]);
    expect(report.byLeadSource.map((row) => row.label)).toEqual(["Não informada", "Instagram"]);
  });

  it("shows the last twelve months with the same sums", async () => {
    const { months, total } = await loadBilling(manager, MONTH, NOW);
    expect(months).toHaveLength(12);
    expect(months[0].month).toBe("2026-01");
    expect(months.at(-1)).toEqual({ month: "2026-12", predictedCents: total.predictedCents, realizedCents: total.realizedCents });
    expect(months.at(-2)).toEqual({ month: "2026-11", predictedCents: 20000, realizedCents: 20000 });
  });

  it("is the manager's and the admin's; the professional sees their own and the secretary nothing", async () => {
    const bruno = await contextAs(fixture, "PROFESSIONAL", { professionalId: fixture.professionals.bruno.id });
    const own = await loadBilling(bruno, MONTH, NOW);
    expect(own.ownOnly).toBe(true);
    expect(own.total).toMatchObject({ predictedCents: 80000, realizedCents: 80000 });
    expect(own.months.at(-1)).toMatchObject({ predictedCents: 80000 });
    // A professional without a record in the practice has no appointments, not everyone's.
    expect((await loadBilling(await contextAs(fixture, "PROFESSIONAL"), MONTH, NOW)).total.predictedCents).toBe(0);
    await expect(loadBilling(await contextAs(fixture, "SECRETARY"), MONTH, NOW)).rejects.toMatchObject({ code: "not_allowed" });
    expect((await loadBilling(await contextAs(fixture, "ORG_ADMIN"), MONTH, NOW)).total.realizedCents).toBe(125000);
  });

  it("does not read another practice", async () => {
    const other = await createAgendaFixture("Consultório Faturamento Vizinho");
    expect((await loadBilling(await contextAs(other, "PRACTICE_MANAGER"), MONTH, NOW)).total.predictedCents).toBe(0);
  });
});

describe("patients", () => {
  it("counts registered, active and new, with the source of the first appointment", async () => {
    const fixture = await createAgendaFixture("Consultório Novos Pacientes");
    const secretary = await contextAs(fixture, "SECRETARY");
    const { id: maria } = fixture.patient;
    // Old patient, active: seen in the last twelve months.
    await visit(fixture, maria, "2026-03-10T09:00", "COMPLETED");
    await visit(fixture, maria, "2026-12-10T09:00", "SCHEDULED", { leadSource: "INSTAGRAM" });
    // New: the canceled one before does not count as the first appointment.
    const nina = await patient(fixture, "Nina Nova");
    await visit(fixture, nina.id, "2026-11-20T09:00", "CANCELED_BY_PATIENT", { leadSource: "WEBSITE" });
    await visit(fixture, nina.id, "2026-12-05T09:00", "COMPLETED", { leadSource: "REFERRAL", insurance: "Unimed" });
    await visit(fixture, nina.id, "2026-12-12T09:00", "SCHEDULED", { leadSource: "INSTAGRAM" });
    // Registered, never booked; seen too long ago; erased.
    await patient(fixture, "Otto Cadastrado");
    const pia = await patient(fixture, "Pia Antiga");
    await visit(fixture, pia.id, "2025-10-01T09:00", "COMPLETED");
    const gone = await patient(fixture, "Paciente excluído", { anonymizedAt: NOW });
    await visit(fixture, gone.id, "2026-12-03T09:00", "COMPLETED");

    const report = await loadPatientsReport(secretary, MONTH);
    expect(report).toMatchObject({ registered: 4, active: 2, newCount: 1 });
    expect(report.newPatients).toEqual([
      expect.objectContaining({ id: nina.id, name: "Nina Nova", firstDate: "2026-12-05", leadSource: "Indicação de paciente", referredBy: null, insurance: "Unimed", professionalName: "Dra. Ana Teste", status: "COMPLETED" }),
    ]);
    expect(report.byLeadSource).toEqual([{ key: "REFERRAL", label: "Indicação de paciente", count: 1 }]);
    expect(report.byInsurance).toEqual([{ key: "unimed", label: "Unimed", count: 1 }]);

    await expect(loadPatientsReport(await contextAs(fixture, "PROFESSIONAL", { professionalId: fixture.professionals.ana.id }), MONTH)).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("how the patient got to know the practice (D-115)", () => {
  it("comes from the registration before the appointment in Pacientes, and fills what the appointment does not say in Faturamento", async () => {
    const fixture = await createAgendaFixture("Consultório Origem do Cadastro");
    const manager = await contextAs(fixture, "PRACTICE_MANAGER");
    const iva = await patient(fixture, "Iva Indicada", { leadSource: "DOCTOR_REFERRAL", referredBy: "Dr. Exemplo" });
    await visit(fixture, iva.id, "2026-12-02T09:00", "COMPLETED", { leadSource: "INSTAGRAM", priceCents: 10000 });
    await visit(fixture, iva.id, "2026-12-09T09:00", "COMPLETED", { priceCents: 20000 });

    const report = await loadPatientsReport(manager, MONTH);
    expect(report.newPatients).toEqual([expect.objectContaining({ name: "Iva Indicada", leadSource: "Indicação de médico", referredBy: "Dr. Exemplo" })]);
    expect(report.byLeadSource).toEqual([{ key: "DOCTOR_REFERRAL", label: "Indicação de médico", count: 1 }]);
    expect((await loadBilling(manager, MONTH, NOW)).byLeadSource.map((row) => [row.label, row.realizedCents])).toEqual([
      ["Indicação de médico", 20000],
      ["Instagram", 10000],
    ]);
    const [header, row] = (await exportReport(manager, "pacientes", { mes: MONTH }, NOW)).csv.replace("\ufeff", "").split("\r\n");
    expect(header).toBe("Primeiro agendamento;Paciente;Celular;Origem;Quem indicou;Convênio;Profissional;Status");
    expect(row).toContain(";Indicação de médico;Dr. Exemplo;Particular;");
  });
});

describe("no-shows", () => {
  let fixture: AgendaFixture;

  beforeAll(async () => {
    fixture = await createAgendaFixture("Consultório Faltas");
    const { id: maria } = fixture.patient;
    const raul = await patient(fixture, "Raul Falta Sempre");
    await visit(fixture, raul.id, "2026-12-07T18:00", "NO_SHOW"); // Monday
    await visit(fixture, raul.id, "2026-12-11T08:00", "NO_SHOW", { professional: "bruno" }); // Friday
    await visit(fixture, raul.id, "2026-12-20T08:00", "SCHEDULED");
    await visit(fixture, maria, "2026-12-11T08:00", "COMPLETED");
    await visit(fixture, maria, "2026-12-11T09:00", "CANCELED_BY_PATIENT");
    await visit(fixture, maria, "2026-12-11T10:00", "RESCHEDULED");
    await visit(fixture, maria, "2026-12-11T11:00", "CONFIRMED"); // Sem baixa
    await visit(fixture, maria, "2026-06-01T09:00", "NO_SHOW"); // only one in the year
    const old = await patient(fixture, "Sara De Antes");
    await visit(fixture, old.id, "2025-12-01T09:00", "NO_SHOW"); // out of the twelve months
    await visit(fixture, old.id, "2026-01-10T09:00", "NO_SHOW");
  });

  it("cuts the rate of D-13 by weekday, hour, professional and type", async () => {
    const report = await loadNoShows(await contextAs(fixture, "SECRETARY"), MONTH, NOW);
    expect(report.total).toMatchObject({ noShow: 2, completed: 1, withoutClosing: 1 });
    expect(report.total.rate.value).toBeCloseTo(2 / 3);
    expect(report).toMatchObject({ canceledByPatient: 1, rescheduled: 1, ownOnly: false });
    expect(report.byWeekday.map((row) => [row.label, row.noShow])).toEqual([
      ["Segunda", 1],
      ["Sexta", 1],
    ]);
    expect(report.byHour.map((row) => row.label)).toEqual(["08h", "11h", "18h"]);
    expect(report.byProfessional.map((row) => [row.label, row.noShow])).toEqual([
      ["Dr. Bruno Teste", 1],
      ["Dra. Ana Teste", 1],
    ]);
  });

  it("lists who missed twice in twelve months, with the next appointment", async () => {
    const { rows, total } = await loadRepeatNoShows(await contextAs(fixture, "SECRETARY"), {}, NOW);
    expect(total).toBe(1);
    expect(rows).toEqual([expect.objectContaining({ name: "Raul Falta Sempre", noShows: 2, lastNoShowDate: "2026-12-11", nextDate: "2026-12-20" })]);
  });

  it("gives the professional their own numbers and no list of patients", async () => {
    const ana = await contextAs(fixture, "PROFESSIONAL", { professionalId: fixture.professionals.ana.id });
    expect(await loadNoShows(ana, MONTH, NOW)).toMatchObject({ ownOnly: true, total: { noShow: 1, completed: 1 } });
    await expect(loadRepeatNoShows(ana, {}, NOW)).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("birthdays", () => {
  it("lists today, the week over the turn of the year and the month, in order", async () => {
    const fixture = await createAgendaFixture("Consultório Aniversários");
    const secretary = await contextAs(fixture, "SECRETARY");
    const ana = await patient(fixture, "Ana De Hoje", { birthDate: "1980-12-15" });
    await patient(fixture, "Beto Do Começo", { birthDate: "1990-12-02" });
    await patient(fixture, "Caio De Janeiro", { birthDate: "2000-01-01" });
    await patient(fixture, "Duda Excluída", { birthDate: "1980-12-15", anonymizedAt: NOW });
    await visit(fixture, ana.id, "2026-10-01T09:00", "COMPLETED");
    await fixture.db.contactConsent.create({ data: { practiceId: fixture.practiceId, patientId: ana.id, granted: true, channel: "FORM" } });

    expect((await loadBirthdays(secretary, "hoje", {}, NOW)).rows).toEqual([
      expect.objectContaining({ id: ana.id, name: "Ana De Hoje", date: "2026-12-15", age: 46, lastDate: "2026-10-01", nextDate: null, consent: "granted" }),
    ]);
    expect((await loadBirthdays(secretary, "mes", {}, NOW)).rows.map((row) => row.name)).toEqual(["Beto Do Começo", "Ana De Hoje"]);
    const turn = await loadBirthdays(secretary, "7-dias", {}, new Date("2026-12-28T15:00:00Z"));
    expect(turn.rows.map((row) => [row.name, row.date, row.age])).toEqual([["Caio De Janeiro", "2027-01-01", 27]]);
    // How many have the date at all, so an empty list is not read as "no birthdays".
    expect(turn).toMatchObject({ registered: 4, withBirthDate: 3 });

    const limited = await loadBirthdays(secretary, "mes", { limit: 1 }, NOW);
    expect([limited.total, limited.rows.length]).toEqual([2, 1]);
    await expect(loadBirthdays(await contextAs(fixture, "PROFESSIONAL"), "mes", {}, NOW)).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("reactivation", () => {
  it("lists who was seen, has not come back and has nothing booked, the most recent first", async () => {
    const fixture = await createAgendaFixture("Consultório Reativação");
    const secretary = await contextAs(fixture, "SECRETARY");
    const seven = await patient(fixture, "Sete Meses");
    await visit(fixture, seven.id, "2026-05-10T09:00", "COMPLETED", { professional: "bruno", type: "procedure" });
    const year = await patient(fixture, "Um Ano E Meio");
    await visit(fixture, year.id, "2025-06-10T09:00", "COMPLETED");
    // Not on the list: came back, has a booking, never came, erased.
    const back = await patient(fixture, "Voltou");
    await visit(fixture, back.id, "2025-06-10T09:00", "COMPLETED");
    await visit(fixture, back.id, "2026-11-10T09:00", "COMPLETED");
    const booked = await patient(fixture, "Tem Marcado");
    await visit(fixture, booked.id, "2026-01-10T09:00", "COMPLETED");
    await visit(fixture, booked.id, "2027-01-10T09:00", "SCHEDULED");
    const missed = await patient(fixture, "Só Faltou");
    await visit(fixture, missed.id, "2026-01-10T09:00", "NO_SHOW");
    const gone = await patient(fixture, "Excluído Antigo", { anonymizedAt: NOW });
    await visit(fixture, gone.id, "2026-01-10T09:00", "COMPLETED");

    const report = await loadReactivation(secretary, { months: 6 }, {}, NOW);
    expect(report.total).toBe(2);
    expect(report.rows.map((row) => [row.name, row.lastDate, row.lastProfessionalName, row.lastTypeName])).toEqual([
      ["Sete Meses", "2026-05-10", "Dr. Bruno Teste", "Escleroterapia"],
      ["Um Ano E Meio", "2025-06-10", "Dra. Ana Teste", "Primeira consulta"],
    ]);
    expect((await loadReactivation(secretary, { months: 12 }, {}, NOW)).rows.map((row) => row.name)).toEqual(["Um Ano E Meio"]);
    expect((await loadReactivation(secretary, { months: 6, professionalId: fixture.professionals.bruno.id }, {}, NOW)).rows.map((row) => row.name)).toEqual(["Sete Meses"]);
    expect((await loadReactivation(secretary, { months: 6 }, { limit: 1 }, NOW))).toMatchObject({ total: 2, rows: [{ name: "Sete Meses" }] });
    await expect(loadReactivation(await contextAs(fixture, "PROFESSIONAL"), { months: 6 }, {}, NOW)).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("exportReport", () => {
  it("hands the manager the whole list and leaves the report's name in the audit trail, never a patient", async () => {
    const fixture = await createAgendaFixture("Consultório Planilha");
    const manager = await contextAs(fixture, "PRACTICE_MANAGER");
    const eva = await patient(fixture, "Eva; Planilha", { birthDate: "1980-12-15" });
    await visit(fixture, eva.id, "2026-12-01T09:00", "COMPLETED");

    const birthdays = await exportReport(manager, "aniversariantes", { quando: "hoje" }, NOW);
    expect(birthdays.filename).toBe("relatorio-aniversariantes-2026-12-15.csv");
    const lines = birthdays.csv.replace("﻿", "").split("\r\n");
    expect(lines[0]).toBe("Dia;Paciente;Faz;Celular;Aceita WhatsApp;Última consulta;Próximo agendamento");
    expect(lines[1]).toMatch(/^15\/12\/2026;"Eva; Planilha";46;\(85\) 9\d{4}-\d{4};Sem registro;01\/12\/2026;$/);

    const billing = await exportReport(manager, "faturamento", { mes: MONTH }, NOW);
    expect(billing.filename).toBe("relatorio-faturamento-2026-12.csv");
    expect(billing.csv).toContain("\r\nTotal;Total;450,00;450,00;0,00;1;450,00\r\n");

    for (const report of ["pacientes", "faltas", "reincidentes", "reativacao"] as const) {
      expect((await exportReport(manager, report, {}, NOW)).csv.split("\r\n").length, report).toBeGreaterThan(0);
    }
    const events = await fixture.db.auditEvent.findMany({ where: { action: "report.exported" }, orderBy: { occurredAt: "asc" } });
    expect(events.map((event) => [event.entityType, event.entityId, event.changedFields, event.actorUserId])).toEqual(
      ["aniversariantes", "faturamento", "pacientes", "faltas", "reincidentes", "reativacao"].map((report) => ["Report", null, [report], manager.user.id]),
    );
  });

  it("is refused to the secretary and the professional, and leaves no event", async () => {
    const fixture = await createAgendaFixture("Consultório Planilha Papéis");
    for (const role of ["SECRETARY", "PROFESSIONAL"] as const) {
      await expect(exportReport(await contextAs(fixture, role), "reativacao", {}, NOW)).rejects.toMatchObject({ code: "not_allowed" });
    }
    expect(await fixture.db.auditEvent.count({ where: { action: "report.exported" } })).toBe(0);
  });
});
