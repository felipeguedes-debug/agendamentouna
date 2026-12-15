import type { LeadSource } from "@/generated/prisma/enums";
import { addDays, addMonths, eachDay, firstOfMonth, isIsoDate, type IsoDate } from "@/lib/dates/zoned";
import { LEAD_SOURCE_LABELS } from "@/lib/domain/labels";
import { noShowRate, ratio, valueRealization, type AppointmentFact } from "@/lib/indicators/rules";

/**
 * The reports of D-113, without the database. Previsto, realizado, Sem baixa and the
 * no-show rate come from the indicators' rules (D-13, D-74), so a report never disagrees
 * with the panel. Nothing to divide by is `null`, which the screen shows as "Sem dados".
 */

/** One appointment, on the wall clock of its own location (D-03). */
export type ReportFact = AppointmentFact & {
  professionalId: string;
  professionalName: string;
  locationId: string;
  locationName: string;
  insurance: string | null;
  leadSource: LeadSource | null;
  /** 0 = Sunday. */
  weekday: number;
  hour: number;
};

type Group = { of: (fact: ReportFact) => { key: string; label: string }; order?: (key: string) => number };

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** The insurance is free text: the same one typed with another case, accent or space is one row. */
function insuranceKey(insurance: string) {
  return insurance.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function insuranceGroup(insurance: string | null) {
  const label = insurance?.trim();
  return label ? { key: insuranceKey(label), label } : { key: "", label: "Não informado" };
}

export function leadSourceGroup(leadSource: LeadSource | null) {
  return leadSource ? { key: leadSource, label: LEAD_SOURCE_LABELS[leadSource] } : { key: "", label: "Não informada" };
}

export const REPORT_GROUPS = {
  professional: { of: (fact) => ({ key: fact.professionalId, label: fact.professionalName }) },
  type: { of: (fact) => ({ key: fact.typeId, label: fact.typeName }) },
  insurance: { of: (fact) => insuranceGroup(fact.insurance) },
  location: { of: (fact) => ({ key: fact.locationId, label: fact.locationName }) },
  leadSource: { of: (fact) => leadSourceGroup(fact.leadSource) },
  // Monday first, as in the agenda.
  weekday: { of: (fact) => ({ key: String(fact.weekday), label: WEEKDAYS[fact.weekday] }), order: (key) => (Number(key) + 6) % 7 },
  hour: { of: (fact) => ({ key: String(fact.hour), label: `${String(fact.hour).padStart(2, "0")}h` }), order: Number },
} satisfies Record<string, Group>;

/** Rows by key; the first spelling names the row. */
export function groupRows<Row>(rows: readonly Row[], of: (row: Row) => { key: string; label: string }) {
  const groups = new Map<string, { key: string; label: string; rows: Row[] }>();
  for (const row of rows) {
    const { key, label } = of(row);
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { key, label, rows: [row] });
  }
  return [...groups.values()];
}

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "pt-BR");

/** What the agenda was worth. It is not cash: payments are not recorded (D-113). */
export function billingOf(facts: readonly ReportFact[]) {
  const { predictedCents, realizedCents, withoutClosingCents } = valueRealization(facts);
  const completed = facts.filter((fact) => fact.status === "COMPLETED").length;
  const average = ratio(realizedCents, completed).value;
  return { predictedCents, realizedCents, withoutClosingCents, completed, averageTicketCents: average === null ? null : Math.round(average) };
}

/** The same by professional, type, insurance…; a group with only cancellations has nothing to show. */
export function billingBy(facts: readonly ReportFact[], group: Group) {
  return groupRows(facts, group.of)
    .map(({ key, label, rows }) => ({ key, label, ...billingOf(rows) }))
    .filter((row) => row.predictedCents > 0 || row.completed > 0)
    .sort((a, b) => b.realizedCents - a.realizedCents || b.predictedCents - a.predictedCents || byLabel(a, b));
}

/** The no-show rate of D-13 by group: weekdays and hours in their own order, the others by most no-shows. */
export function noShowsBy(facts: readonly ReportFact[], group: Group) {
  return groupRows(facts, group.of)
    .map(({ key, label, rows }) => ({ key, label, ...noShowRate(rows) }))
    .filter((row) => row.completed + row.noShow + row.withoutClosing > 0)
    .sort((a, b) => (group.order ? group.order(a.key) - group.order(b.key) : b.noShow - a.noShow || byLabel(a, b)));
}

/** A calendar month, "YYYY-MM", as in the address. */
export type Month = string;

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

export function parseMonth(value: string | undefined, today: IsoDate): Month {
  return value && MONTH.test(value) ? value : today.slice(0, 7);
}

export function monthRange(month: Month) {
  const start: IsoDate = `${month}-01`;
  return { start, endExclusive: addMonths(start, 1) };
}

export function shiftMonth(month: Month, months: number): Month {
  return addMonths(`${month}-01`, months).slice(0, 7);
}

/** `count` months, `month` the last. */
export function lastMonths(month: Month, count: number): Month[] {
  return Array.from({ length: count }, (_, index) => shiftMonth(month, index - count + 1));
}

/** The same day `months` earlier, or the last day of a shorter month. */
export function monthsBefore(date: IsoDate, months: number): IsoDate {
  const month = shiftMonth(date.slice(0, 7), -months);
  const sameDay = `${month}-${date.slice(8)}`;
  return isIsoDate(sameDay) ? sameDay : addDays(monthRange(month).endExclusive, -1);
}

export const BIRTHDAY_PERIODS = ["hoje", "7-dias", "mes"] as const;
export type BirthdayPeriod = (typeof BIRTHDAY_PERIODS)[number];
export const BIRTHDAY_PERIOD_LABELS: Record<BirthdayPeriod, string> = { hoje: "Hoje", "7-dias": "Próximos 7 dias", mes: "Este mês" };

export function parseBirthdayPeriod(value: string | undefined): BirthdayPeriod {
  return BIRTHDAY_PERIODS.find((period) => period === value) ?? "mes";
}

export function birthdayDays(period: BirthdayPeriod, today: IsoDate): IsoDate[] {
  if (period === "hoje") return [today];
  if (period === "7-dias") return eachDay(today, addDays(today, 7));
  return eachDay(firstOfMonth(today), addMonths(today, 1));
}

export const REACTIVATION_MONTHS = [3, 6, 12] as const;
export type ReactivationMonths = (typeof REACTIVATION_MONTHS)[number];

export function parseReactivationMonths(value: string | undefined): ReactivationMonths {
  return REACTIVATION_MONTHS.find((months) => String(months) === value) ?? 6;
}
