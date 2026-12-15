"use client";

import { Download } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ExportableReport, ReportParams } from "@/lib/reports/export";
import { downloadText } from "../../pacientes/_pacientes/download";
import { exportReportAction } from "../actions";

/** The whole report as CSV, saved by the browser; the download goes to the audit trail (D-113). */
export function ExportButton({ practiceId, report, params, label = "Baixar planilha" }: { practiceId: string; report: ExportableReport; params: ReportParams; label?: string }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      const result = await exportReportAction(practiceId, report, params);
      setError(result.error);
      if (result.csv && result.filename) downloadText(result.filename, result.csv, "text/csv;charset=utf-8");
    });

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" variant="outline" onClick={run} disabled={pending}>
        <Download aria-hidden />
        {pending ? "Gerando…" : label}
      </Button>
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
