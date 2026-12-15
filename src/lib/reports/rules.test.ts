import { describe, expect, it } from "vitest";
import type { AppointmentStatus, LeadSource } from "@/generated/prisma/enums";
import { reportCsv } from "./csv";
import {
  billingBy,
  billingOf,
  birthdayDays,
  lastMonths,
  monthRange,
  monthsBefore,
  noShowsBy,
  parseBirthdayPeriod,
  parseMonth,
  parseReactivationMonths,
  REPORT_GROUPS,
  shiftMonth,
  type ReportFact,
} from "./rules";

// The reports of D-113, without the database. Previsto, realizado and Sem baixa are the
// definitions of D-13, which the agenda's panel and the indicators already use.

const fact = (status: AppointmentStatus, priceCents: number, over: Partial<ReportFact> = {}): ReportFact => ({
  status,
  priceCents,
  dayOver: true,
  typeId: "consulta",
  typeName: "Consulta",
  professionalId: "ana",
  professionalName: "Dra. Ana",
  locationId: "aldeota",
  locationName: "Aldeota",
  insurance: "Particular",
  leadSource: null,
  weekday: 1,
  hour: 9,
  ...over,
});

describe("billingOf", () => {
  it("adds previsto, realizado and Sem baixa as D-13 does, with the average ticket of who was seen", () => {
    const facts = [
      fact("COMPLETED", 45000),
      fact("COMPLETED", 55000),
      fact("NO_SHOW", 45000),
      fact("CONFIRMED", 30000), // past and still open: Sem baixa
      fact("SCHEDULED", 20000, { dayOver: false }),
      fact("CANCELED_BY_PATIENT", 99900),
      fact("RESCHEDULED", 99900),
    ];
    expect(billingOf(facts)).toEqual({ predictedCents: 195000, realizedCents: 100000, withoutClosingCents: 30000, completed: 2, averageTicketCents: 50000 });
  });

  it("has no average ticket when nobody was seen", () => {
    expect(billingOf([fact("SCHEDULED", 20000, { dayOver: false })]).averageTicketCents).toBeNull();
    expect(billingOf([]).averageTicketCents).toBeNull();
  });
});

describe("billingBy", () => {
  it("puts who realized most first and leaves out what only had cancellations", () => {
    const facts = [
      fact("COMPLETED", 10000),
      fact("COMPLETED", 30000, { professionalId: "bruno", professionalName: "Dr. Bruno" }),
      fact("CANCELED_BY_PRACTICE", 50000, { professionalId: "caio", professionalName: "Dr. Caio" }),
    ];
    expect(billingBy(facts, REPORT_GROUPS.professional).map((row) => [row.label, row.realizedCents])).toEqual([
      ["Dr. Bruno", 30000],
      ["Dra. Ana", 10000],
    ]);
  });

  it("joins the same insurance typed in different ways, and names what is missing", () => {
    const facts = [
      fact("COMPLETED", 100, { insurance: "Unimed" }),
      fact("COMPLETED", 100, { insurance: "Unimed" }),
      fact("COMPLETED", 100, { insurance: " unimed" }),
      fact("COMPLETED", 50, { insurance: null }),
    ];
    expect(billingBy(facts, REPORT_GROUPS.insurance).map((row) => [row.label, row.realizedCents])).toEqual([
      ["Unimed", 300],
      ["Não informado", 50],
    ]);
  });

  it("names the lead sources in Portuguese", () => {
    const sources: (LeadSource | null)[] = ["INSTAGRAM", "REFERRAL", null];
    expect(
      billingBy(
        sources.map((leadSource, index) => fact("COMPLETED", 300 - index, { leadSource })),
        REPORT_GROUPS.leadSource,
      ).map((row) => row.label),
    ).toEqual(["Instagram", "Indicação de paciente", "Não informada"]);
  });
});

