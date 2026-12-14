import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { addMember, addOrganizationAdmin, createPractice, createUser, interruption, setRequestCookie, signIn } from "../../../../../../tests/helpers/auth";
import NamePage from "./page";

vi.mock("next/headers");

// The names at the top of every screen (D-109): the manager renames the practice, and only
// the organization's admin the organization. Renders the real page with each user's session.

let organizationId: string;
let practiceId: string;

beforeAll(async () => {
  ({ organizationId, practiceId } = await createPractice("Consultório Tela de Nome"));
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signInAs(setup: (userId: string) => Promise<unknown>) {
  const user = await createUser("name-screen");
  await setup(user.id);
  await setRequestCookie(await signIn(user.email));
}

const asMember = (role: Role) => (userId: string) => addMember(userId, practiceId, role);
const asAdmin = (userId: string) => addOrganizationAdmin(userId, organizationId);
const open = () => NamePage({ params: Promise.resolve({ practiceId }), searchParams: Promise.resolve({}) });

describe("name screen", () => {
  it("is forbidden to the secretary and the professional", async () => {
    await signInAs(asMember("SECRETARY"));
    expect(await interruption(open())).toBe("forbidden");
    await signInAs(asMember("PROFESSIONAL"));
    expect(await interruption(open())).toBe("forbidden");
  });

  it("lets the manager rename the practice and shows the organization's name without a field", async () => {
    await signInAs(asMember("PRACTICE_MANAGER"));
    const html = renderToStaticMarkup(await open());
    expect(html).toContain('name="practiceName"');
    expect(html).toContain('value="Consultório Tela de Nome"');
    expect(html).not.toContain('name="organizationName"');
    expect(html).toContain("Org Consultório Tela de Nome");
    expect(html).toContain("Só o admin da organização");
  });

  it("gives the organization's admin both fields", async () => {
    await signInAs(asAdmin);
    const html = renderToStaticMarkup(await open());
    expect(html).toContain('name="practiceName"');
    expect(html).toContain('name="organizationName"');
    expect(html).toContain('value="Org Consultório Tela de Nome"');
  });

  it("does not exist for a manager of another practice", async () => {
    const other = await createPractice("Outro consultório do nome");
    await signInAs((userId) => addMember(userId, other.practiceId, "PRACTICE_MANAGER"));
    expect(await interruption(open())).toBe("not-found");
  });
});
