import React,{useCallback,useEffect,useState} from "react";

const money=value=>(Number(value||0)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dateLabel=value=>{if(!value)return "—";const date=new Date(value);return Number.isNaN(date.getTime())?"—":date.toLocaleDateString("pt-BR")};

export default function OwnerReferralPanel({user,membership}){
 const restaurantId=membership.restaurantId;
 const [data,setData]=useState({reseller:null,referrals:[],commissions:[]});
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");

 const load=useCallback(async()=>{
  const token=await user.getIdToken();
  const response=await fetch("/api/create-restaurant?action=ownerReferral&restaurantId="+encodeURIComponent(restaurantId),{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(body.error||"Não foi possível carregar seu programa de indicação.");
  setData({reseller:body.reseller||null,referrals:Array.isArray(body.referrals)?body.referrals:[],commissions:Array.isArray(body.commissions)?body.commissions:[]});
 },[user,restaurantId]);

 useEffect(()=>{let live=true;setLoading(true);load().catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[load]);

 async function createCode(){
  setBusy(true);setError("");setMessage("");
  try{
   const token=await user.getIdToken();
   const response=await fetch("/api/create-restaurant",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action:"ownerReferral",operation:"create",restaurantId})});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(body.error||"Não foi possível gerar seu código.");
   await load();
   setMessage("Seu código de indicação está pronto para compartilhar.");
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }

 async function copyCode(){
  if(!data.reseller?.code)return;
  const text="Conheça o Dishy! Faça seu cadastro em https://dishy.com.br/cadastro e informe meu código de indicação "+data.reseller.code+" para vincular sua loja à minha indicação.";
  try{await navigator.clipboard.writeText(text);setMessage("Código e mensagem copiados.");}
  catch{window.prompt("Copie sua mensagem de indicação:",text);}
 }

 const commissions=data.commissions||[];
 const pending=commissions.filter(item=>item.status==="pending").reduce((sum,item)=>sum+Number(item.commissionCents||0),0);
 const paid=commissions.filter(item=>item.status==="paid").reduce((sum,item)=>sum+Number(item.commissionCents||0),0);
 const panel={background:"#fff",border:"1px solid #e3eaf2",borderRadius:16,padding:18,color:"#17243a"};
 const muted={color:"#64748b"};
 return <section className="panel big" style={{display:"grid",gap:18}}>
  <div className="moduleIntro"><div className="moduleIcon">↗</div><div><small>PROGRAMA DE INDICAÇÃO DISHY</small><h2>Indique e ganhe</h2><p>Como proprietário de uma loja Dishy, você pode indicar outros estabelecimentos e acompanhar suas comissões pelo próprio Admin.</p></div></div>
  {error&&<p role="alert" style={{color:"#b42318"}}>{error}</p>}
  {message&&<p role="status" style={{background:"#edf8f1",color:"#17643b",padding:11,borderRadius:9,margin:0}}>{message}</p>}
  {loading?<p>Carregando seus dados...</p>:!data.reseller?<div style={panel}><h3 style={{marginTop:0}}>Ative sua participação</h3><p style={muted}>Gere seu código exclusivo. Quando outro estabelecimento informar esse código no cadastro, ele ficará vinculado a você.</p><button type="button" disabled={busy} onClick={createCode} className="loginButton">{busy?"Gerando código...":"Gerar meu código de indicação"}</button></div>:<>
   <div style={{...panel,background:"#f7faff"}}>
    <small style={muted}>SEU CÓDIGO EXCLUSIVO</small>
    <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",marginTop:7}}><strong style={{fontSize:25,letterSpacing:1,color:"#2457a6"}}>{data.reseller.code}</strong><button type="button" onClick={copyCode} style={{border:"1px solid #cbd5e1",borderRadius:9,padding:"8px 12px",background:"#fff",fontWeight:700}}>Copiar e compartilhar</button></div>
    <p style={{...muted,fontSize:13,marginBottom:0}}>Você recebe 20% das 10 primeiras mensalidades de cada loja indicada, desde que cada pagamento seja confirmado até o vencimento.</p>
   </div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>
    <div style={panel}><small style={muted}>Lojas indicadas</small><h3 style={{margin:"7px 0 0"}}>{data.referrals.length}</h3></div>
    <div style={panel}><small style={muted}>Comissões pendentes</small><h3 style={{margin:"7px 0 0"}}>{money(pending)}</h3></div>
    <div style={panel}><small style={muted}>Comissões pagas</small><h3 style={{margin:"7px 0 0"}}>{money(paid)}</h3></div>
   </div>
   <div style={panel}><h3 style={{marginTop:0}}>Estabelecimentos indicados</h3>{!data.referrals.length?<p style={muted}>As lojas que utilizarem seu código aparecerão aqui.</p>:<div style={{display:"grid",gap:10}}>{data.referrals.map(item=><div key={item.id} style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",borderBottom:"1px solid #edf0f4",paddingBottom:9}}><strong>{item.name||"Estabelecimento"}</strong><small style={muted}>Cadastro: {dateLabel(item.createdAt)}</small></div>)}</div>}</div>
   <div style={panel}><h3 style={{marginTop:0}}>Histórico de comissões</h3>{!commissions.length?<p style={muted}>As comissões aparecerão após a confirmação de pagamentos elegíveis.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["Estabelecimento","Competência","Parcela","Mensalidade","Sua comissão","Situação"].map(label=><th key={label} style={{textAlign:"left",padding:8,borderBottom:"1px solid #e5eaf1"}}>{label}</th>)}</tr></thead><tbody>{commissions.map(item=><tr key={item.id}><td style={{padding:8,borderBottom:"1px solid #edf0f4"}}>{item.restaurantName||"Loja indicada"}</td><td style={{padding:8,borderBottom:"1px solid #edf0f4"}}>{item.periodKey||"—"}</td><td style={{padding:8,borderBottom:"1px solid #edf0f4"}}>{item.installmentNumber||"—"}/10</td><td style={{padding:8,borderBottom:"1px solid #edf0f4"}}>{money(item.paidPriceCents)}</td><td style={{padding:8,borderBottom:"1px solid #edf0f4",fontWeight:700}}>{money(item.commissionCents)}</td><td style={{padding:8,borderBottom:"1px solid #edf0f4"}}>{item.status==="paid"?"Paga":"Pendente de repasse"}</td></tr>)}</tbody></table></div>}</div>
   <p style={{...muted,fontSize:12,margin:0}}>O Master acompanha as indicações e registra os repasses. A comissão é gerada somente para mensalidades pagas em dia, até o limite de 10 por estabelecimento indicado.</p>
  </>}
 </section>;
}
