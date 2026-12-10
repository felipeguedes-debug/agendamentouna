"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

export type ErrorPageProps = { error: unknown; retry: () => void };

/** Next hands the browser a hash of a server error, never its message (D-101). */
function digestOf(error: unknown) {
  const digest = error instanceof Error ? (error as Error & { digest?: unknown }).digest : undefined;
  return typeof digest === "string" && digest ? digest.slice(0, 100) : null;
}

/**
 * What a person sees when a page or an action fails on the server, instead of Next's own
 * page, which has no way back. The code finds the error in the platform's log.
 */
export function ErrorScreen({ error, retry }: ErrorPageProps) {
  const digest = digestOf(error);
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-12">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold tracking-wide text-primary">Agenda</p>
        <h1 className="mt-1 text-xl font-semibold">Algo deu errado</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Não foi possível concluir o que você pediu. Tente de novo; se continuar, volte e avise quem cuida do sistema.
        </p>
        {digest ? <p className="mt-3 text-xs text-muted-foreground">Código do erro: {digest}</p> : null}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button type="button" size="lg" onClick={() => retry()}>
            Tentar de novo
          </Button>
          {/* Without history, "Ir para o início" is the way out. */}
          <Button type="button" variant="outline" size="lg" onClick={() => window.history.back()}>
            Voltar
          </Button>
          <Link href="/" className={`${buttonVariants({ variant: "link", size: "lg" })} px-0`}>
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}
