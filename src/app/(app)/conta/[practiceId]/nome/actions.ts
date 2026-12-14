"use server";

import { refresh } from "next/cache";
import { AGENDA_ERROR_TEXT, AgendaError } from "@/lib/agenda/errors";
import { requirePracticePermission } from "@/lib/auth/guard";
import { renameOrganization, renamePractice } from "@/lib/practices/names";

/**
 * Server Actions of the Nome da conta screen (D-109). The guard checks the permission and
 * the service checks it again (D-40). `refresh()` brings the new name to the top bar.
 */

export type NameActionResult = { error?: string; saved?: boolean };

function failure(error: unknown): NameActionResult {
  if (error instanceof AgendaError) return { error: AGENDA_ERROR_TEXT[error.code] };
  throw error;
}

export async function renamePracticeAction(practiceId: string, _state: NameActionResult, formData: FormData): Promise<NameActionResult> {
  const context = await requirePracticePermission(practiceId, "practice-settings:edit");
  try {
    await renamePractice(context, String(formData.get("practiceName") ?? ""));
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { saved: true };
}

export async function renameOrganizationAction(practiceId: string, _state: NameActionResult, formData: FormData): Promise<NameActionResult> {
  const context = await requirePracticePermission(practiceId, "organization:edit");
  try {
    await renameOrganization(context, String(formData.get("organizationName") ?? ""));
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { saved: true };
}
