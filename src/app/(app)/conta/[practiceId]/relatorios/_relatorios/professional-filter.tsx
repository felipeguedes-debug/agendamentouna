"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { NativeSelect } from "@/components/native-select";

/** Who the patient was already seen by, kept in the address. */
export function ProfessionalFilter({ href, value, professionals }: { href: string; value: string; professionals: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <NativeSelect
      aria-label="Já atendidos por"
      aria-busy={pending}
      className="w-[230px]"
      value={value}
      onChange={(event) => {
        const id = event.target.value;
        startTransition(() => router.push(id ? `${href}&profissional=${id}` : href));
      }}
    >
      <option value="">Todos os profissionais</option>
      {professionals.map((professional) => (
        <option key={professional.id} value={professional.id}>
          {professional.name}
        </option>
      ))}
    </NativeSelect>
  );
}
