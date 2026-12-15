import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePracticePermission } from "@/lib/auth/guard";
import { can } from "@/lib/auth/permissions";
import { formatDateBr } from "@/lib/dates/zoned";
import { loadBirthdays, SCREEN_ROWS } from "@/lib/reports/reports";
import { BIRTHDAY_PERIOD_LABELS, BIRTHDAY_PERIODS, parseBirthdayPeriod } from "@/lib/reports/rules";
import { ConsentBadge } from "../../pacientes/_pacientes/consent-badge";
import { ExportButton } from "../_relatorios/export-button";
import { ReportTabs } from "../_relatorios/report-tabs";
import { count, dateOrDash, EmptyRow, first, HEAD_ROW, ListNote, NextCell, PatientCell, PeriodNav, Section } from "../_relatorios/report-ui";

export const metadata: Metadata = { title: "Aniversariantes" };

/** Who has a birthday, for the office to congratulate by hand (D-113, D-114). */
export default async function BirthdaysPage({ params, searchParams }: PageProps<"/conta/[practiceId]/relatorios/aniversariantes">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, "reports:agenda");
  const period = parseBirthdayPeriod(first((await searchParams).quando));
  const report = await loadBirthdays(context, period, { limit: SCREEN_ROWS });
  const canExport = can(context.access.role, "reports:export");
  const base = `/conta/${practiceId}/relatorios/aniversariantes`;

  return (
    <div className="flex flex-col gap-6">
      <ReportTabs practiceId={practiceId} role={context.access.role} active="relatorios/aniversariantes" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="text-xl font-semibold">Aniversariantes</h1>
          <p className="text-sm text-muted-foreground">Para o consultório falar com cada um: o sistema não manda mensagem de aniversário.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PeriodNav label="Período" options={BIRTHDAY_PERIODS.map((option) => ({ href: `${base}?quando=${option}`, label: BIRTHDAY_PERIOD_LABELS[option], active: option === period }))} />
          {canExport ? <ExportButton practiceId={practiceId} report="aniversariantes" params={{ quando: period }} /> : null}
        </div>
      </header>

      <Section
        id="lista-aniversariantes"
        title={`${count(report.total)} ${report.total === 1 ? "aniversariante" : "aniversariantes"}`}
        description={`${count(report.withBirthDate)} de ${count(report.registered)} ${report.registered === 1 ? "paciente" : "pacientes"} com data de nascimento. Ela entra no cadastro, na ficha do paciente e na importação.`}
      >
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className={HEAD_ROW}>
              <TableHead className="px-4">Paciente</TableHead>
              <TableHead>Dia</TableHead>
              <TableHead>Faz</TableHead>
              <TableHead>Celular</TableHead>
              <TableHead>WhatsApp</TableHead>
              <TableHead>Última consulta</TableHead>
              <TableHead className="pr-4">Próximo agendamento</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.rows.length === 0 ? <EmptyRow columns={7}>Ninguém com data de nascimento no cadastro faz aniversário no período.</EmptyRow> : null}
            {report.rows.map((row) => (
              <TableRow key={row.id} data-testid="birthday-row">
                <PatientCell practiceId={practiceId} id={row.id} name={row.name} />
                <TableCell className="tabular-nums">{formatDateBr(row.date).slice(0, 5)}</TableCell>
                <TableCell className="tabular-nums">{`${count(row.age)} ${row.age === 1 ? "ano" : "anos"}`}</TableCell>
                <TableCell className="tabular-nums">{row.phone || "—"}</TableCell>
                <TableCell>
                  <ConsentBadge state={row.consent} />
                </TableCell>
                <TableCell className="tabular-nums">{dateOrDash(row.lastDate)}</TableCell>
                <NextCell practiceId={practiceId} id={row.id} date={row.nextDate} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <ListNote shown={report.rows.length} total={report.total} canExport={canExport} />
      </Section>
    </div>
  );
}
