"use server";

import { redirect } from "next/navigation";
import { AGENDA_ERROR_TEXT, AgendaError } from "@/lib/agenda/errors";
import { requirePracticePermission } from "@/lib/auth/guard";
import { createOrganizationPractice } from "@/lib/practices/create";

/**
 * Server Action of the Contas da organização screen (D-111). The guard checks the permission
 * and the service checks it again (D-40). The admin lands on the new practice's settings, to
 * go on with its professionals, types and users.
 */

export type NewPracticeResult = { error?: string };

export async function createPracticeAction(practiceId: string, _state: NewPracticeResult, formData: FormData): Promise<NewPracticeResult> {
  const context = await requirePracticePermission(practiceId, "organization:edit");
  const text = (name: string) => String(formData.get(name) ?? "");
  let created: { practiceId: string };
  try {
    created = await createOrganizationPractice(context, {
      practiceName: text("practiceName"),
      locationName: text("locationName"),
      address: text("address"),
      timeZone: text("timeZone"),
    });
  } catch (error) {
    if (error instanceof AgendaError) return { error: AGENDA_ERROR_TEXT[error.code] };
    throw error;
  }
  redirect(`/conta/${created.practiceId}/configuracoes`);
}
