import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePracticePermission } from "@/lib/auth/guard";
import { can } from "@/lib/auth/permissions";
import { loadReactivation, reportProfessionals, SCREEN_ROWS } from "@/lib/reports/reports";
import { parseReactivationMonths, REACTIVATION_MONTHS } from "@/lib/reports/rules";
import { ConsentBadge } from "../../pacientes/_pacientes/consent-badge";
import { ExportButton } from "../_relatorios/export-button";
import { ProfessionalFilter } from "../_relatorios/professional-filter";
import { ReportTabs } from "../_relatorios/report-tabs";
import { count, dateOrDash, EmptyRow, first, HEAD_ROW, ListNote, NextCell, PatientCell, PeriodNav, Section } from "../_relatorios/report-ui";

export const metadata: Metadata = { title: "Reativação" };

/** Who was seen, stopped coming and has nothing booked, for the office to contact by hand (D-113). */
export default async function ReactivationPage({ params, searchParams }: PageProps<"/conta/[practiceId]/relatorios/reativacao">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, "reports:agenda");
  const query = await searchParams;
  const months = parseReactivationMonths(first(query.meses));
  const professionals = await reportProfessionals(context);
  const professionalId = professionals.find(({ id }) => id === first(query.profissional))?.id;
  const report = await loadReactivation(context, { months, professionalId }, { limit: SCREEN_ROWS });
  const canExport = can(context.access.role, "reports:export");
  const base = `/conta/${practiceId}/relatorios/reativacao`;
  const suffix = professionalId ? `&profissional=${professionalId}` : "";

  return (
    <div className="flex flex-col gap-6">
      <ReportTabs practiceId={practiceId} role={context.access.role} active="relatorios/reativacao" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="text-xl font-semibold">Reativação</h1>
          <p className="text-sm text-muted-foreground">
            Pacientes já atendidos que não voltaram e não têm nada marcado. É uma lista para contato manual: o aceite do WhatsApp vale para lembrete de agendamento, e nenhuma
            mensagem sai daqui.
          </p>
        </div>
        {canExport ? <ExportButton practiceId={practiceId} report="reativacao" params={{ meses: String(months), profissional: professionalId }} /> : null}
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-[#3A4542]">Sem voltar há, no mínimo:</span>
        <PeriodNav label="Sem voltar há" options={REACTIVATION_MONTHS.map((option) => ({ href: `${base}?meses=${option}${suffix}`, label: `${option} meses`, active: option === months }))} />
        <ProfessionalFilter href={`${base}?meses=${months}`} value={professionalId ?? ""} professionals={professionals} />
      </div>

      <Section
        id="lista-reativacao"
        title={`${count(report.total)} ${report.total === 1 ? "paciente" : "pacientes"} para reativar`}
        description="De quem deixou de vir há menos tempo para quem deixou há mais."
      >
        <Table className="min-w-[800px]">
          <TableHeader>
            <TableRow className={HEAD_ROW}>
              <TableHead className="px-4">Paciente</TableHead>
              <TableHead>Última consulta</TableHead>
              <TableHead>Com quem</TableHead>
              <TableHead>Celular</TableHead>
              <TableHead>WhatsApp</TableHead>
              <TableHead className="pr-4">Agendamento</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.rows.length === 0 ? <EmptyRow columns={6}>Ninguém para reativar com esses filtros.</EmptyRow> : null}
            {report.rows.map((row) => (
              <TableRow key={row.id} data-testid="reactivation-row">
                <PatientCell practiceId={practiceId} id={row.id} name={row.name} />
                <TableCell className="tabular-nums">{dateOrDash(row.lastDate)}</TableCell>
                <TableCell>
                  {row.lastProfessionalName}
                  <span className="block text-xs text-muted-foreground">{row.lastTypeName}</span>
                </TableCell>
                <TableCell className="tabular-nums">{row.phone || "—"}</TableCell>
                <TableCell>
                  <ConsentBadge state={row.consent} />
                </TableCell>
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
