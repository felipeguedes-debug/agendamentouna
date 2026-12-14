import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requirePracticePermission } from "@/lib/auth/guard";
import { TIME_ZONES } from "@/lib/locations/locations";
import { listOrganizationPractices } from "@/lib/practices/create";
import { NAME_MAX_LENGTH } from "@/lib/practices/names";
import { NewPracticeForm } from "./_contas/new-practice-form";

export const metadata: Metadata = { title: "Contas da organização" };

/**
 * The organization's practices and a new one (D-111), for its admin. A new practice comes
 * with its first location; the admin reaches it at once and sets up the rest there.
 */
export default async function PracticesPage({ params }: PageProps<"/conta/[practiceId]/contas">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, "organization:edit");
  const practices = await listOrganizationPractices(context);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/conta/${practiceId}/configuracoes`} className="inline-flex items-center gap-1 self-start text-[13px] text-muted-foreground hover:underline">
          <ChevronLeft aria-hidden className="size-3.5" />
          Configurações
        </Link>
        <h1 className="text-xl font-semibold">Contas da organização</h1>
        <p className="text-sm text-muted-foreground">
          Cada conta é um consultório, com agenda, pacientes e régua próprios. Você administra todas as contas de {context.access.organizationName}.
        </p>
      </div>

      <section aria-labelledby="contas-lista" className="flex flex-col gap-3 rounded-xl border border-border bg-white px-5 py-4">
        <h2 id="contas-lista" className="text-sm font-semibold">
          Contas
        </h2>
        <ul className="flex flex-col divide-y divide-border">
          {practices.map((practice) => (
            <li key={practice.id} data-testid="organization-practice" className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="font-medium">{practice.name}</span>
              {practice.current ? (
                <span className="text-xs text-muted-foreground">Você está nesta</span>
              ) : (
                <Link href={`/conta/${practice.id}`} className="text-sm font-medium text-primary hover:underline">
                  Abrir
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="contas-nova" className="flex flex-col gap-4 rounded-xl border border-border bg-white px-5 py-4">
        <h2 id="contas-nova" className="text-sm font-semibold">
          Nova conta
        </h2>
        <NewPracticeForm practiceId={practiceId} timeZones={TIME_ZONES} nameMaxLength={NAME_MAX_LENGTH} />
      </section>
    </div>
  );
}
