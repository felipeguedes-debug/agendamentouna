import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agendaTimeZone } from "@/lib/agenda/agenda";
import { requirePracticePermission } from "@/lib/auth/guard";
import { can } from "@/lib/auth/permissions";
import { formatDateBr, todayIn } from "@/lib/dates/zoned";
import { loadNoShows, loadRepeatNoShows, SCREEN_ROWS } from "@/lib/reports/reports";
import { parseMonth } from "@/lib/reports/rules";
import { ConsentBadge } from "../../pacientes/_pacientes/consent-badge";
import { ExportButton } from "../_relatorios/export-button";
import { ReportTabs } from "../_relatorios/report-tabs";
import { count, EmptyRow, first, HEAD_ROW, ListNote, MonthNav, NextCell, NoShowTable, PatientCell, percent, Section, Tile } from "../_relatorios/report-ui";

export const metadata: Metadata = { title: "Faltas" };

/** When, with whom and who misses appointments (D-113), by the no-show rate of D-13. */
export default async function NoShowsPage({ params, searchParams }: PageProps<"/conta/[practiceId]/relatorios/faltas">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, ["reports:agenda", "reports:own"]);
  const { role } = context.access;
  const month = parseMonth(first((await searchParams).mes), todayIn(await agendaTimeZone(context.db)));
  // The professional has no list of patients (D-47).
  const [report, repeat] = await Promise.all([loadNoShows(context, month), can(role, "reports:agenda") ? loadRepeatNoShows(context, { limit: SCREEN_ROWS }) : null]);
  const canExport = can(role, "reports:export");
  const { total } = report;

  return (
    <div className="flex flex-col gap-6">
      <ReportTabs practiceId={practiceId} role={context.access.role} active="relatorios/faltas" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="text-xl font-semibold">Faltas</h1>
          <p className="text-sm text-muted-foreground">
            {`${report.ownOnly ? "Só os seus atendimentos. " : ""}A taxa divide quem faltou por quem faltou mais quem foi atendido. Sem baixa fica de fora até alguém dar baixa.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MonthNav href={`/conta/${practiceId}/relatorios/faltas`} month={month} />
          {canExport ? <ExportButton practiceId={practiceId} report="faltas" params={{ mes: month }} /> : null}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Taxa de falta" value={percent(total.rate.value)} detail={`Faltaram: ${count(total.noShow)}. Atendidos: ${count(total.completed)}.`} />
        <Tile label="Sem baixa" value={count(total.withoutClosing)} detail="O dia já passou e ninguém marcou Atendido nem Faltou." />
        <Tile label="Cancelados pelo paciente" value={count(report.canceledByPatient)} />
        <Tile label="Reagendados" value={count(report.rescheduled)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="por-dia" title="Por dia da semana">
          <NoShowTable column="Dia" rows={report.byWeekday} />
        </Section>
        <Section id="por-horario" title="Por horário de início">
          <NoShowTable column="Horário" rows={report.byHour} />
        </Section>
        {report.ownOnly ? null : (
          <Section id="por-profissional" title="Por profissional">
            <NoShowTable column="Profissional" rows={report.byProfessional} />
          </Section>
        )}
        <Section id="por-tipo" title="Por tipo de atendimento">
          <NoShowTable column="Tipo" rows={report.byType} />
        </Section>
      </div>

      {repeat ? (
        <Section
          id="reincidentes"
          title="Quem falta sempre"
          description="Duas faltas ou mais nos últimos 12 meses, contados de hoje."
          action={canExport ? <ExportButton practiceId={practiceId} report="reincidentes" params={{}} label="Baixar esta lista" /> : null}
        >
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow className={HEAD_ROW}>
                <TableHead className="px-4">Paciente</TableHead>
                <TableHead className="text-right">Faltas</TableHead>
                <TableHead>Última falta</TableHead>
                <TableHead>Celular</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead className="pr-4">Próximo agendamento</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {repeat.rows.length === 0 ? <EmptyRow columns={6}>Ninguém faltou duas vezes nos últimos 12 meses.</EmptyRow> : null}
              {repeat.rows.map((row) => (
                <TableRow key={row.id} data-testid="repeat-row">
                  <PatientCell practiceId={practiceId} id={row.id} name={row.name} />
                  <TableCell className="text-right font-semibold tabular-nums">{count(row.noShows)}</TableCell>
                  <TableCell className="tabular-nums">{formatDateBr(row.lastNoShowDate)}</TableCell>
                  <TableCell className="tabular-nums">{row.phone || "—"}</TableCell>
                  <TableCell>
                    <ConsentBadge state={row.consent} />
                  </TableCell>
                  <NextCell practiceId={practiceId} id={row.id} date={row.nextDate} />
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <ListNote shown={repeat.rows.length} total={repeat.total} canExport={canExport} />
        </Section>
      ) : null}
    </div>
  );
}
