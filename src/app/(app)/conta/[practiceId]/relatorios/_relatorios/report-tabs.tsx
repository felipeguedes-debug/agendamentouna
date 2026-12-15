import Link from "next/link";
import type { AccessRole } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { visibleReportTabs } from "../../../report-tabs";
import { practicePath } from "../../../sections";

/** The reports one beside the other, on every screen of Relatórios, Indicadores included (D-113). On the phone they take two lines, so none is out of sight. */
export function ReportTabs({ practiceId, role, active }: { practiceId: string; role: AccessRole; active: string }) {
  return (
    <nav aria-label="Relatórios" className="flex flex-wrap gap-x-[18px] border-b border-border">
      {visibleReportTabs(role).map((tab) => (
        <Link
          key={tab.segment}
          href={practicePath(practiceId, tab.segment)}
          aria-current={tab.segment === active ? "page" : undefined}
          className={cn("-mb-px border-b-2 border-transparent py-2.5 text-[13.5px] font-medium text-[#3A4542]", tab.segment === active && "border-primary font-semibold text-primary")}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
