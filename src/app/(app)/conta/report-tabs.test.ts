import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPORT_TABS, visibleReportTabs } from "./report-tabs";

// The tabs of Relatórios (D-113): each role sees the ones it may open, and each page
// checks the same permission as its tab.

const labels = (role: Parameters<typeof visibleReportTabs>[0]) => visibleReportTabs(role).map((tab) => tab.label);

describe("report tabs", () => {
  it("shows each role what it may open", () => {
    const all = ["Indicadores", "Faturamento", "Pacientes", "Faltas", "Aniversariantes", "Reativação"];
    expect(labels("ORG_ADMIN")).toEqual(all);
    expect(labels("PRACTICE_MANAGER")).toEqual(all);
    expect(labels("SECRETARY")).toEqual(["Pacientes", "Faltas", "Aniversariantes", "Reativação"]);
    expect(labels("PROFESSIONAL")).toEqual(["Faturamento", "Faltas"]);
  });

  it("has a page for each tab, which checks the tab's permission and shows the tabs", () => {
    for (const tab of REPORT_TABS) {
      const page = join("src/app/(app)/conta/[practiceId]", tab.segment, "page.tsx");
      expect(existsSync(page), page).toBe(true);
      const source = readFileSync(page, "utf8");
      expect(source, page).toContain(`<ReportTabs practiceId={practiceId} role={context.access.role} active="${tab.segment}" />`);
      const permission = typeof tab.permission === "string" ? `"${tab.permission}"` : `[${tab.permission.map((one) => `"${one}"`).join(", ")}]`;
      expect(source, page).toContain(`requirePracticePermission(practiceId, ${permission})`);
    }
  });
});
