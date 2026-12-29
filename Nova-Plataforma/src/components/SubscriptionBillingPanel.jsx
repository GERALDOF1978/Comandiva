import React,{useEffect,useState} from "react";

const statuses={pending:"Aguardando pagamento",creating:"Preparando cobrança",error:"Falha ao gerar cobrança",overdue:"Vencida",paid:"Paga",no_charge:"Sem cobrança — faixa gratuita"};
const money=value=>((Number(value)||0)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const monthLabel=value=>{if(!/^\d{4}-\d{2}$/.test(String(value||"")))return value||"—";const [year,month]=value.split("-").map(Number);return new Date(year,month-1,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"})};
export default function SubscriptionBillingPanel({user,membership}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const restaurantId=membership.restaurantId;
 async function refresh(){try{const token=await user.getIdToken(),r=await fetch("/api/subscription-contract?action=revenueBillingStatus&restaurantId="+encodeURIComponent(restaurantId),{headers:{Authorization:"Bearer "+token},cache:"no-store"}),body=await r.json().catch(()=>({}));if(!r.ok)throw Error(body.error==="owner_access_denied"?"Somente o proprietário pode consultar as cobranças.":"Não foi possível consultar as mensalidades.");setData(body);setError("")}catch(e){setError(e.message)}finally{setLoading(false)}}
 useEffect(()=>{refresh();const timer=setInterval(refresh,60000);return()=>clearInterval(timer)},[user.uid,restaurantId]);
 const restriction=data?.billingRestriction;
 return <section style={{marginTop:22}} aria-label="Mensalidades e pagamentos">
  <h3>Faturamento e mensalidades</h3>
  <p style={{color:"#aebacb"}}>A mensalidade é calculada automaticamente pelo faturamento bruto confirmado do mês anterior. A fatura vence em até 5 dias e pode ser paga por Pix ou cartão pela InfinitePay.</p>
  {loading?<p>Consultando faturamento...</p>:data&&<>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:10,marginBottom:14}}>
    <article style={{border:"1px solid #42516a",borderRadius:12,padding:13}}><small>Faturamento deste mês</small><h3 style={{margin:"6px 0"}}>{money(data.grossCents)}</h3><small>{data.monthKey||""}</small></article>
    <article style={{border:"1px solid #42516a",borderRadius:12,padding:13}}><small>Faixa calculada</small><h3 style={{margin:"6px 0"}}>{data.tier?.name||"—"}</h3><small>{data.tier?.label||""}</small></article>
    <article style={{border:"1px solid #42516a",borderRadius:12,padding:13}}><small>Mensalidade estimada</small><h3 style={{margin:"6px 0"}}>{money(data.tier?.priceCents)}</h3><small>Conforme as vendas confirmadas</small></article>
   </div>
   {restriction?.type==="free_tier_cap"&&<p role="status" style={{padding:12,borderRadius:10,background:"#4a2d22",color:"#ffe1c3"}}>Existe uma mensalidade pendente. {restriction.effectiveMonth&&"A partir de "+monthLabel(restriction.effectiveMonth)+", novos pedidos ficam limitados ao faturamento de R$ 2.000 no mês. "}A conta, o painel e o cardápio continuam acessíveis. Regularize a fatura para retirar o limite. {restriction.limitReachedMonth===data.monthKey?"O limite foi atingido e novos pedidos estão pausados; o responsável foi notificado.":""}</p>}
   {!data.enabled&&<p role="status" style={{padding:12,borderRadius:10,background:"#3b3428",color:"#f6dfb6"}}>A cobrança automática está aguardando a validação final da configuração comercial da InfinitePay.</p>}
   <h4 style={{margin:"18px 0 8px"}}>Faturas</h4>
   {!data.invoices?.length?<p>{data.tier?.priceCents===0?"Neste mês, seu estabelecimento está na faixa gratuita. Nenhuma mensalidade será cobrada.":"Nenhuma fatura foi emitida ainda."}</p>:<div style={{display:"grid",gap:10}}>
    {data.invoices.map(invoice=><article key={invoice.id} style={{border:"1px solid #42516a",borderRadius:12,padding:14,display:"flex",gap:12,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"}}>
     <div><strong>{invoice.planName||"Dishy"} · {money(invoice.priceCents)}</strong><p style={{margin:"4px 0",fontSize:13}}>{monthLabel(invoice.periodKey)} · {statuses[invoice.status]||invoice.status}</p><small>Faturamento apurado: {money(invoice.grossCents)} · Vencimento: {invoice.dueAtMs?new Date(invoice.dueAtMs).toLocaleDateString("pt-BR"):"—"}</small>{invoice.paidAt&&<small style={{display:"block"}}>Pagamento confirmado: {new Date(invoice.paidAt).toLocaleDateString("pt-BR")}</small>}</div>
     {["pending","overdue"].includes(invoice.status)&&invoice.checkoutUrl&&<a href={invoice.checkoutUrl} target="_blank" rel="noreferrer" style={{background:"#ff8200",color:"#1b1b1b",fontWeight:800,padding:"11px 14px",borderRadius:9,textDecoration:"none"}}>Pagar fatura</a>}
    </article>)}
   </div>}
  </>}
  {error&&<p role="alert" style={{color:"#fbb"}}>{error}</p>}
  <button type="button" onClick={refresh} style={{marginTop:12,padding:"9px 13px",border:"1px solid #51627b",borderRadius:8,background:"transparent",color:"inherit",cursor:"pointer"}}>Atualizar situação</button>
 </section>;
}
