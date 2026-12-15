import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { FirstSteps } from "@/lib/onboarding/first-steps";
import { addMember, createPractice, createUser, interruption, setRequestCookie, signIn } from "../../../../../../tests/helpers/auth";
import { dismissFirstStepsAction, loadFirstStepsAction } from "./actions";
import { FirstStepsList } from "./first-steps-dialog";

vi.mock("next/headers");

// Primeiros passos (D-112): the pop-up's actions under each user's session, and the list
// as the pop-up and the reopening show it.

let practiceId: string;
let otherPracticeId: string;

beforeAll(async () => {
  ({ practiceId } = await createPractice("Consultório Primeiros Passos"));
  ({ practiceId: otherPracticeId } = await createPractice("Consultório de Outra Pessoa"));
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signInAs(role: "PRACTICE_MANAGER" | "SECRETARY" | "PROFESSIONAL") {
  const user = await createUser("first-steps-screen");
  await addMember(user.id, practiceId, role);
  await setRequestCookie(await signIn(user.email));
  return user;
}

describe("the pop-up's actions", () => {
  it("load each role's list, read now", async () => {
    await signInAs("SECRETARY");
    const secretary = await loadFirstStepsAction(practiceId);
    expect(secretary.title).toBe("Primeiros passos na agenda");

    await signInAs("PRACTICE_MANAGER");
    const manager = await loadFirstStepsAction(practiceId);
    expect(manager.title).toBe("Primeiros passos da conta");
    // An empty practice: nobody to attend yet.
    expect(manager.steps.find((step) => step.key === "professionals")?.done).toBe(false);
  });

  it("close the list for the person, in that practice", async () => {
    const user = await signInAs("PROFESSIONAL");
    await dismissFirstStepsAction(practiceId);
    await dismissFirstStepsAction(practiceId);
    expect(await prisma.firstStepsDismissal.count({ where: { practiceId, userId: user.id } })).toBe(1);
  });

  it("do not reach a practice the person is not in", async () => {
    await signInAs("PRACTICE_MANAGER");
    expect(await interruption(loadFirstStepsAction(otherPracticeId))).toBe("not-found");
    expect(await interruption(dismissFirstStepsAction(otherPracticeId))).toBe("not-found");
  });
});

describe("the list", () => {
  const list: FirstSteps = {
    title: "Primeiros passos da conta",
    intro: "O que falta para a conta funcionar.",
    steps: [
      { key: "professionals", label: "Cadastre os profissionais", description: "Cada um com as unidades.", href: "/conta/p/profissionais", done: true },
      { key: "hours", label: "Informe os horários de atendimento", description: "Os intervalos de cada dia.", href: "/conta/p/unidades/horarios", done: false },
    ],
  };

  it("counts what is ready and links every step to its screen", () => {
    const html = renderToStaticMarkup(createElement(FirstStepsList, { list }));
    expect(html).toContain("1 de 2 prontos");
    expect(html).toContain('href="/conta/p/profissionais"');
    expect(html).toContain('href="/conta/p/unidades/horarios"');
    expect(html).toContain("Cadastre os profissionais");
    expect(html).toContain("Pronto");
    expect(html).toContain("Falta");
  });
});
