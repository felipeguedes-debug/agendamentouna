import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TopBar } from "./practice-shell";

vi.mock("next/navigation", () => ({
  useSelectedLayoutSegment: () => null,
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));

// The top of every screen (D-109): the organization above, and below it the practice the
// screen is about, or the selector when the user reaches more than one.

const operation = { organizationId: "org-operation", organizationName: "Operação Teste" };
const institute = { practiceId: "p-institute", practiceName: "Instituto Teste", ...operation };
const office = { practiceId: "p-office", practiceName: "Consultório Teste", ...operation };
const other = { practiceId: "p-other", practiceName: "Clínica de Fora", organizationId: "org-other", organizationName: "Outra Organização" };

function topBar(practiceId: string, practices: (typeof institute)[]) {
  return renderToStaticMarkup(
    createElement(TopBar, { practiceId, practices, userName: "Gestora Teste", roleLabel: "Gestor", canBook: false, canSearch: false, ownProfile: false, phoneApp: false }),
  );
}

describe("the top bar", () => {
  it("names the organization above the only practice", () => {
    const html = topBar(institute.practiceId, [institute]);
    expect(html).toContain("Operação Teste");
    expect(html).toContain("Instituto Teste");
    expect(html.indexOf("Operação Teste")).toBeLessThan(html.indexOf("Instituto Teste"));
    expect(html).not.toContain("<select");
  });

  it("names the organization above the selector of its practices", () => {
    const html = topBar(office.practiceId, [institute, office]);
    expect(html.indexOf("Operação Teste")).toBeLessThan(html.indexOf("<select"));
    expect(html).toContain('aria-label="Conta"');
    expect(html).toContain(">Instituto Teste</option>");
    expect(html).toContain(">Consultório Teste</option>");
    expect(html).not.toContain("<optgroup");
  });

  it("groups the practices by organization when the user reaches more than one", () => {
    const html = topBar(other.practiceId, [institute, other]);
    expect(html).toContain('<optgroup label="Operação Teste">');
    expect(html).toContain('<optgroup label="Outra Organização">');
    expect(html.indexOf("Outra Organização")).toBeLessThan(html.indexOf("<select"));
  });
});
