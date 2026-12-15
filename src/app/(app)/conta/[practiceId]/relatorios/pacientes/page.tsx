import type { Metadata } from "next";
import { StatusBadge } from "@/components/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agendaTimeZone } from "@/lib/agenda/agenda";
import { requirePracticePermission } from "@/lib/auth/guard";
import { can } from "@/lib/auth/permissions";
import { formatDateBr, todayIn } from "@/lib/dates/zoned";
import { loadPatientsReport, SCREEN_ROWS } from "@/lib/reports/reports";
import { parseMonth } from "@/lib/reports/rules";
import { ExportButton } from "../_relatorios/export-button";
import { ReportTabs } from "../_relatorios/report-tabs";
import { count, CountTable, EmptyRow, first, HEAD_ROW, ListNote, MonthNav, monthTitle, PatientCell, Section, Tile } from "../_relatorios/report-ui";

export const metadata: Metadata = { title: "Relatório de pacientes" };

/** Registered, active and new patients of a month, and where the new ones came from (D-113). */
export default async function PatientsReportPage({ params, searchParams }: PageProps<"/conta/[practiceId]/relatorios/pacientes">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, "reports:agenda");
  const month = parseMonth(first((await searchParams).mes), todayIn(await agendaTimeZone(context.db)));
  const report = await loadPatientsReport(context, month, { limit: SCREEN_ROWS });
  const canExport = can(context.access.role, "reports:export");

  return (
    <div className="flex flex-col gap-6">
      <ReportTabs practiceId={practiceId} role={context.access.role} active="relatorios/pacientes" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="text-xl font-semibold">Pacientes</h1>
          <p className="text-sm text-muted-foreground">Novo é quem tem no mês o primeiro agendamento, sem contar cancelado nem reagendado.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MonthNav href={`/conta/${practiceId}/relatorios/pacientes`} month={month} />
          {canExport ? <ExportButton practiceId={practiceId} report="pacientes" params={{ mes: month }} /> : null}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Novos no mês" value={count(report.newCount)} detail={`Primeiro agendamento em ${monthTitle(month)}.`} />
        <Tile label="Ativos" value={count(report.active)} detail={`Atendidos nos 12 meses até ${monthTitle(month)}.`} />
        <Tile label="Cadastrados" value={count(report.registered)} detail="Todos os pacientes da conta, hoje." />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="novos-por-origem" title="Novos por origem">
          <CountTable column="Origem" rows={report.byLeadSource} />
        </Section>
        <Section id="novos-por-convenio" title="Novos por convênio">
          <CountTable column="Convênio" rows={report.byInsurance} />
        </Section>
      </div>

      <Section id="lista-novos" title="Pacientes novos" description="Do primeiro agendamento mais recente para o mais antigo.">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className={HEAD_ROW}>
              <TableHead className="px-4">Paciente</TableHead>
              <TableHead>Celular</TableHead>
              <TableHead>Primeiro agendamento</TableHead>
              <TableHead>Profissional</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead className="pr-4">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.newPatients.length === 0 ? <EmptyRow columns={6}>Nenhum paciente novo no mês.</EmptyRow> : null}
            {report.newPatients.map((row) => (
              <TableRow key={row.id} data-testid="new-patient-row">
                <PatientCell practiceId={practiceId} id={row.id} name={row.name} />
                <TableCell className="tabular-nums">{row.phone || "—"}</TableCell>
                <TableCell className="tabular-nums">{formatDateBr(row.firstDate)}</TableCell>
                <TableCell>{row.professionalName}</TableCell>
                <TableCell>
                  {row.leadSource}
                  {row.referredBy ? <span className="block text-xs text-muted-foreground">{row.referredBy}</span> : null}
                </TableCell>
                <TableCell className="pr-4">
                  <StatusBadge status={row.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <ListNote shown={report.newPatients.length} total={report.newCount} canExport={canExport} />
      </Section>
    </div>
  );
}
