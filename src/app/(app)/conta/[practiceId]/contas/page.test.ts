import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { addMember, addOrganizationAdmin, createPractice, createUser, interruption, setRequestCookie, signIn } from "../../../../../../tests/helpers/auth";
import PracticesPage from "./page";

vi.mock("next/headers");

// The organization's practices and a new one (D-111): only its admin. Renders the real
// page with each user's session.

let organizationId: string;
let practiceId: string;

beforeAll(async () => {
  ({ organizationId, practiceId } = await createPractice("Consultório Tela de Contas"));
  await createPractice("Consultório Irmão da Tela", { organizationId });
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signInAs(setup: (userId: string) => Promise<unknown>) {
  const user = await createUser("practices-screen");
  await setup(user.id);
  await setRequestCookie(await signIn(user.email));
}

const asMember = (role: Role) => (userId: string) => addMember(userId, practiceId, role);
const open = () => PracticesPage({ params: Promise.resolve({ practiceId }), searchParams: Promise.resolve({}) });

describe("practices screen", () => {
  it("is forbidden to the manager, the secretary and the professional", async () => {
    for (const role of ["PRACTICE_MANAGER", "SECRETARY", "PROFESSIONAL"] as const) {
      await signInAs(asMember(role));
      expect(await interruption(open())).toBe("forbidden");
    }
  });

  it("shows the organization's admin its practices and the form for a new one", async () => {
    await signInAs((userId) => addOrganizationAdmin(userId, organizationId));
    const html = renderToStaticMarkup(await open());
    expect(html).toContain("Consultório Tela de Contas");
    expect(html).toContain("Consultório Irmão da Tela");
    expect(html).toContain("Você está nesta");
    for (const field of ["practiceName", "locationName", "address", "timeZone"]) expect(html).toContain(`name="${field}"`);
    expect(html).toContain('value="America/Fortaleza" selected=""');
  });

  it("does not exist for the admin of another organization", async () => {
    const other = await createPractice("Outra organização da tela de contas");
    await signInAs((userId) => addOrganizationAdmin(userId, other.organizationId));
    expect(await interruption(open())).toBe("not-found");
  });
});
