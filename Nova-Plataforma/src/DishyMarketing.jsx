import React, { useEffect } from "react";
import { ArrowRight, Check, ChefHat, CreditCard, MapPin, Menu as MenuIcon, QrCode, ShieldCheck, Smartphone, Store, Truck, Utensils, Wallet, X, Tv, Users, Landmark } from "lucide-react";
import "./dishy-marketing.css";
import "./dishy-mascot-theme.css";
import DishyGallery from "./DishyGallery.jsx";

const SIGNUP_PATH = "/cadastro-anuncio";
const BENEFITS = [
  { Icon: QrCode, name: "Cardápio digital e QR Code", description: "Seu cardápio com a identidade da sua loja, pronto para compartilhar e receber pedidos." },
  { Icon: Wallet, name: "PIX integrado", description: "Pagamento associado ao pedido, com confirmação conforme a integração configurada." },
  { Icon: CreditCard, name: "Celular como maquininha", description: "Recebimento por aproximação NFC em aparelhos compatíveis e com a integração habilitada." },
  { Icon: Utensils, name: "Conta fechada na mesa", description: "O cliente consulta, fecha e paga a própria conta, direto do celular, sem precisar esperar o atendente." },
  { Icon: Truck, name: "Delivery, retirada e salão", description: "Cada estabelecimento ativa somente as modalidades de atendimento que utiliza." },
  { Icon: ChefHat, name: "Pedidos e cozinha conectados", description: "Organize o caminho do pedido até a entrega com PDV, comandas e status atualizados." },
];

function preserveCampaign() {
  const params = new URLSearchParams(window.location.search);
  try {
    const saved = JSON.parse(sessionStorage.getItem("dishy-campaign") || "{}");
    const next = { ...saved, origem: "anuncio" };
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"].forEach(key => {
      if (params.has(key)) next[key] = params.get(key);
    });
    sessionStorage.setItem("dishy-campaign", JSON.stringify(next));
    params.set("origem", "anuncio");
    return SIGNUP_PATH + "?" + params.toString();
  } catch { return SIGNUP_PATH + "?origem=anuncio"; }
}

function Logo({ dark = false }) {
  return <a className="dm-brand" href="/" aria-label="Dishy — site inicial">
    <img src="/dishy-logo-oficial.png" alt="Dishy" className={dark ? "dm-logo dm-logo-dark" : "dm-logo"} />
  </a>;
}

