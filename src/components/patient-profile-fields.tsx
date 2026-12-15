"use client";

import type { ComponentProps } from "react";
import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isReferral, LEAD_SOURCE_LABELS } from "@/lib/domain/labels";
import { PROFILE_LIMITS, STATES, type ProfileForm } from "@/lib/patients/profile";
import { cn } from "@/lib/utils";

/**
 * The fields of the patient's registration (D-115), shared by Adicionar paciente, Editar
 * cadastro and the quick registration inside the booking. All optional; the service reads
 * and checks them. The browser must not offer the secretary's own address, so no autofill.
 */

type Props = { idPrefix: string; values: ProfileForm; onChange: (changes: Partial<ProfileForm>) => void };

type TextFieldName = keyof typeof PROFILE_LIMITS | "cpf" | "postalCode" | "guardianPhone";

function TextField({ idPrefix, values, onChange, field, label, className, ...input }: Props & { field: TextFieldName; label: string } & Omit<ComponentProps<"input">, "onChange">) {
  const id = `${idPrefix}-${field}`;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={values[field]}
        onChange={(event) => onChange({ [field]: event.target.value })}
        maxLength={field in PROFILE_LIMITS ? PROFILE_LIMITS[field as keyof typeof PROFILE_LIMITS] : 20}
        autoComplete="off"
        {...input}
      />
    </div>
  );
}

/** "Como nos conheceu" and, when somebody sent the patient, who. */
export function LeadSourceFields(props: Props) {
  const { idPrefix, values, onChange } = props;
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-leadSource`}>Como nos conheceu</Label>
        <NativeSelect
          id={`${idPrefix}-leadSource`}
          value={values.leadSource}
          onChange={({ target: { value } }) => onChange({ leadSource: value, ...(isReferral(value) ? {} : { referredBy: "" }) })}
        >
          <option value="">Não informado</option>
          {Object.entries(LEAD_SOURCE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </div>
      {isReferral(values.leadSource) || values.referredBy ? <TextField {...props} field="referredBy" label="Quem indicou" placeholder="Nome de quem indicou" /> : null}
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid grid-cols-6 gap-3 rounded-[10px] border border-border p-3.5">
      <legend className="px-1.5 text-[13px] font-medium text-[#3A4542]">{title}</legend>
      {children}
    </fieldset>
  );
}

export function ProfileFields(props: Props) {
  const { idPrefix, values, onChange } = props;
  return (
    <>
      <Group title="Contato e documento">
        <TextField {...props} field="email" label="E-mail" type="email" className="col-span-6" />
        <TextField {...props} field="cpf" label="CPF" inputMode="numeric" placeholder="000.000.000-00" className="col-span-3" />
        <TextField {...props} field="occupation" label="Profissão" className="col-span-3" />
      </Group>
      <Group title="Endereço">
        <TextField {...props} field="postalCode" label="CEP" inputMode="numeric" placeholder="00000-000" className="col-span-2" />
        <TextField {...props} field="addressStreet" label="Rua" className="col-span-4" />
        <TextField {...props} field="addressNumber" label="Número" className="col-span-2" />
        <TextField {...props} field="addressComplement" label="Complemento" className="col-span-4" />
        <TextField {...props} field="addressDistrict" label="Bairro" className="col-span-6" />
        <TextField {...props} field="addressCity" label="Cidade" className="col-span-4" />
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor={`${idPrefix}-addressState`}>UF</Label>
          <NativeSelect id={`${idPrefix}-addressState`} value={values.addressState} onChange={(event) => onChange({ addressState: event.target.value })}>
            <option value="" />
            {STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </NativeSelect>
        </div>
      </Group>
      <Group title="Responsável ou contato de emergência">
        <TextField {...props} field="guardianName" label="Nome do responsável" className="col-span-6" />
        <TextField {...props} field="guardianPhone" label="Telefone do responsável" inputMode="tel" placeholder="(85) 99999-9999" className="col-span-3" />
        <TextField {...props} field="guardianRelationship" label="Parentesco" placeholder="Ex.: mãe, filho" className="col-span-3" />
      </Group>
    </>
  );
}
