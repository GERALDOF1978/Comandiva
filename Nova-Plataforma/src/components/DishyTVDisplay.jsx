import React,{useEffect,useMemo,useState} from "react";
import {initializeApp,getApps} from "firebase/app";
import {getAuth,inMemoryPersistence,setPersistence,signInWithCustomToken,signOut} from "firebase/auth";
import {collection,getFirestore,limit,onSnapshot,query,where} from "firebase/firestore";
import {firebaseConfig} from "../lib/firebase";
import "../dishy-tv-display.css";

const tvApp=getApps().find(app=>app.name==="DishyTVOrders")||initializeApp(firebaseConfig,"DishyTVOrders");
const tvAuth=getAuth(tvApp);
const tvDb=getFirestore(tvApp);

const weatherLabel=code=>{
 if(code===0)return "Céu limpo";
 if([1,2].includes(code))return "Poucas nuvens";
 if(code===3)return "Nublado";
 if([45,48].includes(code))return "Neblina";
 if([51,53,55,56,57].includes(code))return "Garoa";
 if([61,63,65,66,67,80,81,82].includes(code))return "Chuva";
 if([71,73,75,77,85,86].includes(code))return "Neve";
 if([95,96,99].includes(code))return "Trovoadas";
 return "Tempo agora";
};
export default function DishyTVDisplay({slug,keyValue}){
 const[data,setData]=useState(null),[error,setError]=useState(""),[index,setIndex]=useState(0),[clock,setClock]=useState(new Date());
 const[weather,setWeather]=useState(null),[alerts,setAlerts]=useState([]),[fullscreen,setFullscreen]=useState(false),[footballDay,setFootballDay]=useState("ontem");
 useEffect(()=>{let live=true;const load=async()=>{try{const r=await fetch("/api/create-restaurant?action=display&slug="+encodeURIComponent(slug)+"&key="+encodeURIComponent(keyValue));const d=await r.json();if(!r.ok)throw Error(d.error||"display_error");if(live){setData(v=>({...d,orders:v?.orders||[]}));setError("")}}catch(e){if(live)setError(e.message==="display_not_enabled"?"Dishy TV ainda não foi liberado pelo painel Master.":"Não foi possível carregar a programação.")}};load();const poll=setInterval(load,60000),tick=setInterval(()=>setClock(new Date()),1000);return()=>{live=false;clearInterval(poll);clearInterval(tick)}},[slug,keyValue]);
 useEffect(()=>{
  let live=true,unsubscribe=null,fallbackTimer=null,retryTimer=null,fallbackStarted=false;
  const pollOrders=async()=>{
   try{
    const r=await fetch("/api/create-restaurant?action=orders&slug="+encodeURIComponent(slug)+"&key="+encodeURIComponent(keyValue));
    const d=await r.json();if(!r.ok)throw Error(d.error||"orders_error");
    if(live)setData(v=>v?({...v,orders:Array.isArray(d.orders)?d.orders:[]}):v);
   }catch{}
  };
  const startFallback=()=>{
   if(fallbackStarted||!live)return;
   fallbackStarted=true;pollOrders();fallbackTimer=setInterval(pollOrders,15000);
  };
  const connect=async()=>{
   try{
    const r=await fetch("/api/create-restaurant?action=ordersToken&slug="+encodeURIComponent(slug)+"&key="+encodeURIComponent(keyValue),{cache:"no-store"});
    const d=await r.json();if(!r.ok)throw Error(d.error||"orders_token_error");
    if(!live)return;
    if(d.enabled===false){
     setData(v=>v?({...v,orders:[]}):v);
     retryTimer=setTimeout(connect,60000);
     return;
    }
    await setPersistence(tvAuth,inMemoryPersistence);
    await signInWithCustomToken(tvAuth,d.token);
    if(!live)return;
    const readyQuery=query(
     collection(tvDb,"restaurants",d.restaurantId,"orders"),
     where("status","==","READY"),
     where("channel","in",["PICKUP","TABLE"]),
     limit(100)
    );
    unsubscribe=onSnapshot(readyQuery,snapshot=>{
     const orders=snapshot.docs.map(item=>{
      const order=item.data();
      return {
       id:item.id,
       number:String(order.number??""),
       customerName:String(order.customerSnapshot?.name||"Cliente"),
       channel:order.channel,
       table:String(order.table||""),
       readyAt:order.statusTimestamps?.READY?.toDate?.()?.toISOString?.()||null
      };
     }).sort((a,b)=>String(b.readyAt||"").localeCompare(String(a.readyAt||"")));
     if(live)setData(v=>v?({...v,orders}):v);
    },()=>startFallback());
   }catch{startFallback()}
  };
  connect();
  return()=>{
   live=false;
   if(unsubscribe)unsubscribe();
   if(fallbackTimer)clearInterval(fallbackTimer);
   if(retryTimer)clearTimeout(retryTimer);
   signOut(tvAuth).catch(()=>{});
  };
 },[slug,keyValue]);
 const slides=useMemo(()=>[...(data?.showOffers?(data?.promotions||[]).map(x=>({...x,kind:"offer"})):[]),...(data?.showMenu?(data?.products||[]).map(x=>({...x,title:x.name,kind:"product"})):[])],[data?.showOffers,data?.promotions,data?.showMenu,data?.products]);
 const footballDays=["ontem","hoje","amanha"];
 const footballUrl="https://jogosfutebol.com.br/embed/jogos?campeonatos=copa-do-brasil,brasileirao,libertadores,eliminatorias-sul-americanas,copa-sul-americana,champions-league,premier-league,brasileirao-serie-b,copa-do-mundo,copa-intercontinental,mundial-de-clubes,la-liga,copa-do-nordeste,paulista,carioca,bundesliga,europa-league,amistosos-internacionais,brasileirao-serie-c,brasileirao-feminino-a1,recopa-sul-americana,mineiro,gaucho,supercopa-do-brasil,baiano,pernambucano,brasileirao-serie-d,paranaense,catarinense,libertadores-feminina,copa-verde,copa-do-brasil-sub-20,brasileirao-sub-20,paraense,goiano,paraibano,potiguar,brasiliense,maranhense,piauiense,sergipano,alagoano,kings-cup-brasil,paulista-a2,paulista-a3,copa-santa-catarina,copa-paulista,mato-grossense,sul-mato-grossense,tocantinense,capixaba,acreano,amapaense,rondoniense,roraimense,copinha,paulista-a4,paulista-serie-b&dia="+footballDay+"&tema=escuro";
 const[weatherStatus,setWeatherStatus]=useState("loading"),[alertStatus,setAlertStatus]=useState("loading");
 useEffect(()=>{
  if(!data?.showWeather){setWeather(null);setAlerts([]);setWeatherStatus("off");setAlertStatus("off");return}
  let live=true;
  const load=async()=>{
   const city=String(data.city||"").trim(),state=String(data.state||"").trim();
   if(!city){setWeatherStatus("missing");setAlertStatus("missing");return}
   setWeatherStatus("loading");setAlertStatus("loading");
   const alertTask=(async()=>{try{
    const a=await fetch("/api/create-restaurant?action=weatherAlerts&city="+encodeURIComponent(city)+"&state="+encodeURIComponent(state),{cache:"no-store"});
    if(!a.ok)throw new Error("alerts_unavailable");
    const ad=await a.json();if(live){setAlerts(Array.isArray(ad.alerts)?ad.alerts:[]);setAlertStatus("loaded")}
   }catch{if(live){setAlerts([]);setAlertStatus("error")}}})();
   try{
    let latitude=Number(data.latitude),longitude=Number(data.longitude);
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!latitude||!longitude){
     const g=await fetch("https://geocoding-api.open-meteo.com/v1/search?name="+encodeURIComponent(city)+"&count=10&language=pt&format=json");
     if(!g.ok)throw new Error("geocoding_error");
     const gd=await g.json(),places=gd.results||[];
     const stateKey=state.toLocaleLowerCase("pt-BR");
     const place=places.find(p=>String(p.country_code||"").toUpperCase()==="BR"&&(!stateKey||String(p.admin1||"").toLocaleLowerCase("pt-BR").includes(stateKey)||String(p.admin1||"").toLocaleLowerCase("pt-BR").includes("são paulo")))||places.find(p=>String(p.country_code||"").toUpperCase()==="BR")||places[0];
     if(!place)throw new Error("city_not_found");
     latitude=place.latitude;longitude=place.longitude;
    }
    const url="https://api.open-meteo.com/v1/forecast?latitude="+latitude+"&longitude="+longitude+"&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FSao_Paulo&forecast_days=3";
    const r=await fetch(url);if(!r.ok)throw new Error("forecast_error");const d=await r.json();
    if(!d.current)throw new Error("forecast_empty");
    if(live){setWeather({temperature:Math.round(d.current.temperature_2m),feels:Math.round(d.current.apparent_temperature),humidity:d.current.relative_humidity_2m,wind:Math.round(d.current.wind_speed_10m),rain:d.current.precipitation,condition:weatherLabel(d.current.weather_code),days:(d.daily?.time||[]).map((day,i)=>({day:new Date(day+"T12:00:00").toLocaleDateString("pt-BR",{weekday:"short"}),max:Math.round(d.daily.temperature_2m_max[i]),min:Math.round(d.daily.temperature_2m_min[i]),rain:d.daily.precipitation_probability_max?.[i]??0,condition:weatherLabel(d.daily.weather_code[i])}))});setWeatherStatus("loaded")}
   }catch{if(live){setWeather(null);setWeatherStatus("error")}}
   await alertTask;
  };
  load();const timer=setInterval(load,10*60*1000);return()=>{live=false;clearInterval(timer)};
 },[data?.city,data?.state,data?.latitude,data?.longitude,data?.showWeather]);
 useEffect(()=>{if(!slides.length)return;const ms=Math.max(6,Number(data?.offerDuration)||10)*1000;const timer=setTimeout(()=>setIndex(v=>(v+1)%slides.length),ms);return()=>clearTimeout(timer)},[slides.length,index,data?.offerDuration]);
 useEffect(()=>{if(data?.showFootball===false)return;const timer=setInterval(()=>setFootballDay(day=>footballDays[(footballDays.indexOf(day)+1)%footballDays.length]),30000);return()=>clearInterval(timer)},[data?.showFootball]);
 useEffect(()=>{const change=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change)},[]);
 const toggleFullscreen=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};
 if(error)return <div className="dishyTvDisplayError"><b>Dishy TV</b><p>{error}</p></div>;
 if(!data)return <div className="dishyTvDisplayLoading">Carregando Dishy TV…</div>;
 const active=slides.length?slides[index%slides.length]:null,ready=data.orders||[];
 return <div className={"dishyTvDisplay "+(data.orientation==="portrait"?"portrait":"landscape")}>
  <button type="button" className="dishyTvFullscreen" onClick={toggleFullscreen} title={fullscreen?"Sair da tela inteira":"Tela inteira"} aria-label={fullscreen?"Sair da tela inteira":"Ativar tela inteira"}>{fullscreen?"⛶":"⛶"}<span>{fullscreen?"Sair da tela inteira":"Tela inteira"}</span></button>
  <header className="dishyTvDisplayHeader"><div className="dishyTvDisplayBrand">{data.logoUrl&&<img src={data.logoUrl} alt=""/>}<strong>{data.name}</strong></div><div className="dishyTvDisplayInfo"><b>{clock.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</b><small>{clock.toLocaleDateString("pt-BR")}</small></div></header>
  {data.showWeather&&<section className={"dishyTvWeatherAlert "+(alerts.length?(String(alerts[0].severity).toLowerCase().includes("vermel")?"danger":String(alerts[0].severity).toLowerCase().includes("laranja")?"orange":"yellow"):"neutral")}>{alerts.length?<><b>⚠ ALERTA METEOROLÓGICO — {alerts[0].severity}</b><span>{alerts[0].title}{alerts[0].description?" · "+alerts[0].description:""}</span></>:<><b>INMET — ALERTAS</b><span>{alertStatus==="loaded"?"Nenhum aviso ativo identificado para "+(data.city||"a região")+".":alertStatus==="loading"?"Consultando avisos meteorológicos...":"Não foi possível consultar os avisos meteorológicos."}</span></>}<small>Fonte: INMET</small></section>}
  {data.showWeather&&<section className="dishyTvWeatherOverview">
   <div className="dishyTvWeatherCurrent"><small>CLIMA AGORA · {data.city||"SUA REGIÃO"}</small><div className="dishyTvWeatherCurrentMain"><strong>{weather?weather.temperature+"°C":"—"}</strong><span>{weather?.condition|| (weatherStatus==="loading"?"Consultando clima...":"Clima indisponível")}</span></div>{weather&&<div className="dishyTvWeatherMetrics"><span>Sensação <strong>{weather.feels}°</strong></span><span>Umidade <strong>{weather.humidity}%</strong></span><span>Vento <strong>{weather.wind} km/h</strong></span></div>}</div>
   <div className="dishyTvWeatherForecast"><b>PREVISÃO DO TEMPO</b>{weather?<div className="dishyTvForecastDays">{weather.days.map((d,i)=><div key={i}><b>{d.day}</b><span>{d.condition}</span><strong>{d.max}° / {d.min}°</strong><small>Chuva {d.rain}%</small></div>)}</div>:<p>{weatherStatus==="loading"?"Carregando previsão do tempo...":weatherStatus==="missing"?"Informe cidade e estado no cadastro.":"Não foi possível carregar a previsão."}</p>}</div>
  </section>}
  <main className="dishyTvDisplayMain">
   <section className="dishyTvDisplayShowcase">{active?(<><small>{active.kind==="offer"?"OFERTA ESPECIAL":"DESTAQUE DO CARDÁPIO"}</small>{active.imageUrl&&<img className="dishyTvDisplayHeroImage" src={active.imageUrl} alt=""/>}<h1>{active.title}</h1>{active.description&&<p>{active.description}</p>}{active.priceCents>0&&<strong className="dishyTvDisplayPrice">{(active.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</strong>}</>):<><small>SEJA BEM-VINDO</small><h1>Confira nosso cardápio</h1></>}</section>
   <div className="dishyTvDisplaySide">
    {data.showFootball!==false&&<section className="dishyTvFootballPanel"><div className="dishyTvFootballHeading"><small>JOGOS E RESULTADOS</small><span>{footballDay==="ontem"?"ONTEM":footballDay==="hoje"?"HOJE":"AMANHÃ"} · troca automática</span></div><iframe key={footballDay} className="dishyTvFootballFrame" src={footballUrl} title="Jogos e resultados de futebol" loading="eager" referrerPolicy="strict-origin-when-cross-origin"/><div className="dishyTvFootballSource">Fonte: <a href="https://jogosfutebol.com.br/" target="_blank" rel="noopener noreferrer">Jogos Futebol</a></div></section>}
    <aside className="dishyTvDisplayCalls"><div className="dishyTvDisplayCallTitle">PEDIDOS PRONTOS</div>{ready.length?ready.map(o=><article key={o.id}><strong>#{o.number}</strong><b>{o.customerName}</b><span>{o.channel==="TABLE"?(o.table||"MESA/COMANDA"):"RETIRADA"}</span></article>):<p>Nenhum pedido aguardando.</p>}</aside>
   </div>
  </main>
  <footer className="dishyTvDisplayTicker"><span>{data.gcText||"Obrigado pela preferência!"}</span></footer>
 </div>;
}
