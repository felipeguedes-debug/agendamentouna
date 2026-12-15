import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_PASSWORD, fortalezaDay, PWA_MANAGER_EMAIL, PWA_PAST_PATIENT, PWA_PROFESSIONAL_NAME, PWA_SECRETARY_EMAIL } from "./data";

// Block 8 (PRD 8, D-74, D-75): the panel in a real browser. The practice of e2e/prepare-database.ts
// has, three days ago, 3 Atendido, 1 Faltou and 1 Sem baixa: 1 ÷ (3 + 1) = 25%. Its other
// numbers are counted by hand in src/lib/indicators/seed.test.ts. The other tabs of Relatórios
// (D-113) read the same five appointments, at R$ 200 each.

const shown = (locator: Locator) => locator.filter({ visible: true });

/** See the note in e2e/google.spec.ts on the sign-in limit. */
async function signIn(page: Page, email: string) {
  for (let attempt = 1; ; attempt += 1) {
    await page.goto("/login");
    await shown(page.getByLabel("E-mail")).fill(email);
    await shown(page.getByLabel("Senha")).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    try {
      await expect(page).toHaveURL(/\/conta\/[0-9a-f-]{36}$/);
      return new URL(page.url()).pathname;
    } catch (error) {
      if (attempt > 1 || !(await page.getByText("Muitas tentativas").isVisible())) throw error;
      await page.waitForTimeout(10_000);
    }
  }
}

test("the manager reads the indicators, with Sem baixa apart and no number for what was not measured", async ({ page }) => {
  await signIn(page, PWA_MANAGER_EMAIL);
  await page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "Relatórios" }).click();
  await expect(page).toHaveURL(/\/indicadores$/);
  await expect(page.getByRole("heading", { name: "Indicadores", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "7 dias" }).click();
  await expect(page).toHaveURL(/dias=7/);

  const noShow = page.getByTestId("indicator-noShow");
  await expect(noShow.getByTestId("value")).toHaveText("25%");
  await expect(noShow.getByTestId("without-closing")).toHaveText("1 sem baixa");
  await expect(noShow).toContainText("Fora da meta");

  const byType = page.getByTestId("no-show-row");
  await expect(byType).toHaveCount(1);
  await expect(byType).toContainText("25%");

  // Never measured: the secretary never worked the list, and nothing was sent or exported.
  for (const id of ["confirmationTime", "syncFailures", "delivery"]) {
    await expect(page.getByTestId(`indicator-${id}`).getByTestId("value")).toHaveText("Sem dados");
  }
});

test("the manager reads the month's billing and downloads it, which the audit trail keeps", async ({ page }) => {
  const practicePath = await signIn(page, PWA_MANAGER_EMAIL);
  await page.goto(`${practicePath}/relatorios/faturamento?mes=${fortalezaDay(-3).slice(0, 7)}`);
  // 3 Atendido at R$ 200; the one without closing is apart.
  const professional = page.getByTestId("billing-row").filter({ hasText: PWA_PROFESSIONAL_NAME });
  await expect(professional.getByRole("cell").nth(2)).toHaveText(/R\$\s600/);
  await expect(professional.getByRole("cell").nth(3)).toHaveText(/R\$\s200/);

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar planilha" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^relatorio-faturamento-.*\.csv$/);
  expect(readFileSync(await download.path(), "utf8")).toContain(`Profissional;${PWA_PROFESSIONAL_NAME};`);

  await page.goto(`${practicePath}/auditoria?area=relatorios`);
  await expect(page.getByText("Baixou a planilha de um relatório")).toBeVisible();
});

test("the secretary has the patients' reports, with the birthday she records, and neither billing nor spreadsheets", async ({ page }) => {
  const practicePath = await signIn(page, PWA_SECRETARY_EMAIL);
  await page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "Relatórios" }).click();
  await expect(page).toHaveURL(/\/relatorios\/pacientes$/);
  const tabs = page.getByRole("navigation", { name: "Relatórios" });
  await expect(tabs.getByRole("link")).toHaveText(["Pacientes", "Faltas", "Aniversariantes", "Reativação"]);

  // 1992 is a leap year, so any day of today exists in it.
  await page.goto(`${practicePath}/pacientes`);
  await page.getByRole("link", { name: PWA_PAST_PATIENT.name }).click();
  await page.getByRole("link", { name: "Editar cadastro" }).click();
  await page.getByRole("dialog").getByLabel("Data de nascimento").fill(`1992-${fortalezaDay(0).slice(5)}`);
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(/nascimento \d{2}\/\d{2}\/1992/)).toBeVisible();

  await page.goto(`${practicePath}/relatorios/aniversariantes?quando=hoje`);
  await expect(page.getByTestId("birthday-row")).toHaveCount(1);
  await expect(page.getByTestId("birthday-row")).toContainText(PWA_PAST_PATIENT.name);
  await expect(page.getByRole("button", { name: "Baixar planilha" })).toHaveCount(0);

  for (const screen of ["indicadores", "relatorios/faturamento"]) {
    const response = await page.goto(`${practicePath}/${screen}`);
    expect(response?.status(), screen).toBe(403);
  }
});
