import React,{useEffect,useState} from "react";

const money=c=>(Number(c||0)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const defaults={enabled:false,thresholdCents:10000,validityDays:30,prizes:[{id:"discount10",name:"10% de desconto",type:"percent",value:10,stock:100,weight:30,enabled:true},{id:"frete",name:"Frete grátis",type:"free_delivery",value:0,stock:30,weight:20,enabled:true},{id:"refri",name:"Refrigerante grátis",type:"product",value:0,productName:"Refrigerante",stock:20,weight:15,enabled:true},{id:"cashback",name:"Cashback de R$ 10",type:"cashback",value:1000,stock:30,weight:15,enabled:true},{id:"nop",name:"Não foi dessa vez! Faça mais um pedido e tente novamente.",type:"none",value:0,stock:0,weight:20,enabled:true}]};
export default function ScratchFidelityPage({user,membership}){
 const rid=membership.restaurantId;
 const [draft,setDraft]=useState(defaults),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 useEffect(()=>{let live=true;(async()=>{try{const token=await user.getIdToken(),r=await fetch("/api/create-restaurant?action=scratchFidelity&restaurantId="+encodeURIComponent(rid),{headers:{Authorization:"Bearer "+token},cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error||"Não foi possível carregar a campanha.");if(live&&d.campaign)setDraft({...defaults,...d.campaign,prizes:Array.isArray(d.campaign.prizes)?d.campaign.prizes:defaults.prizes})}catch(e){if(live)setError(e.message)}})();return()=>{live=false}},[rid,user]);
 const set=(key,value)=>setDraft(v=>({...v,[key]:value}));
 const updatePrize=(id,patch)=>setDraft(v=>({...v,prizes:v.prizes.map(p=>p.id===id?{...p,...patch}:p)}));
 const addPrize=()=>setDraft(v=>({...v,prizes:[...v.prizes,{id:"prize_"+Date.now(),name:"Novo prêmio",type:"discount",value:10,stock:10,weight:10,enabled:true}]}));
 async function save(){setBusy(true);setError("");setMessage("");try{const token=await user.getIdToken(),r=await fetch("/api/create-restaurant",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action:"scratchFidelity",restaurantId:rid,campaign:draft})}),d=await r.json();if(!r.ok)throw Error(d.error||"Não foi possível salvar.");setDraft({...defaults,...d.campaign});setMessage("Programa de fidelidade salvo com sucesso.")}catch(e){setError(e.message)}finally{setBusy(false)}}
 const panel={background:"#fff",border:"1px solid #e5e7eb",borderRadius:16,padding:18,marginBottom:16},field={display:"grid",gap:6,fontSize:13,fontWeight:700},input={padding:11,border:"1px solid #d0d5dd",borderRadius:9,width:"100%",boxSizing:"border-box"};
 return <section style={{maxWidth:1000,margin:"0 auto",padding:"8px 0 28px",color:"#17243a"}}>
  <div style={{...panel,background:"linear-gradient(120deg,#172b49,#284b75)",color:"#fff",border:0}}><small style={{letterSpacing:1,fontWeight:800}}>FIDELIZAÇÃO DE CLIENTES</small><h2 style={{margin:"8px 0"}}>Raspadinha Premiada</h2><p style={{margin:0,opacity:.9}}>O cliente acumula compras concluídas. Ao atingir o valor definido, recebe uma raspadinha com prêmio ou uma mensagem de nova tentativa.</p></div>
  <div style={panel}><label style={{display:"flex",alignItems:"center",gap:10,fontWeight:800}}><input type="checkbox" checked={draft.enabled===true} onChange={e=>set("enabled",e.target.checked)}/> Ativar campanha</label>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:14,marginTop:16}}>
    <label style={field}>Valor acumulado para ganhar 1 raspadinha (R$)<input style={input} type="number" min="1" step=".01" value={(Number(draft.thresholdCents||10000)/100).toFixed(2)} onChange={e=>set("thresholdCents",Math.max(100,Math.round(Number(e.target.value||0)*100)))}/></label>
    <label style={field}>Validade dos prêmios (dias)<input style={input} type="number" min="1" max="365" value={draft.validityDays||30} onChange={e=>set("validityDays",Math.min(365,Math.max(1,Number(e.target.value)||30)))}/></label>
   </div><p style={{fontSize:13,color:"#667085"}}>Exemplo: R$ 250 em compras concluídas = 2 raspadinhas e R$ 50 de saldo para a próxima.</p>
  </div>
  <div style={panel}><div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}><div><h3 style={{margin:"0 0 4px"}}>Prêmios e chances</h3><small style={{color:"#667085"}}>Configure a quantidade disponível e o peso de cada resultado. O peso define a chance proporcional.</small></div><button type="button" onClick={addPrize} style={{padding:"10px 14px",border:0,borderRadius:9,background:"#172b49",color:"#fff",fontWeight:800}}>+ Adicionar prêmio</button></div>
   {draft.prizes.map(p=><div key={p.id} style={{border:"1px solid #e5e7eb",borderRadius:12,padding:14,marginTop:12,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10,alignItems:"end"}}>
    <label style={field}>Nome do resultado<input style={input} value={p.name||""} onChange={e=>updatePrize(p.id,{name:e.target.value})}/></label>
    <label style={field}>Tipo<select style={input} value={p.type} onChange={e=>updatePrize(p.id,{type:e.target.value})}><option value="percent">Desconto %</option><option value="discount">Desconto em R$</option><option value="cashback">Cashback</option><option value="free_delivery">Frete grátis</option><option value="product">Produto grátis</option><option value="none">Não foi dessa vez</option></select></label>
    <label style={field}>Valor (% ou R$)<input style={input} type="number" min="0" step=".01" disabled={["none","free_delivery"].includes(p.type)} value={p.type==="percent"?p.value:(Number(p.value||0)/100).toFixed(2)} onChange={e=>updatePrize(p.id,{value:p.type==="percent"?Math.max(0,Number(e.target.value)):Math.max(0,Math.round(Number(e.target.value)*100))})}/></label>
    <label style={field}>Estoque<input style={input} type="number" min="0" value={p.stock??0} onChange={e=>updatePrize(p.id,{stock:Math.max(0,Number(e.target.value)||0)})}/></label>
    <label style={field}>Peso / chance<input style={input} type="number" min="0" value={p.weight??0} onChange={e=>updatePrize(p.id,{weight:Math.max(0,Number(e.target.value)||0)})}/></label>
    <label style={{...field,display:"flex",alignItems:"center",gap:8}}><input type="checkbox" checked={p.enabled!==false} onChange={e=>updatePrize(p.id,{enabled:e.target.checked})}/> Ativo</label>
    {p.type==="product"&&<label style={{...field,gridColumn:"1/-1"}}>Produto oferecido<input style={input} value={p.productName||""} onChange={e=>updatePrize(p.id,{productName:e.target.value})}/></label>}
    <button type="button" onClick={()=>setDraft(v=>({...v,prizes:v.prizes.filter(x=>x.id!==p.id)}))} style={{border:0,background:"#fff0f0",color:"#b42318",padding:10,borderRadius:8,fontWeight:700}}>Remover prêmio</button>
   </div>)}
   <p style={{fontSize:12,color:"#667085",marginTop:12}}>Os pesos são relativos: 30, 20 e 10 representam chances proporcionais entre os resultados elegíveis. Estoque zero impede a distribuição do prêmio.</p>
  </div>
  {error&&<p role="alert" style={{color:"#b42318"}}>{error}</p>}{message&&<p role="status" style={{color:"#087443"}}>{message}</p>}
  <button type="button" disabled={busy} onClick={save} style={{padding:"13px 22px",border:0,borderRadius:10,background:"#ff7900",color:"#171717",fontWeight:900,cursor:"pointer"}}>{busy?"Salvando...":"Salvar programa de fidelidade"}</button>
 </section>
}
