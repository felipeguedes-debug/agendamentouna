import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requirePracticePermission } from "@/lib/auth/guard";
import { getPracticeNames, NAME_MAX_LENGTH } from "@/lib/practices/names";
import { NameForm } from "./_nome/name-form";

export const metadata: Metadata = { title: "Nome da conta" };

/**
 * The names at the top of every screen (D-109): the organization above, the practice below.
 * The manager renames the practice; the organization's name, which all its practices show,
 * only its admin changes.
 */
export default async function NamePage({ params }: PageProps<"/conta/[practiceId]/nome">) {
  const { practiceId } = await params;
  const context = await requirePracticePermission(practiceId, "practice-settings:edit");
  const names = await getPracticeNames(context);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/conta/${practiceId}/configuracoes`} className="inline-flex items-center gap-1 self-start text-[13px] text-muted-foreground hover:underline">
          <ChevronLeft aria-hidden className="size-3.5" />
          Configurações
        </Link>
        <h1 className="text-xl font-semibold">Nome da conta</h1>
        <p className="text-sm text-muted-foreground">O topo de todas as telas mostra a organização em cima e a conta embaixo.</p>
      </div>

      <section aria-labelledby="nome-conta" className="flex flex-col gap-4 rounded-xl border border-border bg-white px-5 py-4">
        <h2 id="nome-conta" className="text-sm font-semibold">
          Conta
        </h2>
        <NameForm
          practiceId={practiceId}
          field="practiceName"
          label="Nome da conta"
          hint="O nome do consultório, como aparece no topo e no seletor de contas."
          value={names.practiceName}
          maxLength={NAME_MAX_LENGTH}
        />
      </section>

      <section aria-labelledby="nome-organizacao" className="flex flex-col gap-4 rounded-xl border border-border bg-white px-5 py-4">
        <h2 id="nome-organizacao" className="text-sm font-semibold">
          Organização
        </h2>
        {names.canRenameOrganization ? (
          <NameForm
            practiceId={practiceId}
            field="organizationName"
            label="Nome da organização"
            hint="Aparece no topo de todas as contas da organização."
            value={names.organizationName}
            maxLength={NAME_MAX_LENGTH}
          />
        ) : (
          <p className="text-sm">
            A organização se chama <span className="font-semibold">{names.organizationName}</span>. Só o admin da organização muda esse nome, que aparece em todas as contas dela.
          </p>
        )}
      </section>
    </div>
  );
}
