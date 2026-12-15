import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The way back, above a screen's title: from a settings screen to Configurações, from one
 * item to its list. Big enough to find without looking for it.
 */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-8 items-center gap-1 self-start rounded-md px-1 text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ChevronLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

/** Every screen of the Configurações group starts with this one (the test scans for it). */
export function SettingsBackLink({ practiceId }: { practiceId: string }) {
  return <BackLink href={`/conta/${practiceId}/configuracoes`}>Configurações</BackLink>;
}
