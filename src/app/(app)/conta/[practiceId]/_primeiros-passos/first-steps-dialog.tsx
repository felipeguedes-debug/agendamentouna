"use client";

import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { createContext, useContext, useMemo, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FirstSteps } from "@/lib/onboarding/first-steps";
import { cn } from "@/lib/utils";
import { dismissFirstStepsAction, loadFirstStepsAction } from "./actions";

/**
 * Primeiros passos (D-112). The layout hands over the list when it should open on its own;
 * the user menu and Mais open it again, read now. Closing, by the button, Esc, outside or by
 * following a step, means it no longer opens on its own in this practice.
 */

type Opener = { open: () => void; loading: boolean };
const FirstStepsContext = createContext<Opener | null>(null);

/** Null outside the practice's layout: whoever renders the menu without it shows no item. */
export function useFirstSteps() {
  return useContext(FirstStepsContext);
}

export function FirstStepsList({ list, onFollow }: { list: FirstSteps; onFollow?: () => void }) {
  const ready = list.steps.filter((step) => step.done).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">
          {ready} de {list.steps.length} prontos
        </p>
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((ready / list.steps.length) * 100)}%` }} />
        </div>
      </div>
      <ol className="flex flex-col">
        {list.steps.map((step) => (
          <li key={step.key} className="border-t border-[#EEF1F0] first:border-t-0">
            <Link href={step.href} onClick={onFollow} className="flex items-start gap-3 rounded-lg px-2 py-2.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border",
                  step.done ? "border-primary bg-primary text-primary-foreground" : "border-[#C9D1CF] bg-white",
                )}
              >
                {step.done ? <Check className="size-3.5" strokeWidth={3} /> : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("text-sm font-medium", step.done && "text-muted-foreground")}>{step.label}</span>
                <span className="text-xs leading-5 text-muted-foreground">{step.description}</span>
              </span>
              <span className={cn("mt-0.5 shrink-0 text-xs font-medium", step.done ? "text-primary" : "text-muted-foreground")}>{step.done ? "Pronto" : "Falta"}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function FirstStepsProvider({ practiceId, initial, children }: { practiceId: string; initial: FirstSteps | null; children: ReactNode }) {
  const [list, setList] = useState(initial);
  const [open, setOpen] = useState(initial !== null);
  const [loading, startLoading] = useTransition();

  const opener = useMemo<Opener>(
    () => ({
      loading,
      open: () =>
        startLoading(async () => {
          const fresh = await loadFirstStepsAction(practiceId);
          setList(fresh);
          setOpen(true);
        }),
    }),
    [loading, practiceId],
  );

  function close() {
    setOpen(false);
    // Not closed for good if this fails: it opens again on the next visit, nothing worse.
    dismissFirstStepsAction(practiceId).catch(() => undefined);
  }

  return (
    <FirstStepsContext.Provider value={opener}>
      {children}
      {list ? (
        <Dialog.Root open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-zinc-950/40" />
            <Dialog.Content
              data-testid="first-steps"
              onOpenAutoFocus={(event) => {
                // The dialog itself, not the first step: Enter must not leave for a screen.
                event.preventDefault();
                (event.currentTarget as HTMLElement | null)?.focus();
              }}
              className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100svh-2rem)] w-[calc(100vw-2rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-[18px] bg-white p-5 shadow-[0_16px_48px_rgba(15,23,42,0.18)] outline-none sm:p-6"
            >
              <div className="flex flex-col gap-1.5">
                <Dialog.Title className="text-lg font-semibold">{list.title}</Dialog.Title>
                <Dialog.Description className="text-sm leading-6 text-[#3A4542]">{list.intro}</Dialog.Description>
              </div>
              <FirstStepsList list={list} onFollow={close} />
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-muted-foreground">Para ver de novo: Primeiros passos, no menu do usuário, no alto à direita. No celular, em Mais.</p>
                <Dialog.Close asChild>
                  <Button size="lg" className="shrink-0 px-4">
                    Fechar
                  </Button>
                </Dialog.Close>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : null}
    </FirstStepsContext.Provider>
  );
}

/** The item in Mais, on the phone, styled as its links. */
export function OpenFirstStepsItem() {
  const firstSteps = useFirstSteps();
  if (!firstSteps) return null;
  return (
    <li className="border-t border-[#EEF1F0]">
      <button type="button" onClick={firstSteps.open} disabled={firstSteps.loading} className="flex min-h-12 w-full items-center px-3.5 text-left disabled:opacity-60">
        Primeiros passos
        <ChevronRight aria-hidden className="ml-auto size-4 text-muted-foreground" />
      </button>
    </li>
  );
}
