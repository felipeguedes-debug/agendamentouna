"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { UrlPanel } from "@/components/url-panel";
import type { DeactivationChoices } from "@/lib/professionals/professionals";
import { deactivateProfessionalAction } from "../actions";

export type DeactivationScope = { appointmentsAhead: number; login: "removable" | "kept" | null; whatsapp: boolean; google: boolean };

const OPTIONS: { key: keyof DeactivationChoices; label: string; detail: string }[] = [
  {
    key: "login",
    label: "Login nesta conta",
    detail: "O acesso da pessoa a esta conta termina na hora, e um convite pendente é cancelado. As outras contas dela não mudam. Para voltar, só com convite novo.",
  },
  {
    key: "whatsapp",
    label: "WhatsApp da régua",
    detail: "A instância e o token salvos são apagados, e nenhuma mensagem sai mais por esse número. As mensagens já enviadas continuam no log. Para voltar, cadastre a instância de novo.",
  },
  {
    key: "google",
    label: "Google Agenda",
    detail: "O vínculo com esta conta é desfeito, e o calendário da agenda é apagado no Google da pessoa. Para voltar, ela autoriza de novo pelo link.",
  },
];

/**
 * The manager's confirmation before deactivating (D-107): what leaves with the professional,
 * each item already checked, to uncheck what stays.
 */
export function DeactivateProfessionalPanel({
  practiceId,
  professional,
  scope,
  closeHref,
}: {
  practiceId: string;
  professional: { id: string; name: string };
  scope: DeactivationScope;
  closeHref: string;
}) {
  const router = useRouter();
  const available = OPTIONS.filter((option) => (option.key === "login" ? scope.login === "removable" : scope[option.key]));
  const [choices, setChoices] = useState<DeactivationChoices>({ login: scope.login === "removable", whatsapp: scope.whatsapp, google: scope.google });
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const blocked = scope.appointmentsAhead > 0;

  const confirm = () =>
    startTransition(async () => {
      const result = await deactivateProfessionalAction(practiceId, professional.id, choices);
      setError(result.error);
      if (!result.error) router.push(closeHref, { scroll: false });
    });

  return (
    <UrlPanel
      title="Desativar profissional"
      description={`${professional.name} sai da agenda e do agendamento. Os atendimentos passados continuam no histórico.`}
      closeHref={closeHref}
      footer={
        <span className="ml-auto flex gap-2.5">
          <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "outline", size: "lg" })}>
            Cancelar
          </Link>
          <Button type="button" variant="destructive" size="lg" disabled={pending || blocked} onClick={confirm}>
            Desativar profissional
          </Button>
        </span>
      }
    >
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {blocked ? (
        <Alert variant="destructive">
          <AlertDescription>
            {scope.appointmentsAhead === 1 ? "Há 1 agendamento pela frente." : `Há ${scope.appointmentsAhead} agendamentos pela frente.`} Remarque ou cancele antes de desativar.
          </AlertDescription>
        </Alert>
      ) : null}
      {available.length > 0 ? (
        <fieldset className="flex flex-col gap-3 rounded-[10px] border border-border p-3.5" disabled={blocked}>
          <legend className="px-1.5 text-[13px] font-medium text-[#3A4542]">Desligar também</legend>
          {available.map((option) => (
            <label key={option.key} className="flex items-start gap-2.5 text-sm text-[#3A4542]">
              <input
                type="checkbox"
                name={option.key}
                className="mt-0.5 size-4 shrink-0 accent-primary"
                checked={choices[option.key]}
                onChange={(event) => setChoices((current) => ({ ...current, [option.key]: event.target.checked }))}
              />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{option.label}</span>
                <span className="text-[12.5px] text-muted-foreground">{option.detail}</span>
              </span>
            </label>
          ))}
          <p className="text-[12.5px] text-muted-foreground">Desmarque o que deve continuar.</p>
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">Não há login, WhatsApp nem Google Agenda ligados a este profissional nesta conta.</p>
      )}
      {scope.login === "kept" ? (
        <p className="text-sm text-muted-foreground">
          O login continua: a pessoa também trabalha nesta conta em outro papel ou administra a organização. Para tirar o acesso, use Usuários.
        </p>
      ) : null}
    </UrlPanel>
  );
}
