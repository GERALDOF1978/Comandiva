import React,{useEffect,useMemo,useState} from "react";
import "../dishy-tv-display.css";
export default function DishyTVDisplay({slug,keyValue}){
 const[data,setData]=useState(null),[error,setError]=useState(""),[index,setIndex]=useState(0),[clock,setClock]=useState(new Date()),[weather,setWeather]=useState("");
 useEffect(()=>{let live=true;const load=async()=>{try{const r=await fetch("/api/create-restaurant?action=display&slug="+encodeURIComponent(slug)+"&key="+encodeURIComponent(keyValue),{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"display_error");if(live){setData(d);setError("")}}catch(e){if(live)setError(e.message==="display_not_enabled"?"Dishy TV ainda não foi liberado pelo painel Master.":"Não foi possível carregar a programação.")}};load();const poll=setInterval(load,5000),tick=setInterval(()=>setClock(new Date()),1000);return()=>{live=false;clearInterval(poll);clearInterval(tick)}},[slug,keyValue]);
 const slides=useMemo(()=>[...(data?.showOffers?(data?.promotions||[]).map(x=>({...x,kind:"offer"})):[]),...(data?.showMenu?(data?.products||[]).map(x=>({...x,title:x.name,kind:"product"})):[])],[data]);
 useEffect(()=>{if(!data?.showWeather||!data.city)return;let live=true;(async()=>{try{const q=encodeURIComponent(data.city+(data.state?", "+data.state:"")+", Brasil"),g=await fetch("https://geocoding-api.open-meteo.com/v1/search?name="+q+"&count=1&language=pt&format=json"),gd=await g.json(),place=gd.results?.[0];if(!place)return;const r=await fetch("https://api.open-meteo.com/v1/forecast?latitude="+place.latitude+"&longitude="+place.longitude+"&current=temperature_2m,weather_code&timezone=America%2FSao_Paulo"),d=await r.json();if(live&&d.current)setWeather(Math.round(d.current.temperature_2m)+"°C") }catch{if(live)setWeather("")}})();return()=>{live=false}},[data?.city,data?.state,data?.showWeather]);
 useEffect(()=>{if(!slides.length)return;const ms=Math.max(6,Number(data?.offerDuration)||10)*1000;const timer=setInterval(()=>setIndex(v=>(v+1)%slides.length),ms);return()=>clearInterval(timer)},[slides.length,data?.offerDuration]);
 if(error)return <div className="dishyTvDisplayError"><b>Dishy TV</b><p>{error}</p></div>;
 if(!data)return <div className="dishyTvDisplayLoading">Carregando Dishy TV…</div>;
 const active=slides.length?slides[index%slides.length]:null;
 const ready=data.orders||[];
 return <div className={"dishyTvDisplay "+(data.orientation==="portrait"?"portrait":"landscape")}>
  <header className="dishyTvDisplayHeader"><div className="dishyTvDisplayBrand">{data.logoUrl&&<img src={data.logoUrl} alt=""/>}<strong>{data.name}</strong></div><div className="dishyTvDisplayInfo">{data.showWeather&&<span>Clima {weather||"local"}</span>}{data.showFootball&&<span>Futebol</span>}<b>{clock.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</b><small>{clock.toLocaleDateString("pt-BR")}</small></div></header>
  <main className="dishyTvDisplayMain">
   <section className="dishyTvDisplayShowcase">{active?(<><small>{active.kind==="offer"?"OFERTA ESPECIAL":"DESTAQUE DO CARDÁPIO"}</small>{active.imageUrl&&<img className="dishyTvDisplayHeroImage" src={active.imageUrl} alt=""/>}<h1>{active.title}</h1>{active.description&&<p>{active.description}</p>}{active.priceCents>0&&<strong className="dishyTvDisplayPrice">{(active.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</strong>}</>):<><small>SEJA BEM-VINDO</small><h1>Confira nosso cardápio</h1></>}</section>
   <aside className="dishyTvDisplayCalls"><div className="dishyTvDisplayCallTitle">PEDIDOS PRONTOS</div>{ready.length?ready.map(o=><article key={o.id}><strong>#{o.number}</strong><b>{o.customerName}</b><span>{o.channel==="TABLE"?(o.table||"MESA/COMANDA"):"RETIRADA"}</span></article>):<p>Nenhum pedido aguardando.</p>}</aside>
  </main>
  <footer className="dishyTvDisplayTicker"><span>{data.gcText||"Obrigado pela preferência!"}</span></footer>
 </div>;
}
