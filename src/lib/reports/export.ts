import { AgendaError } from "@/lib/agenda/errors";
import { agendaTimeZone } from "@/lib/agenda/time-zone";
import type { PracticeContext } from "@/lib/auth/access";
import { can } from "@/lib/auth/permissions";
import { formatDateBr, todayIn, type IsoDate } from "@/lib/dates/zoned";
import type { ConsentState } from "@/lib/domain/consent";
import { STATUS_LABELS } from "@/lib/domain/labels";
import { formatCents } from "@/lib/domain/money";
import { reportCsv } from "./csv";
import { loadBilling, loadBirthdays, loadNoShows, loadPatientsReport, loadReactivation, loadRepeatNoShows } from "./reports";
import { parseBirthdayPeriod, parseMonth, parseReactivationMonths } from "./rules";

/**
 * The reports as spreadsheets (D-113): what the screen shows, with the whole list, for the
 * manager and the admin. Every download leaves the report's name in the audit trail, and
 * never who was on it (D-28).
 */

export const EXPORTABLE_REPORTS = ["faturamento", "pacientes", "faltas", "reincidentes", "aniversariantes", "reativacao"] as const;
export type ExportableReport = (typeof EXPORTABLE_REPORTS)[number];

/** The filters as they are in the address of the screen. */
export type ReportParams = { mes?: string; quando?: string; meses?: string; profissional?: string };

const money = (cents: number | null) => (cents === null ? "" : formatCents(cents).replace("R$ ", ""));
const percent = (value: number | null) => (value === null ? "" : `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const date = (value: IsoDate | null) => (value ? formatDateBr(value) : "");
const CONSENT: Record<ConsentState, string> = { granted: "Sim", refused: "Não", unknown: "Sem registro" };

async function rowsOf(context: PracticeContext, report: ExportableReport, params: ReportParams, today: IsoDate, now: Date): Promise<{ period: string; rows: string[][] }> {
  const month = parseMonth(params.mes, today);
  switch (report) {
    case "faturamento": {
      const billing = await loadBilling(context, month, now);
      const row = (cut: string, item: { label: string } & typeof billing.total) => [
        cut,
        item.label,
        money(item.predictedCents),
        money(item.realizedCents),
        money(item.withoutClosingCents),
        String(item.completed),
        money(item.averageTicketCents),
      ];
      return {
        period: month,
        rows: [
          ["Corte", "Item", "Previsto", "Realizado", "Sem baixa", "Atendidos", "Ticket médio"],
          row("Total", { label: "Total", ...billing.total }),
          ...billing.byProfessional.map((item) => row("Profissional", item)),
          ...billing.byType.map((item) => row("Tipo", item)),
          ...billing.byInsurance.map((item) => row("Convênio", item)),
          ...billing.byLocation.map((item) => row("Unidade", item)),
          ...billing.byLeadSource.map((item) => row("Origem", item)),
          ...billing.months.map((item) => ["Mês", `${item.month.slice(5)}/${item.month.slice(0, 4)}`, money(item.predictedCents), money(item.realizedCents), "", "", ""]),
        ],
      };
    }
    case "pacientes": {
      const { newPatients } = await loadPatientsReport(context, month);
      return {
        period: month,
        rows: [
          ["Primeiro agendamento", "Paciente", "Celular", "Origem", "Quem indicou", "Convênio", "Profissional", "Status"],
          ...newPatients.map((row) => [date(row.firstDate), row.name, row.phone, row.leadSource, row.referredBy ?? "", row.insurance, row.professionalName, STATUS_LABELS[row.status]]),
        ],
      };
    }
    case "faltas": {
      const noShows = await loadNoShows(context, month, now);
      const row = (cut: string, item: { label: string } & typeof noShows.total) => [cut, item.label, String(item.completed), String(item.noShow), percent(item.rate.value), String(item.withoutClosing)];
      return {
        period: month,
        rows: [
          ["Corte", "Item", "Atendidos", "Faltaram", "Taxa de falta", "Sem baixa"],
          row("Total", { label: "Total", ...noShows.total }),
          ...noShows.byWeekday.map((item) => row("Dia da semana", item)),
          ...noShows.byHour.map((item) => row("Horário", item)),
          ...noShows.byProfessional.map((item) => row("Profissional", item)),
          ...noShows.byType.map((item) => row("Tipo", item)),
        ],
      };
    }
    case "reincidentes": {
      const { rows } = await loadRepeatNoShows(context, {}, now);
      return {
        period: today,
        rows: [
          ["Paciente", "Faltas em 12 meses", "Última falta", "Próximo agendamento", "Celular", "Aceita WhatsApp"],
          ...rows.map((row) => [row.name, String(row.noShows), date(row.lastNoShowDate), date(row.nextDate), row.phone, CONSENT[row.consent]]),
        ],
      };
    }
    case "aniversariantes": {
      const { rows } = await loadBirthdays(context, parseBirthdayPeriod(params.quando), {}, now);
      return {
        period: today,
        rows: [
          ["Dia", "Paciente", "Faz", "Celular", "Aceita WhatsApp", "Última consulta", "Próximo agendamento"],
          ...rows.map((row) => [date(row.date), row.name, String(row.age), row.phone, CONSENT[row.consent], date(row.lastDate), date(row.nextDate)]),
        ],
      };
    }
    case "reativacao": {
      const { rows } = await loadReactivation(context, { months: parseReactivationMonths(params.meses), professionalId: params.profissional }, {}, now);
      return {
        period: today,
        rows: [
          ["Última consulta", "Paciente", "Celular", "Aceita WhatsApp", "Profissional", "Tipo"],
          ...rows.map((row) => [date(row.lastDate), row.name, row.phone, CONSENT[row.consent], row.lastProfessionalName, row.lastTypeName]),
        ],
      };
    }
  }
}

export async function exportReport(context: PracticeContext, report: ExportableReport, params: ReportParams, now = new Date()) {
  const { user, access, db } = context;
  if (!can(access.role, "reports:export")) throw new AgendaError("not_allowed", "Cannot export reports");
  const { period, rows } = await rowsOf(context, report, params, todayIn(await agendaTimeZone(db), now), now);
  await db.auditEvent.create({
    data: { practiceId: access.practiceId, actorType: "USER", actorUserId: user.id, action: "report.exported", entityType: "Report", changedFields: [report] },
  });
  return { filename: `relatorio-${report}-${period}.csv`, csv: reportCsv(rows) };
}
