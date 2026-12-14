"use client";

import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { renameOrganizationAction, renamePracticeAction, type NameActionResult } from "../actions";

const ACTIONS = { practiceName: renamePracticeAction, organizationName: renameOrganizationAction };

/** One name, with its own save, so the practice's and the organization's never go together. */
export function NameForm({
  practiceId,
  field,
  label,
  hint,
  value,
  maxLength,
}: {
  practiceId: string;
  field: keyof typeof ACTIONS;
  label: string;
  hint: string;
  value: string;
  maxLength: number;
}) {
  const [result, action, pending] = useActionState(ACTIONS[field].bind(null, practiceId), {} as NameActionResult);
  const id = `campo-${field}`;

  return (
    <form action={action} aria-label={label} className="flex flex-col gap-3">
      {result.error ? (
        <Alert variant="destructive">
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <Input id={id} name={field} defaultValue={value} maxLength={maxLength} required autoComplete="off" className="max-w-md" />
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Salvar"}
        </Button>
        {result.saved && !pending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Salvo.
          </p>
        ) : null}
      </div>
    </form>
  );
}
