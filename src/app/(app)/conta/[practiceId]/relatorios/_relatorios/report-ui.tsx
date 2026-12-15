import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateBr, formatMonthTitle, type IsoDate } from "@/lib/dates/zoned";
import { formatCents } from "@/lib/domain/money";
import { shiftMonth, type billingBy, type Month, type noShowsBy } from "@/lib/reports/rules";
import { cn } from "@/lib/utils";

/** The pieces the screens of Relatórios share, Indicadores included (D-113). */

export const NO_DATA = "Sem dados";
export const HEAD_ROW = "text-xs tracking-wide text-muted-foreground uppercase";

export function percent(value: number | null) {
  return value === null ? NO_DATA : new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(value);
}

export function count(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}

export const dateOrDash = (date: IsoDate | null) => (date ? formatDateBr(date) : "—");

/** The first value of a query parameter. */
export const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** "dezembro de 2026" */
export function monthTitle(month: Month) {
  return formatMonthTitle(`${month}-01`);
}

export function Section({ id, title, description, action, children }: { id: string; title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      <div className="rounded-xl border border-border bg-white">{children}</div>
    </section>
  );
}

export function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-white px-4 py-3.5">
      <h2 className="text-sm font-medium text-[#3A4542]">{label}</h2>
      <p data-testid="value" className={cn(value === NO_DATA ? "text-xl font-semibold text-muted-foreground" : "text-2xl font-bold tabular-nums")}>
        {value}
      </p>
      {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

/** The month before and the one after, in the address. */
export function MonthNav({ href, month }: { href: string; month: Month }) {
  const step = (months: number, label: string, icon: ReactNode) => (
    <Link href={`${href}?mes=${shiftMonth(month, months)}`} aria-label={label} className={buttonVariants({ variant: "outline", size: "icon" })}>
      {icon}
    </Link>
  );
  return (
    <nav aria-label="Mês" className="flex items-center gap-2">
      {step(-1, "Mês anterior", <ChevronLeft aria-hidden />)}
      <span className="inline-block min-w-36 text-center text-sm font-semibold first-letter:uppercase">{monthTitle(month)}</span>
      {step(1, "Próximo mês", <ChevronRight aria-hidden />)}
    </nav>
  );
}

/** Periods side by side, as on Indicadores. */
export function PeriodNav({ label, options }: { label: string; options: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex gap-0.5 rounded-lg bg-[#E3E8E6] p-[3px]">
      {options.map((option) => (
        <Link
          key={option.href}
          href={option.href}
          aria-current={option.active ? "page" : undefined}
          className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-[#3A4542]", option.active && "bg-white font-semibold text-foreground shadow-xs")}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

export function EmptyRow({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className="px-4 py-6 text-center text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  );
}

/** Says when the screen stops before the end of a list. */
export function ListNote({ shown, total, canExport }: { shown: number; total: number; canExport: boolean }) {
  if (shown >= total) return null;
  return (
    <p className="border-t border-[#EEF1F0] px-4 py-2.5 text-xs text-muted-foreground">
      {`Mostrando ${count(shown)} de ${count(total)}.${canExport ? " A planilha traz a lista inteira." : ""}`}
    </p>
  );
}

export function BillingTable({ column, rows }: { column: string; rows: ReturnType<typeof billingBy> }) {
  return (
    <Table className="min-w-[640px]">
      <TableHeader>
        <TableRow className={HEAD_ROW}>
          <TableHead className="px-4">{column}</TableHead>
          <TableHead className="text-right">Previsto</TableHead>
          <TableHead className="text-right">Realizado</TableHead>
          <TableHead className="text-right">Sem baixa</TableHead>
          <TableHead className="text-right">Atendidos</TableHead>
          <TableHead className="pr-4 text-right">Ticket médio</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? <EmptyRow columns={6}>Nenhum agendamento no mês.</EmptyRow> : null}
        {rows.map((row) => (
          <TableRow key={row.key} data-testid="billing-row">
            <TableCell className="px-4 font-medium">{row.label}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCents(row.predictedCents, { compact: true })}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{formatCents(row.realizedCents, { compact: true })}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCents(row.withoutClosingCents, { compact: true })}</TableCell>
            <TableCell className="text-right tabular-nums">{count(row.completed)}</TableCell>
            <TableCell className="pr-4 text-right tabular-nums">{row.averageTicketCents === null ? "—" : formatCents(row.averageTicketCents, { compact: true })}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function NoShowTable({ column, rows }: { column: string; rows: ReturnType<typeof noShowsBy> }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className={HEAD_ROW}>
          <TableHead className="px-4">{column}</TableHead>
          <TableHead className="text-right">Atendidos</TableHead>
          <TableHead className="text-right">Faltaram</TableHead>
          <TableHead className="pr-4 text-right">Taxa de falta</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? <EmptyRow columns={4}>Nenhum atendimento com baixa no mês.</EmptyRow> : null}
        {rows.map((row) => (
          <TableRow key={row.key} data-testid="no-show-row">
            <TableCell className="px-4 font-medium">{row.label}</TableCell>
            <TableCell className="text-right tabular-nums">{count(row.completed)}</TableCell>
            <TableCell className="text-right tabular-nums">{count(row.noShow)}</TableCell>
            <TableCell className="pr-4 text-right tabular-nums">{percent(row.rate.value)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function CountTable({ column, rows }: { column: string; rows: { key: string; label: string; count: number }[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className={HEAD_ROW}>
          <TableHead className="px-4">{column}</TableHead>
          <TableHead className="pr-4 text-right">Pacientes novos</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? <EmptyRow columns={2}>Nenhum paciente novo no mês.</EmptyRow> : null}
        {rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell className="px-4 font-medium">{row.label}</TableCell>
            <TableCell className="pr-4 text-right tabular-nums">{count(row.count)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The patient's name opens their page. */
export function PatientCell({ practiceId, id, name }: { practiceId: string; id: string; name: string }) {
  return (
    <TableCell className="px-4 font-semibold">
      <Link href={`/conta/${practiceId}/pacientes/${id}`} prefetch={false} className="hover:underline">
        {name}
      </Link>
    </TableCell>
  );
}

/** The next appointment, or the way to book one (D-82). */
export function NextCell({ practiceId, id, date }: { practiceId: string; id: string; date: IsoDate | null }) {
  return (
    <TableCell className="pr-4 tabular-nums">
      {date ? (
        formatDateBr(date)
      ) : (
        <Link href={`/conta/${practiceId}/agendamentos/novo?paciente=${id}`} prefetch={false} className="font-semibold text-primary hover:underline">
          Agendar
        </Link>
      )}
    </TableCell>
  );
}
