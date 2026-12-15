"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LeadSourceFields, ProfileFields } from "@/components/patient-profile-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UrlPanel } from "@/components/url-panel";
import { EARLIEST_BIRTH_DATE } from "@/lib/patients/birth-date";
import type { ProfileForm } from "@/lib/patients/profile";
import { updatePatientAction } from "../actions";

type Basics = { name: string; phone: string; insurance: string; birthDate: string; notes: string };

/** Only what the person changed, so two people editing the same patient do not undo each other. */
function changesOf<Form extends Record<string, string>>(form: Form, saved: Form) {
  return Object.fromEntries(Object.entries(form).filter(([field, value]) => value !== saved[field])) as Partial<Form>;
}

/** The whole registration of a patient, over their page (D-115). */
export function EditPatientPanel({
  practiceId,
  patientId,
  closeHref,
  basics: savedBasics,
  profile: savedProfile,
}: {
  practiceId: string;
  patientId: string;
  closeHref: string;
  basics: Basics;
  profile: ProfileForm;
}) {
  const router = useRouter();
  const [basics, setBasics] = useState(savedBasics);
  const [profile, setProfile] = useState(savedProfile);
  const [error, setError] = useState<string>();
  const [existing, setExisting] = useState<{ id: string; name: string }>();
  const [pending, startTransition] = useTransition();
  const fields = { idPrefix: "edit-patient", values: profile, onChange: (changes: Partial<ProfileForm>) => setProfile((current) => ({ ...current, ...changes })) };
  const basic = (field: keyof Basics) => ({
    id: `edit-patient-${field}`,
    value: basics[field],
    onChange: (event: { target: { value: string } }) => setBasics((current) => ({ ...current, [field]: event.target.value })),
  });

  const save = () =>
    startTransition(async () => {
      const result = await updatePatientAction(practiceId, patientId, { ...changesOf(basics, savedBasics), profile: changesOf(profile, savedProfile) });
      setError(result.error);
      setExisting(result.existing);
      if (!result.error) router.push(closeHref, { scroll: false });
    });

  return (
    <UrlPanel
      title="Editar cadastro"
      description="Só o nome e o celular são obrigatórios."
      closeHref={closeHref}
      footer={
        <span className="ml-auto flex flex-wrap gap-2.5">
          <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "outline", size: "lg" })}>
            Cancelar
          </Link>
          <Button type="button" size="lg" disabled={pending} onClick={save}>
            {pending ? "Salvando…" : "Salvar"}
          </Button>
        </span>
      }
    >
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {error}{" "}
            {existing ? (
              <Link href={`/conta/${practiceId}/pacientes/${existing.id}`} className="font-semibold underline">
                Abrir {existing.name}
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="edit-patient-name">Nome completo</Label>
        <Input {...basic("name")} maxLength={120} autoComplete="off" required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-patient-phone">Celular, com DDD</Label>
          <Input {...basic("phone")} inputMode="tel" autoComplete="off" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-patient-birthDate">Data de nascimento</Label>
          <Input {...basic("birthDate")} type="date" min={EARLIEST_BIRTH_DATE} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="edit-patient-insurance">Convênio</Label>
        <Input {...basic("insurance")} maxLength={80} autoComplete="off" />
      </div>
      <LeadSourceFields {...fields} />
      <ProfileFields {...fields} />
      <div className="space-y-1.5">
        <Label htmlFor="edit-patient-notes">Observações</Label>
        <Textarea {...basic("notes")} rows={3} maxLength={1000} />
        <p className="text-[12.5px] text-muted-foreground">Não vão para o paciente, para o Google nem para a Synkronos.</p>
      </div>
    </UrlPanel>
  );
}
