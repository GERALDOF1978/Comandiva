import { defaultCategoryIcon } from "@/lib/categoryIcons";
import SmartImage from "@/components/SmartImage";
import HorizontalScroller from "@/components/HorizontalScroller";
import { trpc } from "@/lib/trpc";
import { isMarcaBackground, MARCA_GRADIENT } from "@shared/colorThemes";
import { Plus, Utensils } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { MenuCategory, MenuProduct } from "@/lib/menuTypes";

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export default function CategoryRail({ categories, onSelect }: { categories: MenuCategory[]; onSelect: (product: MenuProduct) => void }) {
  const settings = trpc.catalog.settings.useQuery();
  const marca = isMarcaBackground(settings.data?.customBackgroundColor);
  const hasCustomBg = Boolean(settings.data?.customBackgroundColor);
  const [activeId, setActiveId] = useState<number | null>(categories[0]?.id ?? null);
  const sectionRefs = useRef<Record<number, HTMLElement | null>>({});
  const tabRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!categories.length) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) {
        const id = Number((visible[0].target as HTMLElement).dataset.categoryId);
        if (id) setActiveId(id);
      }
    }, { rootMargin: "-150px 0px -62% 0px", threshold: 0 });
    categories.forEach(category => {
      const section = sectionRefs.current[category.id];
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [categories]);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const name = (event as CustomEvent<{ name: string }>).detail?.name;
      const category = categories.find(item => item.name === name);
      if (!category) return;
      setActiveId(category.id);
      sectionRefs.current[category.id]?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("mm:open-category", handleOpen);
    return () => window.removeEventListener("mm:open-category", handleOpen);
  }, [categories]);

  useEffect(() => {
    if (activeId != null) tabRefs.current[activeId]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeId]);

  if (!categories.length) return null;

  const goToCategory = (id: number) => {
    setActiveId(id);
    sectionRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section id="cardapio" className="page-shell py-8 sm:py-12">
      <div
        className={`mb-5 flex flex-col justify-between gap-3 rounded-3xl p-5 sm:mb-7 sm:flex-row sm:items-end sm:p-7 ${!marca && hasCustomBg ? "border-l-4 border-primary text-foreground" : ""}`}
        style={marca ? { background: MARCA_GRADIENT } : !marca && hasCustomBg ? { background: "color-mix(in srgb, var(--primary) 16%, var(--background))" } : undefined}
      >
        <div>
          <p className={`text-xs font-bold uppercase tracking-[.18em] ${marca ? "text-[#bcd4ff]" : hasCustomBg ? "text-primary" : "text-primary"}`}>Escolha seus favoritos</p>
          <h2 className={`mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl ${marca ? "text-[#f5f5f0]" : ""}`}>Nosso cardápio</h2>
        </div>
        <p className={`max-w-sm text-sm leading-6 ${marca ? "text-[#e4e9f5]" : hasCustomBg ? "text-foreground/80" : "text-muted-foreground"}`}>Categorias organizadas para você encontrar o que deseja com facilidade.</p>
      </div>

      <div className={`sticky top-14 z-30 -mx-1 mb-7 rounded-2xl border p-2 shadow-lg backdrop-blur-xl sm:top-16 sm:mb-9 sm:p-3 ${marca ? "border-white/20 bg-[#17243b]/95" : "border-border/70 bg-background/95"}`}>
        <div className="mb-2 flex items-center gap-2 px-1">
          <Utensils className="h-4 w-4 text-primary" />
          <span className={`text-xs font-extrabold uppercase tracking-wider ${marca ? "text-white" : "text-foreground"}`}>Explore as categorias</span>
          <span className={`ml-auto text-[11px] font-semibold ${marca ? "text-white/70" : "text-muted-foreground"}`}>{categories.length} opções</span>
        </div>
        <HorizontalScroller trackClassName="gap-2 pb-1">
          {categories.map(category => {
            const active = activeId === category.id;
            return (
              <button
                key={category.id}
                ref={element => { tabRefs.current[category.id] = element; }}
                type="button"
                onClick={() => goToCategory(category.id)}
                aria-pressed={active}
                className={`flex min-w-[116px] shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left transition-all sm:min-w-[142px] sm:px-4 sm:py-3 ${active ? "border-primary bg-primary text-primary-foreground shadow-md ring-2 ring-primary/25" : marca ? "border-white/20 bg-white/10 text-white hover:bg-white/20" : "border-border bg-card text-foreground hover:border-primary/60 hover:bg-primary/5"}`}
              >
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-black/10 sm:h-11 sm:w-11">
                  <SmartImage src={category.imageUrl || defaultCategoryIcon(category.name)} alt="" className="h-full w-full object-cover" />
                </span>
                <span className="min-w-0">
                  <span className="block max-w-[92px] truncate text-xs font-extrabold sm:max-w-[112px] sm:text-sm">{category.name}</span>
                  <span className={`mt-0.5 block text-[10px] font-medium ${active ? "text-primary-foreground/80" : marca ? "text-white/70" : "text-muted-foreground"}`}>{category.products.length} {category.products.length === 1 ? "produto" : "produtos"}</span>
                </span>
              </button>
            );
          })}
        </HorizontalScroller>
      </div>

      <div className="space-y-7 sm:space-y-10">
        {categories.map((category, categoryIndex) => (
          <section
            key={category.id}
            ref={element => { sectionRefs.current[category.id] = element; }}
            data-category-id={category.id}
            className="scroll-mt-36 sm:scroll-mt-40"
          >
            <div
              className={`mb-4 flex items-center gap-3 rounded-2xl border p-3 shadow-sm sm:mb-5 sm:gap-4 sm:p-4 ${marca ? "border-white/20 bg-white/10 text-white" : "border-primary/20 bg-card text-card-foreground"}`}
              style={!marca ? { background: "color-mix(in srgb, var(--primary) 8%, var(--card))" } : undefined}
            >
              <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 border-primary/40 bg-white shadow-sm sm:h-16 sm:w-16">
                <SmartImage src={category.imageUrl || defaultCategoryIcon(category.name)} alt="" className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-[10px] font-extrabold uppercase tracking-[.16em] ${marca ? "text-white/65" : "text-primary"}`}>Categoria {String(categoryIndex + 1).padStart(2, "0")}</p>
                <h3 className="mt-0.5 font-display text-2xl font-extrabold leading-tight sm:text-3xl">{category.name}</h3>
                {category.description && <p className={`mt-1 line-clamp-2 text-xs sm:text-sm ${marca ? "text-white/75" : "text-muted-foreground"}`}>{category.description}</p>}
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold ${marca ? "bg-white/15 text-white" : "bg-primary/10 text-primary"}`}>{category.products.length} itens</span>
            </div>

            {category.products.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                {category.products.map(product => (
                  <article key={product.id} className="menu-card overflow-hidden rounded-2xl border border-border/70 bg-card text-card-foreground shadow-sm transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg">
                    <button type="button" onClick={() => onSelect(product)} className="block h-full w-full text-left">
                      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                        <SmartImage src={product.imageUrl} alt={product.name} className="menu-image h-full w-full object-cover transition-transform duration-300 hover:scale-105" />
                      </div>
                      <div className="p-3 sm:p-4">
                        <h4 className="line-clamp-2 min-h-10 font-display text-sm font-bold leading-snug sm:text-base">{product.name}</h4>
                        {product.description && <p className="mt-1.5 line-clamp-2 min-h-9 text-[11px] leading-4 text-muted-foreground sm:text-xs">{product.description}</p>}
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-primary sm:text-base">{money(product.priceCents)}</span>
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="h-4 w-4" /></span>
                        </div>
                      </div>
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">Nenhum produto disponível nesta categoria no momento.</p>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}
