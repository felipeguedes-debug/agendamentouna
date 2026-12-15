"use server";

import { AGENDA_ERROR_TEXT, AgendaError } from "@/lib/agenda/errors";
import { requirePracticePermission } from "@/lib/auth/guard";
import { EXPORTABLE_REPORTS, exportReport, type ReportParams } from "@/lib/reports/export";

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

/** A report as a spreadsheet, for the manager and the admin (D-113). */
export async function exportReportAction(practiceId: string, report: string, params: ReportParams): Promise<{ error?: string; filename?: string; csv?: string }> {
  const context = await requirePracticePermission(practiceId, "reports:export");
  const known = EXPORTABLE_REPORTS.find((name) => name === report);
  if (!known) return { error: "Esse relatório não existe. Atualize a página." };
  try {
    // What the browser sends are the filters of the address; the rules read them again.
    return await exportReport(context, known, { mes: text(params?.mes), quando: text(params?.quando), meses: text(params?.meses), profissional: text(params?.profissional) });
  } catch (error) {
    if (error instanceof AgendaError) return { error: AGENDA_ERROR_TEXT[error.code] };
    throw error;
  }
}
