import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { FileDown, Printer } from "lucide-react";
import { useMemo, useState } from "react";

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export default function MenuPrint() {
  const catalog = trpc.admin.catalog.useQuery();
  const dashboard = trpc.admin.dashboard.useQuery();
  const settings = dashboard.data?.settings;
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [showImages, setShowImages] = useState(true);
  const categories = useMemo(() => {
    if (!catalog.data) return [];
    return catalog.data.categories
      .filter(category => category.active)
      .map(category => ({
        ...category,
        products: catalog.data.products.filter(product => product.categoryId === category.id && product.available && !product.archivedAt),
      }))
      .filter(category => category.products.length > 0);
  }, [catalog.data]);

  const print = () => window.print();

  return (
    <section className="mb-8 rounded-2xl border border-[#e0ceba] bg-[#fffaf4] p-5 shadow-[0_8px_24px_rgba(61,39,23,.05)]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-primary">Material para impressão</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#302119]">Cardápio físico</h2>
          <p className="mt-1 text-sm text-[#6f5a4c]">Monte uma versão limpa do cardápio para imprimir ou salvar em PDF.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={print} disabled={!categories.length || catalog.isLoading} className="h-10 rounded-xl border-[#d7c5af] bg-white text-[#613b2a]"><Printer className="mr-2 h-4 w-4" />Imprimir / Salvar em PDF</Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-[#eadccc] bg-white p-3 text-sm">
        <label className="flex items-center gap-2 font-medium"><span>Formato:</span><select value={orientation} onChange={event => setOrientation(event.target.value as "portrait" | "landscape")} className="h-9 rounded-lg border border-input bg-white px-2"><option value="portrait">A4 retrato</option><option value="landscape">A4 paisagem</option></select></label>
        <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={showImages} onChange={event => setShowImages(event.target.checked)} className="h-4 w-4 accent-primary" />Incluir fotos dos produtos</label>
        <span className="text-xs text-muted-foreground">{categories.reduce((total, category) => total + category.products.length, 0)} produtos disponíveis</span>
      </div>
      {catalog.isLoading ? <p className="mt-3 text-sm text-muted-foreground">Carregando cardápio…</p> : null}
      {catalog.error ? <p className="mt-3 text-sm text-red-700">{catalog.error.message}</p> : null}
      {!catalog.isLoading && !categories.length ? <p className="mt-3 text-sm text-muted-foreground">Cadastre categorias e produtos disponíveis para gerar o cardápio físico.</p> : null}

      <div className="menu-print-document" data-orientation={orientation}>
        <header className="menu-print-header">
          {settings?.logoUrl ? <img src={settings.logoUrl} alt="" className="menu-print-logo" /> : null}
          <h1>{settings?.storeName || "Cardápio"}</h1>
          {settings?.shortDescription ? <p>{settings.shortDescription}</p> : <p>Confira nossas opções</p>}
          {settings?.address || settings?.phone ? <p className="menu-print-contact">{[settings.address, settings.phone].filter(Boolean).join(" • ")}</p> : null}
        </header>
        {categories.map(category => (
          <section className="menu-print-category" key={category.id}>
            <h2>{category.name}</h2>
            {category.description ? <p className="menu-print-category-description">{category.description}</p> : null}
            <div className={showImages ? "menu-print-products with-images" : "menu-print-products"}>
              {category.products.map(product => (
                <article className="menu-print-product" key={product.id}>
                  {showImages && product.imageUrl ? <img src={product.imageUrl} alt="" /> : null}
                  <div className="menu-print-product-copy">
                    <div className="menu-print-product-line"><h3>{product.name}</h3><span />
                      <strong>{money(product.priceCents)}</strong></div>
                    {product.description ? <p>{product.description}</p> : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
        <footer className="menu-print-footer">Obrigado pela preferência!</footer>
      </div>
      <style>{`
        .menu-print-document { display:none; }
        @media print {
          @page { size: A4 ${orientation}; margin: 13mm; }
          body * { visibility:hidden !important; }
          .menu-print-document, .menu-print-document * { visibility:visible !important; }
          .menu-print-document { display:block !important; position:absolute; inset:0 auto auto 0; width:100%; color:#241d18; background:#fff; font-family:Arial,sans-serif; }
          .menu-print-header { text-align:center; border-bottom:2px solid #b85a35; padding:0 0 10mm; margin-bottom:8mm; }
          .menu-print-logo { display:block; max-width:38mm; max-height:24mm; object-fit:contain; margin:0 auto 4mm; }\n          .menu-print-header h1 { font-size:28pt; font-weight:800; margin:0; }
          .menu-print-header p { margin:3mm 0 0; color:#68594d; font-size:10pt; }\n          .menu-print-header .menu-print-contact { font-size:8pt; }
          .menu-print-category { margin:0 0 7mm; break-inside:avoid; }
          .menu-print-category h2 { color:#9d482c; font-size:17pt; border-bottom:1px solid #dfcabb; padding-bottom:2mm; margin:0 0 3mm; }
          .menu-print-category-description { margin:-1mm 0 3mm; color:#76675b; font-size:9pt; }
          .menu-print-products { display:grid; grid-template-columns:1fr 1fr; gap:3mm 7mm; }
          .menu-print-products.with-images { grid-template-columns:1fr; }
          .menu-print-product { display:flex; gap:3mm; align-items:center; min-width:0; break-inside:avoid; }
          .menu-print-product img { width:22mm; height:22mm; object-fit:cover; border-radius:2mm; flex:none; }
          .menu-print-product-copy { min-width:0; flex:1; }
          .menu-print-product-line { display:flex; align-items:baseline; gap:2mm; }
          .menu-print-product-line h3 { margin:0; font-size:10pt; font-weight:700; }
          .menu-print-product-line span { flex:1; border-bottom:1px dotted #b9a99b; }
          .menu-print-product-line strong { white-space:nowrap; font-size:10pt; color:#9d482c; }
          .menu-print-product-copy p { margin:1mm 0 0; font-size:8pt; line-height:1.35; color:#76675b; }
          .menu-print-footer { margin-top:8mm; padding-top:3mm; border-top:1px solid #dfcabb; text-align:center; color:#76675b; font-size:9pt; }
        }
      `}</style>
    </section>
  );
}
