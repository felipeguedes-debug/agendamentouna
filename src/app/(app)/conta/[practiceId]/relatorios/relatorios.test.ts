import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { addMember, createPractice, createUser, interruption, setRequestCookie, signIn } from "../../../../../../tests/helpers/auth";
import { createAgendaFixture, type AgendaFixture } from "../../../../../../tests/helpers/practice";
import { exportReportAction } from "./actions";
import BirthdaysPage from "./aniversariantes/page";
import BillingPage from "./faturamento/page";
import NoShowsPage from "./faltas/page";
import PatientsReportPage from "./pacientes/page";
import ReportsPage from "./page";
import ReactivationPage from "./reativacao/page";

vi.mock("next/headers");

// Who opens each report (D-113), and what the page puts on screen. The numbers are in
// src/lib/reports/reports.test.ts.

const PAGES = { faturamento: BillingPage, pacientes: PatientsReportPage, faltas: NoShowsPage, aniversariantes: BirthdaysPage, reativacao: ReactivationPage } as const;
type Report = keyof typeof PAGES;

let fixture: AgendaFixture;

beforeAll(async () => {
  fixture = await createAgendaFixture("Consultório Telas de Relatório");
  const { db, practiceId, patient, professionals, locations, types } = fixture;
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000);
  const visit = (daysAgo: number, status: "COMPLETED" | "NO_SHOW", professionalId: string) => ({
    practiceId,
    patientId: patient.id,
    professionalId,
    locationId: locations.aldeota.id,
    appointmentTypeId: types.consultation.id,
    startsAt: at(daysAgo),
    endsAt: new Date(at(daysAgo).getTime() + 30 * 60_000),
    durationMinutes: 30,
    priceCents: 45000,
    status,
  });
  await db.appointment.createMany({ data: [visit(300, "COMPLETED", professionals.ana.id), visit(250, "NO_SHOW", professionals.ana.id), visit(240, "NO_SHOW", professionals.bruno.id)] });
  await db.patient.update({ where: { id: patient.id }, data: { birthDate: new Date("1980-01-01T00:00:00Z") } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signInAs(role: Role, practiceId = fixture.practiceId, professionalId?: string) {
  const user = await createUser("reports-screen");
  await addMember(user.id, practiceId, role);
  if (professionalId) await fixture.db.professional.update({ where: { id: professionalId }, data: { userId: user.id } });
  await setRequestCookie(await signIn(user.email));
}

const open = (report: Report, searchParams: Record<string, string> = {}) =>
  PAGES[report]({ params: Promise.resolve({ practiceId: fixture.practiceId }), searchParams: Promise.resolve(searchParams) } as never);

/** The text of the page's own markup, with the plain components of the reports rendered. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (!isValidElement(node)) return "";
  const { type, props } = node;
  if (typeof type === "function" && ["Section", "Tile", "BillingTable", "NoShowTable", "CountTable", "ListNote", "EmptyRow", "PatientCell", "NextCell"].includes(type.name)) return textOf((type as (props: unknown) => ReactNode)(props));
  return textOf((props as { children?: ReactNode }).children);
}

describe("who opens each report", () => {
  const ALLOWED: Record<Role, Report[]> = {
    PRACTICE_MANAGER: ["faturamento", "pacientes", "faltas", "aniversariantes", "reativacao"],
    SECRETARY: ["pacientes", "faltas", "aniversariantes", "reativacao"],
    PROFESSIONAL: ["faturamento", "faltas"],
  };

  for (const role of ["PRACTICE_MANAGER", "SECRETARY", "PROFESSIONAL"] as const) {
    it(`opens to the ${role} what the tabs show and forbids the rest`, async () => {
      await signInAs(role);
      for (const report of Object.keys(PAGES) as Report[]) {
        expect(await interruption(open(report)), report).toBe(ALLOWED[role].includes(report) ? "rendered" : "forbidden");
      }
    });
  }

  it("does not exist for a member of another practice", async () => {
    await signInAs("PRACTICE_MANAGER", (await createPractice("Outra conta de relatórios")).practiceId);
    for (const report of Object.keys(PAGES) as Report[]) expect(await interruption(open(report)), report).toBe("not-found");
  });

  it("takes the menu entry to the first tab of each role", async () => {
    const go = () => interruption(ReportsPage({ params: Promise.resolve({ practiceId: fixture.practiceId }), searchParams: Promise.resolve({}) } as never));
    const base = `redirect:/conta/${fixture.practiceId}`;
    await signInAs("PRACTICE_MANAGER");
    expect(await go()).toBe(`${base}/indicadores`);
    await signInAs("SECRETARY");
    expect(await go()).toBe(`${base}/relatorios/pacientes`);
    await signInAs("PROFESSIONAL");
    expect(await go()).toBe(`${base}/relatorios/faturamento`);
  });
});

describe("what the pages show", () => {
  it("says the billing is the agenda's value, and never a number for what has no data", async () => {
    await signInAs("PRACTICE_MANAGER");
    const text = textOf(await open("faturamento", { mes: "2020-01" }));
    expect(text).toContain("não registra pagamento");
    expect(text).toContain("janeiro de 2020");
    expect(text).not.toContain("NaN");
  });

  it("names patients to the office and never to the professional", async () => {
    await signInAs("SECRETARY");
    expect(textOf(await open("faltas"))).toContain("Maria Souza");
    expect(textOf(await open("reativacao", { meses: "6" }))).toContain("Maria Souza");
    await signInAs("PROFESSIONAL", fixture.practiceId, fixture.professionals.ana.id);
    const own = textOf(await open("faltas"));
    expect(own).toContain("seus atendimentos");
    expect(own).not.toContain("Maria Souza");
  });

  it("tells how many patients have no date of birth", async () => {
    await signInAs("SECRETARY");
    expect(textOf(await open("aniversariantes", { quando: "hoje" }))).toContain("1 de 1 paciente");
  });
});

describe("exportReportAction", () => {
  it("is for who may export, and refuses a report that does not exist", async () => {
    await signInAs("SECRETARY");
    expect(await interruption(exportReportAction(fixture.practiceId, "reativacao", {}))).toBe("forbidden");
    await signInAs("PRACTICE_MANAGER");
    const file = await exportReportAction(fixture.practiceId, "reativacao", { meses: "6" });
    expect(file.csv).toContain("Maria Souza");
    expect(await exportReportAction(fixture.practiceId, "senhas", {})).toEqual({ error: expect.any(String) });
  });
});
