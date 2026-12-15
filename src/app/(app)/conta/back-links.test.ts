import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PRACTICE_SECTIONS } from "./sections";

// Every screen under Configurações has the way back above its title, so nobody goes
// through the long settings menu again to leave one. The screens of one item go back to
// their list. Scans the code: a page needs a session and a database to render.

const PRACTICE_DIR = path.join(process.cwd(), "src", "app", "(app)", "conta", "[practiceId]");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name.startsWith("_") ? sources(full) : [];
    return name.endsWith(".tsx") && !name.includes(".test.") ? [readFileSync(full, "utf8")] : [];
  });
}

/** The page and its private components, without the screens nested under it. */
function screen(...segments: string[]) {
  return sources(path.join(PRACTICE_DIR, ...segments)).join("\n");
}

describe("the way back", () => {
  const settings = PRACTICE_SECTIONS.filter((section) => section.place === "settings");

  it("goes from every settings screen to Configurações", () => {
    expect(settings.length).toBeGreaterThan(5);
    const missing = settings.filter((section) => !screen(section.segment!).includes("<SettingsBackLink"));
    expect(missing.map((section) => section.segment)).toEqual([]);
  });

  it("goes from the second tab of Unidades e horários too", () => {
    expect(screen("unidades")).toContain("<SettingsBackLink");
    expect(readFileSync(path.join(PRACTICE_DIR, "unidades", "horarios", "page.tsx"), "utf8")).toContain("<PlacesHeader");
  });

  it("goes from one item to its list, and from Meu perfil to the agenda", () => {
    const expected: [string[], string][] = [
      [["profissionais", "[professionalId]"], "/profissionais`}>Profissionais</BackLink>"],
      [["pacientes", "[patientId]"], "/pacientes`}>Pacientes</BackLink>"],
      [["pacientes", "importar"], "/pacientes`}>Pacientes</BackLink>"],
      [["perfil"], "}`}>Agenda</BackLink>"],
    ];
    for (const [segments, link] of expected) expect(screen(...segments), segments.join("/")).toContain(link);
  });
});
