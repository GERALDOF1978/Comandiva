import { Link } from "wouter";
import { track } from "@/lib/track";
import { COMMERCIAL_PAGE_META } from "@shared/commercialPageMeta";
import { usePageMeta } from "@/lib/usePageMeta";
import { ComercialHeader } from "./ComercialHeader";
import { ComercialFooter } from "./ComercialFooter";

const FEATURES = [
  { title: "Cardápio digital", description: "Organize categorias, fotos, descrições e preços em um cardápio com a identidade do seu restaurante." },
  { title: "Pedidos e delivery", description: "Receba os pedidos diretamente no seu sistema e acompanhe cada etapa da operação." },
  { title: "Mesas e QR Code", description: "Permita que o cliente consulte o cardápio e faça pedidos pela própria mesa." },
  { title: "Painel da cozinha", description: "Visualize a fila de pedidos e acompanhe o andamento da produção." },
  { title: "Relatórios", description: "Consulte informações da operação para acompanhar o movimento do restaurante." },
  { title: "Promoções e eventos", description: "Divulgue ofertas, combos e eventos no seu próprio cardápio." },
];

const STEPS = [
  { number: "01", title: "Escolha seu plano", description: "Veja os recursos de cada opção e escolha a que combina com sua operação." },
  { number: "02", title: "Cadastre seu restaurante", description: "Informe os dados do negócio para iniciar a configuração." },
  { number: "03", title: "Comece a usar", description: "Nossa equipe organiza seu cardápio e a configuração inicial. O teste grátis começa quando estiver tudo pronto." },
];

const FAQ = [
  { question: "Preciso saber mexer em sistema?", answer: "Não. Nossa equipe ajuda na configuração inicial e oferece treinamento para você começar a usar." },
  { question: "Quando começa o teste grátis?", answer: "O teste de 7 dias começa depois que a configuração do restaurante estiver pronta. A preparação pode levar até 10 dias úteis." },
  { question: "Preciso informar cartão para testar?", answer: "Não. O teste grátis é oferecido sem cartão de crédito." },
  { question: "Posso cancelar ou trocar de plano?", answer: "Sim. Você pode trocar de plano ou cancelar pelo painel, sem fidelidade." },
];

const CTA = "inline-flex min-h-12 items-center justify-center rounded-xl bg-gradient-to-r from-[#008cfe] to-[#6146fd] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-[#6146fd]/20 transition hover:-translate-y-0.5 hover:brightness-110";

export default function Home() {
  usePageMeta({ ...COMMERCIAL_PAGE_META["/comercial"], path: "/comercial" });

  return (
    <div className="comercial-dark min-h-screen bg-paper text-ink">
      <ComercialHeader />
      <main id="main-content" tabIndex={-1}>
        <section className="relative overflow-hidden border-b border-border">
          <div className="pointer-events-none absolute inset-0 -z-10" style={{ background: "radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--accent) 24%, transparent), transparent 65%)" }} />
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-14 sm:py-20 lg:grid-cols-2 lg:py-24">
            <div>
              <span className="inline-flex rounded-full border border-border bg-paper-raised px-3 py-1.5 text-xs font-semibold text-accent-text">Sistema para restaurantes</span>
              <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Seu restaurante mais organizado. Suas vendas no seu próprio canal.</h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-ink-soft sm:text-lg">Cardápio digital, pedidos, delivery, mesas e gestão em um só sistema, com a identidade do seu negócio e sem comissão por pedido.</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/comercial/planos" className={CTA} onClick={() => track("cta_click")}>Conhecer planos</Link>
                <a href="#como-funciona" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-paper-raised px-6 py-3 text-sm font-semibold text-ink transition hover:bg-paper">Como funciona</a>
              </div>
              <p className="mt-5 text-sm text-ink-soft">7 dias de teste grátis após a configuração. Sem cartão de crédito e sem fidelidade.</p>
            </div>
            <div className="overflow-hidden rounded-2xl border border-border bg-paper-raised shadow-2xl">
              <img src="/assets/hero/hero-banner-1200.jpg" alt="Visão do sistema Comandiva para gestão de restaurante" width={1200} height={675} fetchPriority="high" className="h-auto w-full" />
            </div>
          </div>
        </section>

        <section id="recursos" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-16 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-accent-text">Tudo conectado</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">O essencial da operação em um só lugar</h2>
            <p className="mt-4 leading-7 text-ink-soft">Do primeiro contato do cliente até o acompanhamento do pedido, tenha ferramentas para organizar a rotina do seu negócio.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <article key={feature.title} className="rounded-2xl border border-border bg-paper-raised p-6">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-sm font-bold text-accent-text">{String(index + 1).padStart(2, "0")}</span>
                <h3 className="mt-4 font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-soft">{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-border bg-paper-raised/50">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 sm:py-20 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-border bg-paper">
              <img src="/assets/demo/pedidos.jpg" alt="Painel de pedidos do restaurante" width={1366} height={577} loading="lazy" className="h-auto w-full" />
            </div>
            <div>
              <p className="text-sm font-semibold text-accent-text">Veja na prática</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Acompanhe os pedidos sem complicar a rotina</h2>
              <p className="mt-4 leading-7 text-ink-soft">Visualize os pedidos em andamento, organize a produção e acompanhe a operação pelo painel.</p>
              <Link href="/comercial/planos" className={CTA + " mt-7"} onClick={() => track("cta_click")}>Ver planos e recursos</Link>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-accent-text">Comece com tranquilidade</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Como funciona</h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map(step => (
              <article key={step.number} className="rounded-2xl border border-border bg-paper-raised p-6">
                <span className="text-3xl font-bold text-accent-text">{step.number}</span>
                <h3 className="mt-4 font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-soft">{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-6 mb-16 rounded-3xl border border-border bg-paper-raised px-6 py-12 text-center sm:mx-auto sm:max-w-6xl sm:px-12 sm:py-16">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Conheça o plano ideal para seu restaurante</h2>
          <p className="mx-auto mt-4 max-w-2xl leading-7 text-ink-soft">Compare os recursos, escolha sua opção e comece a organizar sua operação com o Comandiva.</p>
          <Link href="/comercial/planos" className={CTA + " mt-7"} onClick={() => track("cta_click")}>Comparar planos</Link>
          <p className="mt-4 text-xs text-ink-soft">Teste grátis por 7 dias após a configuração. Sem fidelidade.</p>
        </section>

        <section className="mx-auto max-w-3xl px-6 pb-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">Dúvidas frequentes</h2>
          <div className="mt-8 divide-y divide-border rounded-2xl border border-border bg-paper-raised px-6">
            {FAQ.map(item => (
              <details key={item.question} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {item.question}
                  <span className="text-accent-text transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-6 text-ink-soft">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <ComercialFooter />
    </div>
  );
}
