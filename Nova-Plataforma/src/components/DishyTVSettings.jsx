import React,{useEffect,useState} from "react";
import {doc,getDoc,setDoc,serverTimestamp} from "firebase/firestore";
import {db} from "../lib/firebase";
import {Monitor,Save,Tv,Smartphone,Info,CheckCircle2} from "lucide-react";
import "../dishy-tv.css";

const DEFAULTS={enabled:false,orientation:"landscape",showOffers:true,showMenu:true,showWeather:true,showFootball:true,gcText:"Confira nossas ofertas especiais!",menuSpeed:30,offerDuration:10,callReady:true,callUntilDelivered:true,callPickup:true,callTable:true};
export default function DishyTVSettings({user,membership,brand}){
 const [config,setConfig]=useState(DEFAULTS),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const restaurantId=membership.restaurantId;
 useEffect(()=>{let live=true;(async()=>{try{const snap=await getDoc(doc(db,"restaurants",restaurantId,"settings","dishyTV"));if(live&&snap.exists())setConfig(v=>({...v,...snap.data()}));}catch(e){if(live)setMessage("Não foi possível carregar as configurações. Verifique o acesso.");}finally{if(live)setLoading(false)}})();return()=>{live=false}},[restaurantId]);
 const change=(key,value)=>setConfig(v=>({...v,[key]:value}));
 async function save(e){e.preventDefault();setSaving(true);setMessage("");try{await setDoc(doc(db,"restaurants",restaurantId,"settings","dishyTV"),{...config,restaurantId,updatedAt:serverTimestamp(),updatedBy:user.uid},{merge:true});setMessage("Configurações do Dishy TV salvas.");}catch(err){setMessage("Não foi possível salvar. Confira as permissões do estabelecimento.");}finally{setSaving(false)}}
 const name=membership.restaurantName||membership.name||brand?.name||"Seu estabelecimento";
 const displayKey=config.displayKey||"";
 const displayUrl=brand?.slug&&displayKey?window.location.origin+"/?dishy_tv="+encodeURIComponent(brand.slug)+"&chave="+encodeURIComponent(displayKey):"";
 function createDisplayKey(){const bytes=new Uint8Array(32);window.crypto.getRandomValues(bytes);change("displayKey",Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join(""));}
 return <div className="dishyTvSettings">
  <div className="dishyTvIntro"><div className="dishyTvIcon"><Monitor size={27}/></div><div><h2>Dishy TV</h2><p>Painel de chamadas, ofertas e cardápio digital para a TV do estabelecimento.</p></div></div>
  <form onSubmit={save}>
   <section className="dishyTvCard"><div className="dishyTvSectionTitle"><Tv/><div><h3>Formato da tela</h3><p>Escolha a orientação que combina com sua televisão ou monitor.</p></div></div>
    <div className="dishyTvOrientations">
     <button type="button" className={config.orientation==="landscape"?"selected":""} onClick={()=>change("orientation","landscape")}><span className="tvLandscape">16:9</span><b>Paisagem</b><small>TV horizontal</small></button>
     <button type="button" className={config.orientation==="portrait"?"selected":""} onClick={()=>change("orientation","portrait")}><span className="tvPortrait">9:16</span><b>Retrato</b><small>Tela vertical</small></button>
    </div>
   </section>
   <section className="dishyTvCard"><div className="dishyTvSectionTitle"><Monitor/><div><h3>Conteúdo da programação</h3><p>O centro da tela será dedicado às ofertas e ao cardápio.</p></div></div>
    {[[ "showOffers","Ofertas e promoções","Destaque central para campanhas e produtos."],["showMenu","Cardápio em movimento","Produtos, fotos e preços passando na tela."],["showWeather","Clima e temperatura","Exibe ou oculta o alerta meteorológico, a temperatura atual e a previsão do tempo na TV."],["showFootball","Futebol","Exibe ou oculta o painel de jogos. Quando ativado, alterna entre ontem, hoje e amanhã automaticamente."]].map(([key,label,desc])=><label className="dishyTvToggle" key={key}><span><b>{label}</b><small>{desc}</small></span><input type="checkbox" checked={!!config[key]} onChange={e=>change(key,e.target.checked)}/></label>)}
    <label className="dishyTvField">Velocidade de passagem do cardápio<select value={config.menuSpeed} onChange={e=>change("menuSpeed",Number(e.target.value))}><option value="15">Lenta</option><option value="30">Normal</option><option value="45">Rápida</option></select></label>
    <label className="dishyTvField">Tempo de cada oferta<select value={config.offerDuration} onChange={e=>change("offerDuration",Number(e.target.value))}><option value="6">6 segundos</option><option value="10">10 segundos</option><option value="15">15 segundos</option><option value="20">20 segundos</option></select></label>
   </section>
   <section className="dishyTvCard"><div className="dishyTvSectionTitle"><Info/><div><h3>Faixa inferior (GC)</h3><p>Mensagem contínua na parte de baixo da tela.</p></div></div><label className="dishyTvField">Texto do GC<input maxLength="160" value={config.gcText||""} onChange={e=>change("gcText",e.target.value)} placeholder="Digite uma oferta ou aviso para seus clientes"/></label></section>
   <section className="dishyTvCard"><div className="dishyTvSectionTitle"><Smartphone/><div><h3>Chamada de pedidos</h3><p>O pedido pronto fica em destaque até ser marcado como entregue.</p></div></div>
    <div className="dishyTvCallPreview"><small>PEDIDO PRONTO</small><strong>125</strong><b>JOÃO</b><span>AGUARDANDO RETIRADA</span></div>
    <label className="dishyTvToggle"><span><b>Chamar pedidos prontos</b><small>Exibe número do pedido e nome do cliente.</small></span><input type="checkbox" checked={!!config.callReady} onChange={e=>change("callReady",e.target.checked)}/></label>
    <label className="dishyTvToggle"><span><b>Manter na tela até entregar</b><small>A chamada não desaparece sozinha.</small></span><input type="checkbox" checked={!!config.callUntilDelivered} onChange={e=>change("callUntilDelivered",e.target.checked)}/></label>
    <div className="dishyTvRules"><b>Regras de chamada</b><p>Somente pedidos com status Pronto, para retirada ou mesa/comanda. Pedidos de entrega não serão anunciados.</p></div>
   </section>
   <section className="dishyTvCard dishyTvActivation"><div><h3>Ativação do Dishy TV</h3><p>A liberação do recurso para cada estabelecimento é controlada pelo painel Master.</p></div><span className={config.enabled?"dishyTvPending dishyTvEnabled":"dishyTvPending"}>{config.enabled?"Liberado pelo Master":"Aguardando liberação Master"}</span>{!displayKey&&<button type="button" className="dishyTvSave" onClick={createDisplayKey}>Gerar link seguro da TV</button>}{displayUrl&&<div className="dishyTvField"><b>Link para abrir na televisão</b><input readOnly value={displayUrl}/><button type="button" onClick={()=>navigator.clipboard?.writeText(displayUrl)}>Copiar link da TV</button><small>Abra este endereço no navegador da Smart TV. Não compartilhe o link publicamente.</small></div>}{config.enabled&&displayUrl&&<a href={displayUrl} target="_blank" rel="noreferrer">Abrir tela Dishy TV</a>}</section>
   {message&&<div className="dishyTvMessage">{message}</div>}
   <button className="dishyTvSave" type="submit" disabled={loading||saving}><Save size={18}/>{saving?"Salvando...":"Salvar configurações"}</button>
  </form>
 </div>;
}
