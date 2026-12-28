import { Link } from "wouter";
import { useEffect } from "react";
import { track } from "@/lib/track";

const PRIMARY_LINK_CLASSES =
  "inline-flex min-h-10 items-center justify-center rounded-lg bg-gradient-to-r from-[#008cfe] to-[#6146fd] px-4 text-sm font-semibold text-white shadow-md shadow-[#6146fd]/20 transition-all duration-200 hover:brightness-110";

export function ComercialHeader({ showNav = true }: { showNav?: boolean }) {
  useEffect(() => {
    document.title = "Comandiva — Sistema para restaurantes";
  }, []);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
      >
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-20 border-b border-border bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
          <Link href="/comercial" className="inline-flex shrink-0 items-center rounded-lg bg-[#1a1a1a] px-3 py-1.5">
            <img src="/mm-logo-header.png" alt="Comandiva" width={226} height={96} className="h-7 w-auto sm:h-8" />
          </Link>
          {showNav && (
            <nav aria-label="Navegação principal" className="flex items-center gap-3 sm:gap-5">
              <a href="/comercial#recursos" className="hidden text-sm text-ink-soft transition hover:text-ink sm:inline">Recursos</a>
              <a href="/comercial#como-funciona" className="hidden text-sm text-ink-soft transition hover:text-ink sm:inline">Como funciona</a>
              <Link href="/comercial/planos" className="text-sm text-ink-soft transition hover:text-ink">Planos</Link>
              <Link href="/comercial/planos" className={PRIMARY_LINK_CLASSES} onClick={() => track("cta_click")}>Começar</Link>
            </nav>
          )}
        </div>
      </header>
    </>
  );
}
