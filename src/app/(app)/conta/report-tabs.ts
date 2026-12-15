import { can, type AccessRole, type Permission } from "@/lib/auth/permissions";

type ReportTab = { segment: string; label: string; permission: Permission | readonly Permission[] };

/**
 * The tabs under Relatórios (D-113), with the permission each page checks. Indicadores kept
 * the address it had. With "reports:own" the page shows only the professional's own
 * appointments, and no list of patients (D-47).
 */
export const REPORT_TABS: readonly ReportTab[] = [
  { segment: "indicadores", label: "Indicadores", permission: "reports:practice" },
  { segment: "relatorios/faturamento", label: "Faturamento", permission: ["reports:billing", "reports:own"] },
  { segment: "relatorios/pacientes", label: "Pacientes", permission: "reports:agenda" },
  { segment: "relatorios/faltas", label: "Faltas", permission: ["reports:agenda", "reports:own"] },
  { segment: "relatorios/aniversariantes", label: "Aniversariantes", permission: "reports:agenda" },
  { segment: "relatorios/reativacao", label: "Reativação", permission: "reports:agenda" },
];

export function visibleReportTabs(role: AccessRole) {
  return REPORT_TABS.filter(({ permission }) => (typeof permission === "string" ? [permission] : permission).some((one) => can(role, one)));
}
