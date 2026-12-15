"use server";

import { requirePracticeAccess } from "@/lib/auth/guard";
import { dismissFirstSteps, loadFirstSteps } from "@/lib/onboarding/first-steps";

// Primeiros passos (D-112): every role has its own list, so every role gets in.

/** The list read now, to open it again from the user menu or from Mais. */
export async function loadFirstStepsAction(practiceId: string) {
  const context = await requirePracticeAccess(practiceId);
  return loadFirstSteps(context);
}

/** Closed: it no longer opens on its own in this practice, on any device. */
export async function dismissFirstStepsAction(practiceId: string) {
  const context = await requirePracticeAccess(practiceId);
  await dismissFirstSteps(context);
}