describe("noShowsBy", () => {
  const facts = [
    fact("NO_SHOW", 0, { weekday: 1, hour: 18 }),
    fact("NO_SHOW", 0, { weekday: 5, hour: 8 }),
    fact("COMPLETED", 0, { weekday: 5, hour: 8 }),
    fact("COMPLETED", 0, { weekday: 0, hour: 8 }),
    fact("CONFIRMED", 0, { weekday: 3, hour: 8 }),
    fact("SCHEDULED", 0, { weekday: 4, hour: 8, dayOver: false }),
  ];

  it("keeps the week from Monday to Sunday and the hours in order", () => {
    expect(noShowsBy(facts, REPORT_GROUPS.weekday).map((row) => [row.label, row.noShow, row.completed, row.withoutClosing])).toEqual([
      ["Segunda", 1, 0, 0],
      ["Quarta", 0, 0, 1],
      ["Sexta", 1, 1, 0],
      ["Domingo", 0, 1, 0],
    ]);
    expect(noShowsBy(facts, REPORT_GROUPS.hour).map((row) => row.label)).toEqual(["08h", "18h"]);
  });

  it("puts the others with most no-shows first; no rate without who came or missed", () => {
    const rows = noShowsBy([...facts, fact("COMPLETED", 0, { typeId: "retorno", typeName: "Retorno" })], REPORT_GROUPS.type);
    expect(rows.map((row) => [row.label, row.noShow])).toEqual([
      ["Consulta", 2],
      ["Retorno", 0],
    ]);
    expect(noShowsBy(facts, REPORT_GROUPS.weekday)[1].rate.value).toBeNull();
  });
});

describe("months", () => {
  it("reads the month of the address, the current one when absent or wrong", () => {
    expect(parseMonth("2026-03", "2026-12-15")).toBe("2026-03");
    for (const value of [undefined, "", "2026-13", "2026-3", "março", "1999-01"]) expect(parseMonth(value, "2026-12-15"), String(value)).toBe("2026-12");
  });

  it("walks over the turn of the year", () => {
    expect(monthRange("2026-12")).toEqual({ start: "2026-12-01", endExclusive: "2027-01-01" });
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(lastMonths("2026-02", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });

  it("goes back whole months, to the last day when the month is shorter", () => {
    expect(monthsBefore("2026-12-15", 6)).toBe("2026-06-15");
    expect(monthsBefore("2026-12-15", 12)).toBe("2025-12-15");
    expect(monthsBefore("2026-05-31", 3)).toBe("2026-02-28");
  });
});

describe("periods of the lists", () => {
  it("covers today, seven days from today or the whole month", () => {
    expect(birthdayDays("hoje", "2026-12-28")).toEqual(["2026-12-28"]);
    expect(birthdayDays("7-dias", "2026-12-28")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    const month = birthdayDays("mes", "2026-12-28");
    expect([month.length, month[0], month.at(-1)]).toEqual([31, "2026-12-01", "2026-12-31"]);
  });

  it("falls back to the month and to six months", () => {
    expect(parseBirthdayPeriod("hoje")).toBe("hoje");
    expect(parseBirthdayPeriod("ano")).toBe("mes");
    expect(parseReactivationMonths("12")).toBe(12);
    for (const value of [undefined, "", "5", "6 meses"]) expect(parseReactivationMonths(value)).toBe(6);
  });
});

describe("reportCsv", () => {
  it("never lets a cell become a formula in Excel", () => {
    const text = reportCsv([
      ["Nome", "Convênio"],
      ["=HYPERLINK(\"http://x\")", "@soma"],
      ["+55 85", "-1"],
      ["Ana; Maria", "\t=1"],
    ]);
    expect(text).toBe(['﻿Nome;Convênio', "\"'=HYPERLINK(\"\"http://x\"\")\";'@soma", "'+55 85;'-1", "\"Ana; Maria\";'\t=1"].join("\r\n"));
  });
});
