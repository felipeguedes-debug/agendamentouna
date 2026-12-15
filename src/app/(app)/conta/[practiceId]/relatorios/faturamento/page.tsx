import type { Metadata } from "next";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agendaTimeZone } from "@/lib/agenda/agenda";
import { requirePracticePermission } from "@/lib/auth/guard";
import { can } from "@/lib/auth/permissions";
import { todayIn } from "@/lib/dates/zoned";
import { formatCents } from "@/lib/domain/money";
import { ratio } from "@/lib/indicators/rules";
import { loadBilling } from "@/lib/reports/reports";
import { parseMonth } from "@/lib/reports/rules";
import { ExportButton } from "../_relatorios/export-button";
import { ReportTabs } from "../_relatorios/report-tabs";
import { BillingTable, count, first, HEAD_ROW, MonthNav, monthTitle, NO_DATA, percent, Section, Tile } from "../_relatorios/report-ui";

export const metadata: Metadata = { title: "Faturamento" };

/** What the agenda was worth in a month, by every cut that helps to run the practice (D-113). */
export default async function BillingPage({ params, searchParams }: PageProps<"/conta/[practiceId]/relatorios/faturamento">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, ["reports:billing", "reports:own"]);
  const month = parseMonth(first((await searchParams).mes), todayIn(await agendaTimeZone(context.db)));
  const billing = await loadBilling(context, month);
  const { total } = billing;
  const base = `/conta/${practiceId}/relatorios/faturamento`;

  return (
    <div className="flex flex-col gap-6">
      <ReportTabs practiceId={practiceId} role={context.access.role} active="relatorios/faturamento" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="text-xl font-semibold">Faturamento</h1>
          <p className="text-sm text-muted-foreground">
            {`${billing.ownOnly ? "Só os seus atendimentos. " : ""}É o valor dos agendamentos: o sistema não registra pagamento, forma de pagamento nem recebimento.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MonthNav href={base} month={month} />
          {can(context.access.role, "reports:export") ? <ExportButton practiceId={practiceId} report="faturamento" params={{ mes: month }} /> : null}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Realizado"
          value={formatCents(total.realizedCents, { compact: true })}
          detail={`${count(total.completed)} ${total.completed === 1 ? "atendido" : "atendidos"} em ${monthTitle(month)}.`}
        />
        <Tile
          label="Previsto"
          value={formatCents(total.predictedCents, { compact: true })}
          detail={
            total.predictedCents === 0
              ? `Nenhum agendamento em ${monthTitle(month)}.`
              : `${percent(ratio(total.realizedCents, total.predictedCents).value)} realizado. Cancelado e reagendado não contam.`
          }
        />
        <Tile label="Sem baixa" value={formatCents(total.withoutClosingCents, { compact: true })} detail="O dia já passou e ninguém marcou Atendido nem Faltou." />
        <Tile
          label="Ticket médio"
          value={total.averageTicketCents === null ? NO_DATA : formatCents(total.averageTicketCents, { compact: true })}
          detail="Realizado dividido pelos atendidos."
        />
      </div>

      {billing.ownOnly ? null : (
        <Section id="por-profissional" title="Por profissional">
          <BillingTable column="Profissional" rows={billing.byProfessional} />
        </Section>
      )}
      <Section id="por-tipo" title="Por tipo de atendimento">
        <BillingTable column="Tipo" rows={billing.byType} />
      </Section>
      <Section id="por-convenio" title="Por convênio">
        <BillingTable column="Convênio" rows={billing.byInsurance} />
      </Section>
      <Section id="por-unidade" title="Por unidade">
        <BillingTable column="Unidade" rows={billing.byLocation} />
      </Section>
      <Section id="por-origem" title="Por origem" description="De onde veio o paciente, como foi marcado no agendamento.">
        <BillingTable column="Origem" rows={billing.byLeadSource} />
      </Section>

      <Section id="doze-meses" title="Últimos 12 meses" description={`Até ${monthTitle(month)}, do mais recente para o mais antigo.`}>
        <Table>
          <TableHeader>
            <TableRow className={HEAD_ROW}>
              <TableHead className="px-4">Mês</TableHead>
              <TableHead className="text-right">Previsto</TableHead>
              <TableHead className="text-right">Realizado</TableHead>
              <TableHead className="pr-4 text-right">Realizado ÷ previsto</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...billing.months].reverse().map((row) => (
              <TableRow key={row.month} data-testid="month-row">
                <TableCell className="px-4 font-medium">
                  <Link href={`${base}?mes=${row.month}`} prefetch={false} className="inline-block first-letter:uppercase hover:underline">
                    {monthTitle(row.month)}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCents(row.predictedCents, { compact: true })}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatCents(row.realizedCents, { compact: true })}</TableCell>
                <TableCell className="pr-4 text-right tabular-nums">{row.predictedCents === 0 ? "—" : percent(ratio(row.realizedCents, row.predictedCents).value)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}
