import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { forPractice, prisma } from "@/lib/db";
import { addMember, createPractice, createUser, interruption, setRequestCookie, signIn } from "../../../../../../tests/helpers/auth";
import ProfessionalsPage from "./page";
import ProfessionalPage from "./[professionalId]/page";
import { DeactivateProfessionalPanel } from "./_profissionais/deactivate-panel";

vi.mock("next/headers");

type Element = { type?: unknown; props?: { children?: unknown } & Record<string, unknown> };

/** The first element of `type` in what a server page returned, without rendering it. */
function findElement(node: unknown, type: unknown): Element | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!node || typeof node !== "object") return null;
  const element = node as Element;
  if (element.type === type) return element;
  return findElement(element.props?.children, type);
}

// Professionals and their Google link (PRD 3: "Usuários e Google Agenda"; D-23):
// the manager and the organization admin; not the secretary, not the professional,
// who has "Meu perfil".

let practiceId: string;
let professionalId: string;

beforeAll(async () => {
  ({ practiceId } = await createPractice("Consultório Tela Profissionais"));
  professionalId = (await forPractice(practiceId).professional.create({ data: { practiceId, name: "Dra. Tela" } })).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signInAs(role: Role) {
  const user = await createUser("professionals-screen");
  await addMember(user.id, practiceId, role);
  await setRequestCookie(await signIn(user.email));
}

describe("professionals screens", () => {
  it("open for the manager", async () => {
    await signInAs("PRACTICE_MANAGER");
    expect(await interruption(ProfessionalsPage({ params: Promise.resolve({ practiceId }), searchParams: Promise.resolve({}) }))).toBe("rendered");
    expect(await interruption(ProfessionalPage({ params: Promise.resolve({ practiceId, professionalId }), searchParams: Promise.resolve({}) }))).toBe("rendered");
  });

  // Who left stays out of the list, behind a link, so the list shows who works here (D-110).
  it("list only the active professionals, and the others behind a link", async () => {
    await forPractice(practiceId).professional.create({ data: { practiceId, name: "Dr. Saiu da Tela", active: false } });
    await signInAs("PRACTICE_MANAGER");
    const list = async (inativos?: string) =>
      renderToStaticMarkup(await ProfessionalsPage({ params: Promise.resolve({ practiceId }), searchParams: Promise.resolve(inativos ? { inativos } : {}) }));

    const active = await list();
    expect(active).toContain("Dra. Tela");
    expect(active).not.toContain("Dr. Saiu da Tela");
    expect(active).toContain("Mostrar inativos (1)");

    const all = await list("1");
    expect(all).toContain("Dr. Saiu da Tela");
    expect(all).toContain("Esconder inativos");
  });

  it("are forbidden to the secretary and the professional", async () => {
    for (const role of ["SECRETARY", "PROFESSIONAL"] as const) {
      await signInAs(role);
      expect(await interruption(ProfessionalsPage({ params: Promise.resolve({ practiceId }), searchParams: Promise.resolve({}) }))).toBe("forbidden");
      expect(await interruption(ProfessionalPage({ params: Promise.resolve({ practiceId, professionalId }), searchParams: Promise.resolve({}) }))).toBe("forbidden");
    }
  });

  it("open the deactivation panel over the profile, with what there is to turn off (D-107)", async () => {
    await signInAs("PRACTICE_MANAGER");
    const page = (desativar?: string) => ProfessionalPage({ params: Promise.resolve({ practiceId, professionalId }), searchParams: Promise.resolve(desativar ? { desativar } : {}) });

    const panel = findElement(await page("1"), DeactivateProfessionalPanel);
    expect(panel?.props).toMatchObject({ scope: { appointmentsAhead: 0, login: null, whatsapp: false, google: false } });
    expect(findElement(await page(), DeactivateProfessionalPanel)).toBeNull();
  });

  it("answer 404 for a professional that is not there", async () => {
    await signInAs("PRACTICE_MANAGER");
    expect(await interruption(ProfessionalPage({ params: Promise.resolve({ practiceId, professionalId: "00000000-0000-4000-8000-000000000000" }), searchParams: Promise.resolve({}) }))).toBe("not-found");
  });
});
