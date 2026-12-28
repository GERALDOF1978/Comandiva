import React,{useEffect,useMemo,useState} from "react";
import "../dishy-tv-display.css";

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
 const[weather,setWeather]=useState(null),[alerts,setAlerts]=useState([]),[fullscreen,setFullscreen]=useState(false);
 useEffect(()=>{let live=true;const load=async()=>{try{const r=await fetch("/api/create-restaurant?action=display&slug="+encodeURIComponent(slug)+"&key="+encodeURIComponent(keyValue),{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"display_error");if(live){setData(d);setError("")}}catch(e){if(live)setError(e.message==="display_not_enabled"?"Dishy TV ainda não foi liberado pelo painel Master.":"Não foi possível carregar a programação.")}};load();const poll=setInterval(load,5000),tick=setInterval(()=>setClock(new Date()),1000);return()=>{live=false;clearInterval(poll);clearInterval(tick)}},[slug,keyValue]);
 const slides=useMemo(()=>[...(data?.showOffers?(data?.promotions||[]).map(x=>({...x,kind:"offer"})):[]),...(data?.showMenu?(data?.products||[]).map(x=>({...x,title:x.name,kind:"product"})):[])],[data]);
 useEffect(()=>{
  if(!data?.showWeather||!data.city)return;
  let live=true;
  const load=async()=>{
   try{
    const q=encodeURIComponent(data.city+(data.state?", "+data.state:"")+", Brasil");
    const g=await fetch("https://geocoding-api.open-meteo.com/v1/search?name="+q+"&count=1&language=pt&format=json");
    const gd=await g.json(),place=gd.results?.[0];if(!place)return;
    const url="https://api.open-meteo.com/v1/forecast?latitude="+place.latitude+"&longitude="+place.longitude+"&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FSao_Paulo&forecast_days=3";
    const r=await fetch(url),d=await r.json();
    if(live&&d.current)setWeather({temperature:Math.round(d.current.temperature_2m),feels:Math.round(d.current.apparent_temperature),humidity:d.current.relative_humidity_2m,wind:Math.round(d.current.wind_speed_10m),rain:d.current.precipitation,condition:weatherLabel(d.current.weather_code),days:(d.daily?.time||[]).map((day,i)=>({day:new Date(day+"T12:00:00").toLocaleDateString("pt-BR",{weekday:"short"}),max:Math.round(d.daily.temperature_2m_max[i]),min:Math.round(d.daily.temperature_2m_min[i]),rain:d.daily.precipitation_probability_max?.[i]??0,condition:weatherLabel(d.daily.weather_code[i])}))});
    const a=await fetch("/api/create-restaurant?action=weatherAlerts&city="+encodeURIComponent(data.city)+"&state="+encodeURIComponent(data.state||""),{cache:"no-store"});
    if(a.ok){const ad=await a.json();if(live)setAlerts(Array.isArray(ad.alerts)?ad.alerts:[])}
   }catch{if(live){setWeather(null);setAlerts([])}}
  };
  load();const timer=setInterval(load,10*60*1000);return()=>{live=false;clearInterval(timer)};
 },[data?.city,data?.state,data?.showWeather]);
 useEffect(()=>{if(!slides.length)return;const ms=Math.max(6,Number(data?.offerDuration)||10)*1000;const timer=setInterval(()=>setIndex(v=>(v+1)%slides.length),ms);return()=>clearInterval(timer)},[slides.length,data?.offerDuration]);
 useEffect(()=>{const change=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change)},[]);
 const toggleFullscreen=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};
 if(error)return <div className="dishyTvDisplayError"><b>Dishy TV</b><p>{error}</p></div>;
 if(!data)return <div className="dishyTvDisplayLoading">Carregando Dishy TV…</div>;
 const active=slides.length?slides[index%slides.length]:null,ready=data.orders||[];
 return <div className={"dishyTvDisplay "+(data.orientation==="portrait"?"portrait":"landscape")}>
  <button type="button" className="dishyTvFullscreen" onClick={toggleFullscreen} title={fullscreen?"Sair da tela inteira":"Tela inteira"} aria-label={fullscreen?"Sair da tela inteira":"Ativar tela inteira"}>{fullscreen?"⛶":"⛶"}<span>{fullscreen?"Sair da tela inteira":"Tela inteira"}</span></button>
  <header className="dishyTvDisplayHeader"><div className="dishyTvDisplayBrand">{data.logoUrl&&<img src={data.logoUrl} alt=""/>}<strong>{data.name}</strong></div><div className="dishyTvDisplayInfo">{data.showWeather&&weather&&<span className="dishyTvWeatherNow">☀ {weather.temperature}°C <small>{weather.condition}</small></span>}{data.showFootball&&<span>Futebol</span>}<b>{clock.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</b><small>{clock.toLocaleDateString("pt-BR")}</small></div></header>
  {data.showWeather&&alerts.length>0&&<section className={"dishyTvWeatherAlert "+(String(alerts[0].severity).toLowerCase().includes("vermel")?"danger":String(alerts[0].severity).toLowerCase().includes("laranja")?"orange":"yellow")}><b>⚠ ALERTA METEOROLÓGICO — {alerts[0].severity}</b><span>{alerts[0].title}{alerts[0].description?" · "+alerts[0].description:""}</span><small>Fonte: INMET</small></section>}
  <main className="dishyTvDisplayMain">
   <section className="dishyTvDisplayShowcase">{active?(<><small>{active.kind==="offer"?"OFERTA ESPECIAL":"DESTAQUE DO CARDÁPIO"}</small>{active.imageUrl&&<img className="dishyTvDisplayHeroImage" src={active.imageUrl} alt=""/>}<h1>{active.title}</h1>{active.description&&<p>{active.description}</p>}{active.priceCents>0&&<strong className="dishyTvDisplayPrice">{(active.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</strong>}</>):<><small>SEJA BEM-VINDO</small><h1>Confira nosso cardápio</h1></>}</section>
   <aside className="dishyTvDisplayCalls">{data.showWeather&&weather&&<section className="dishyTvForecast"><b>PREVISÃO — {data.city}</b><div className="dishyTvWeatherMetrics"><span>Sensação <strong>{weather.feels}°</strong></span><span>Umidade <strong>{weather.humidity}%</strong></span><span>Vento <strong>{weather.wind} km/h</strong></span></div><div className="dishyTvForecastDays">{weather.days.map((d,i)=><div key={i}><b>{d.day}</b><span>{d.condition}</span><strong>{d.max}° / {d.min}°</strong><small>Chuva {d.rain}%</small></div>)}</div></section>}<div className="dishyTvDisplayCallTitle">PEDIDOS PRONTOS</div>{ready.length?ready.map(o=><article key={o.id}><strong>#{o.number}</strong><b>{o.customerName}</b><span>{o.channel==="TABLE"?(o.table||"MESA/COMANDA"):"RETIRADA"}</span></article>):<p>Nenhum pedido aguardando.</p>}</aside>
  </main>
  <footer className="dishyTvDisplayTicker"><span>{data.gcText||"Obrigado pela preferência!"}</span></footer>
 </div>;
}
