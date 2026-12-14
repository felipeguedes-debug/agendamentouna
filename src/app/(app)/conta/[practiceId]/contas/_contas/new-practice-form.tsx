"use client";

import { useActionState } from "react";
import { NativeSelect } from "@/components/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSubmitKeepingValues } from "@/components/use-submit-keeping-values";
import { createPracticeAction, type NewPracticeResult } from "../actions";

/** A new practice with its first location (D-111). The time zones come from the page. */
export function NewPracticeForm({
  practiceId,
  timeZones,
  nameMaxLength,
}: {
  practiceId: string;
  timeZones: readonly { value: string; label: string }[];
  nameMaxLength: number;
}) {
  const [result, action, pending] = useActionState(createPracticeAction.bind(null, practiceId), {} as NewPracticeResult);
  // A refused name keeps what was typed, instead of the reset of a form action.
  const submit = useSubmitKeepingValues(action);

  return (
    <form action={action} onSubmit={submit} aria-label="Nova conta" className="grid gap-4 sm:grid-cols-2">
      {result.error ? (
        <Alert variant="destructive" className="sm:col-span-2">
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="nova-conta-nome">Nome da conta</Label>
        <Input id="nova-conta-nome" name="practiceName" maxLength={nameMaxLength} required autoComplete="off" className="max-w-md" />
        <p className="text-xs text-muted-foreground">O consultório, com agenda, pacientes e régua próprios. Não repete o nome de outra conta da organização.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nova-conta-unidade">Primeira unidade</Label>
        <Input id="nova-conta-unidade" name="locationName" maxLength={80} required autoComplete="off" placeholder="Ex.: Unidade Centro" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nova-conta-fuso">Fuso</Label>
        <NativeSelect id="nova-conta-fuso" name="timeZone" defaultValue="America/Fortaleza" required>
          {timeZones.map((zone) => (
            <option key={zone.value} value={zone.value}>
              {zone.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="nova-conta-endereco">Endereço da unidade</Label>
        <Input id="nova-conta-endereco" name="address" maxLength={200} required autoComplete="off" />
        <p className="text-xs text-muted-foreground">Vai nas mensagens ao paciente. Outras unidades se acrescentam depois, em Unidades e horários.</p>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Criando…" : "Criar conta"}
        </Button>
        <p className="text-xs text-muted-foreground">Depois de criar, você vai para as Configurações da conta nova.</p>
      </div>
    </form>
  );
}