export default function DishyAdsLanding() {
  const signupUrl = preserveCampaign();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Dishy | Sistema para restaurantes, pagamentos e TV de pedidos";
    const meta = document.querySelector('meta[name="description"]');
    const oldDescription = meta?.getAttribute("content");
    if (meta) meta.setAttribute("content", "Dishy: cardápio digital, pedidos, Dishy TV, pagamentos por Pix e cartões, integrações InfinitePay e Mercado Pago e programa de revendedores.");
    return () => {
      document.title = previousTitle;
      if (meta && oldDescription !== null && oldDescription !== undefined) meta.setAttribute("content", oldDescription);
    };
  }, []);
  return <div className="dm-page">
    <header className="dm-header">
      <div className="dm-container dm-header-inner">
        <Logo />
        <span className="dm-local-label"><MapPin size={15}/> Criado em Rio Claro • SP</span>
        <a href={signupUrl} className="dm-header-cta">Começar grátis <ArrowRight size={17}/></a>
      </div>
    </header>
    <main>
      <section className="dm-hero">
        <div className="dm-hero-glow" aria-hidden="true"/>
        <div className="dm-container dm-hero-grid">
          <div className="dm-hero-copy">
            <span className="dm-eyebrow"><span className="dm-dot"/> LANÇAMENTO EM RIO CLARO E REGIÃO</span>
            <h1>O sistema completo para seu <em>restaurante, bar ou delivery.</em></h1>
            <p>Cardápio digital, pedidos online, PIX integrado, pagamento por aproximação no celular e clientes fechando a própria conta na mesa. Tudo conectado no Dishy.</p>
            <div className="dm-chips"><span><Check size={16}/> Plano grátis até R$ 2.000/mês</span><span><Check size={16}/> Sem comissão por pedido</span><span><Check size={16}/> Atendimento no seu ritmo</span></div>
            <a className="dm-cta" href={signupUrl}>Criar minha conta grátis <ArrowRight size={20}/></a>
            <small className="dm-hero-fine">O valor mensal acompanha o faturamento bruto. Tarifas de serviços financeiros, quando aplicáveis, dependem do provedor.</small>
          </div>
          <div className="dm-stage" aria-label="Arte publicitária com cardápio digital e alimentos"><img className="dm-official-mascot" src="/marketing/mascote-dishy-oficial.webp" alt="Mascote oficial do Dishy apresentando o sistema" width="290" height="440" decoding="async" fetchPriority="high"/><span className="dm-mascot-caption">Seu parceiro digital para vender e organizar pedidos</span>
            <div className="dm-stage-shape" aria-hidden="true"/>
            <div className="dm-phone"><div className="dm-phone-screen"><div className="dm-phone-brand"><img src="/dishy-logo-oficial.png" alt="Dishy"/><span>Cardápio digital</span></div><div className="dm-food-art">🍔</div><div className="dm-phone-title">Seu pedido, do seu jeito</div><div className="dm-phone-row"><span>🍕 Pizza personalizada</span><b>›</b></div><div className="dm-phone-row"><span>🥗 Marmitas e pratos</span><b>›</b></div><div className="dm-phone-row"><span>🥤 Bebidas e adicionais</span><b>›</b></div><div className="dm-phone-pay">Finalizar pedido</div></div></div>
            <div className="dm-floating dm-floating-pix"><Wallet size={21}/><span><strong>PIX integrado</strong><small>Pagamento no pedido</small></span></div>
            <div className="dm-floating dm-floating-table"><Utensils size={21}/><span><strong>Conta da mesa</strong><small>Feche e pague pelo celular</small></span></div>
            <span className="dm-mock-note">Prévia ilustrativa</span>
          </div>
        </div>
      </section>
      <div className="dm-strip"><div className="dm-container"><span><QrCode/> Cardápio e QR Code</span><span><CreditCard/> NFC por aproximação</span><span><Wallet/> PIX integrado</span><span><Utensils/> Mesa e comanda</span></div></div>
      <section className="dm-section dm-container" id="vantagens"><div className="dm-heading"><span className="dm-section-kicker">UM SISTEMA, MUITAS POSSIBILIDADES</span><h2>Tudo que seu restaurante precisa, em cartões fáceis de conhecer.</h2><p>Escolha o que seu restaurante precisa. O Dishy conecta atendimento, pagamentos e gestão sem obrigar sua equipe a usar todos os módulos.</p></div><div className="dm-benefit-grid">{BENEFITS.map(({Icon,name,description})=><article className="dm-benefit" key={name}><span className="dm-benefit-icon"><Icon size={39} strokeWidth={2.2}/></span><h3>{name}</h3><p>{description}</p></article>)}</div></section>
      <DishyGallery variant="ads"/>
      <section className="dm-showcase" id="pagamentos"><div className="dm-container dm-showcase-grid"><div className="dm-pay-preview"><div className="dm-pay-card"><span>CONTA DA MESA</span><strong>Seu cliente tem autonomia</strong><p>Consulte os itens, feche a conta e pague pelo celular.</p><div className="dm-pay-line"><span>Mesa 07</span><strong>Conta aberta</strong></div><div className="dm-pay-line"><span>Pagamento</span><strong>PIX integrado</strong></div><div className="dm-pay-done"><ShieldCheck/> Fechar conta com segurança</div></div><span className="dm-nfc-corner"><Smartphone size={17}/> NFC validado</span></div><div className="dm-showcase-copy"><span className="dm-section-kicker">MAIS CONVENIÊNCIA</span><h2>O cliente pode pagar sem precisar chamar ninguém.</h2><p>Na mesa, o cliente acompanha o consumo e pode fechar sua própria conta. No atendimento presencial, o celular compatível também pode funcionar como maquininha NFC.</p><p>Para o dono, o PIX fica integrado ao pedido e às confirmações de pagamento, conforme o provedor configurado.</p><a href={signupUrl} className="dm-secondary-cta">Quero conhecer na minha loja <ArrowRight size={18}/></a></div></div></section>
      <section className="dm-section dm-container dm-tv-section" id="dishy-tv"><div className="dm-heading"><span className="dm-section-kicker">SUA LOJA EM TEMPO REAL</span><h2>Dishy TV: os pedidos aparecem na tela da equipe.</h2><p>Use uma TV ou monitor para acompanhar a chamada dos pedidos e deixar a operação mais organizada.</p></div><div className="dm-info-grid"><article className="dm-info-card"><span className="dm-info-icon"><Tv size={30}/></span><h3>Painel para TV</h3><p>Exiba o número do pedido e o nome do cliente em uma tela de fácil visualização.</p></article><article className="dm-info-card"><span className="dm-info-icon"><Utensils size={30}/></span><h3>Status do pedido</h3><p>Destaque os pedidos prontos e facilite a comunicação entre cozinha, balcão e atendimento.</p></article><article className="dm-info-card"><span className="dm-info-icon"><Smartphone size={30}/></span><h3>Mais organização</h3><p>Reduza a necessidade de chamar cada cliente individualmente e mantenha a equipe informada.</p></article></div></section>
      <section className="dm-section dm-container dm-payment-section" id="formas-de-pagamento"><div className="dm-heading"><span className="dm-section-kicker">PAGAMENTOS INTEGRADOS</span><h2>Pix, débito e crédito: escolha como receber.</h2><p>O Dishy conecta os pagamentos online aos provedores integrados, para que o pedido e a confirmação fiquem organizados na plataforma.</p></div><div className="dm-payment-grid"><article className="dm-payment-card"><span className="dm-info-icon"><Wallet size={29}/></span><h3>Pix online com taxa de 0%</h3><p>O Dishy não cobra taxa própria sobre a transação Pix online. O valor do pedido vai para o recebimento configurado pelo estabelecimento.</p></article><article className="dm-payment-card"><span className="dm-info-icon"><CreditCard size={29}/></span><h3>Cartões de débito e crédito</h3><p>Ofereça pagamento com cartão no fluxo online, conforme a configuração e as condições do provedor escolhido.</p></article><article className="dm-payment-card"><span className="dm-info-icon"><Landmark size={29}/></span><h3>InfinitePay e Mercado Pago</h3><p>A plataforma utiliza integrações com InfinitePay e Mercado Pago para processar pagamentos. Cada provedor possui suas próprias regras e condições para cartão.</p></article></div><p className="dm-payment-note">A taxa de 0% refere-se à cobrança do Dishy sobre o Pix online. Tarifas eventualmente cobradas pelo provedor em outros meios de pagamento seguem as condições do próprio provedor.</p></section>
      <section className="dm-section dm-container dm-reseller-section" id="revendedores"><div className="dm-reseller-panel"><div className="dm-reseller-copy"><span className="dm-section-kicker">PROGRAMA DE REVENDEDORES</span><h2>Indique estabelecimentos e ganhe comissão.</h2><p>O revendedor recebe um código exclusivo. Quando o lojista usa esse código ao se cadastrar ou contratar o Dishy, a indicação fica vinculada ao revendedor.</p><ul><li><Check size={17}/> Comissão de 20% sobre cada mensalidade elegível.</li><li><Check size={17}/> Válida para as 10 primeiras mensalidades pagas em dia.</li><li><Check size={17}/> Acompanhe indicações e comissões pelo programa.</li></ul><a href={signupUrl} className="dm-secondary-cta">Quero ser revendedor <ArrowRight size={18}/></a></div><div className="dm-reseller-visual"><span className="dm-reseller-big">20%</span><strong>de comissão</strong><small>nas 10 primeiras mensalidades pagas em dia de cada loja indicada</small><Users size={42}/></div></div></section>
      <section className="dm-section dm-container"><div className="dm-heading"><span className="dm-section-kicker">FEITO PERTO DE VOCÊ</span><h2>O Dishy nasceu em Rio Claro, São Paulo.</h2><p>Estamos começando a apresentar a plataforma aos restaurantes de Rio Claro e região. Uma tecnologia criada aqui, para atender quem conhece de perto a rotina de um negócio de alimentação.</p></div><div className="dm-local-banner"><div><MapPin size={28}/><h3>Rio Claro é nosso ponto de partida.</h3><p>Restaurantes, pizzarias, lanchonetes, marmitarias, açaí e muito mais. Queremos ouvir os estabelecimentos da região e evoluir com quem usa o Dishy no dia a dia.</p></div><a href={signupUrl} className="dm-cta dm-local-cta">Participar do lançamento <ArrowRight size={17}/></a></div></section>
      <section className="dm-section dm-steps-section"><div className="dm-container"><div className="dm-heading"><span className="dm-section-kicker">COMECE SEM COMPLICAÇÃO</span><h2>Três passos para começar.</h2></div><div className="dm-steps"><article><b>01</b><h3>Crie sua conta</h3><p>Faça o cadastro com seu e-mail ou Google.</p></article><article><b>02</b><h3>Configure sua loja</h3><p>Escolha modalidades, produtos, identidade visual e meios de pagamento.</p></article><article><b>03</b><h3>Divulgue seu cardápio</h3><p>Compartilhe o link ou QR Code e comece a receber pedidos.</p></article></div></div></section>
      <section className="dm-final"><div className="dm-container"><span className="dm-section-kicker">PLANOS DISHY</span><h2>Comece gratuitamente e pague conforme seu faturamento.</h2><p>Até R$ 2.000 de faturamento bruto mensal, o plano é grátis. Acima disso, há opções mensais de R$ 59,90, R$ 89,00 e R$ 159,00, conforme a faixa de faturamento.</p><a href={signupUrl} className="dm-cta">Conhecer os planos <ArrowRight size={19}/></a><small>Sem comissão do Dishy sobre cada pedido. Tarifas de terceiros podem se aplicar.</small></div></section>
    </main>
    <footer className="dm-footer"><div className="dm-container"><Logo/><span>Desenvolvido em Rio Claro, SP • <a href="https://dishy.com.br">dishy.com.br</a></span><a href="/">Conhecer o site completo</a></div></footer>
    <a href={signupUrl} className="dm-mobile-cta">Começar grátis <ArrowRight size={18}/></a>
  </div>;
}