import { redirect } from "next/navigation";
import { requirePracticePermission } from "@/lib/auth/guard";
import { visibleReportTabs } from "../../report-tabs";
import { practicePath } from "../../sections";

/** The menu entry: the first report the role may open (D-113). */
export default async function ReportsPage({ params }: PageProps<"/conta/[practiceId]/relatorios">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, ["reports:practice", "reports:agenda", "reports:own"]);
  redirect(practicePath(practiceId, visibleReportTabs(context.access.role)[0].segment));
}
