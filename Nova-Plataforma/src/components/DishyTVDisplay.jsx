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
 const[weather,setWeather]=useState(null),[alerts,setAlerts]=useState([]),[fullscreen,setFullscreen]=useState(false),[football,setFootball]=useState(null),[footballStatus,setFootballStatus]=useState("loading");
 useEffect(()=>{let live=true;const load=async()=>{try{const r=await fetch("/api/create-restaurant?action=display&slug="+encodeURIComponent(slug)+"&key="+encodeURIComponent(keyValue),{cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.error||"display_error");if(live){setData(d);setError("")}}catch(e){if(live)setError(e.message==="display_not_enabled"?"Dishy TV ainda não foi liberado pelo painel Master.":"Não foi possível carregar a programação.")}};load();const poll=setInterval(load,5000),tick=setInterval(()=>setClock(new Date()),1000);return()=>{live=false;clearInterval(poll);clearInterval(tick)}},[slug,keyValue]);
 const slides=useMemo(()=>[...(data?.showOffers?(data?.promotions||[]).map(x=>({...x,kind:"offer"})):[]),...(data?.showMenu?(data?.products||[]).map(x=>({...x,title:x.name,kind:"product"})):[])],[data]);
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
 useEffect(()=>{
  if(!data?.showFootball){setFootball(null);setFootballStatus("off");return}
  let live=true;
  const load=async()=>{try{
   setFootballStatus("loading");
   const response=await fetch("/api/create-restaurant?action=football",{cache:"no-store"});
   if(!response.ok)throw new Error("football_unavailable");
   const payload=await response.json();
   if(live){setFootball(payload);setFootballStatus(payload.available?"loaded":"empty")}
  }catch{if(live){setFootball(null);setFootballStatus("error")}}};
  load();const timer=setInterval(load,5*60*1000);return()=>{live=false;clearInterval(timer)};
 },[data?.showFootball]);
 useEffect(()=>{if(!slides.length)return;const ms=Math.max(6,Number(data?.offerDuration)||10)*1000;const timer=setInterval(()=>setIndex(v=>(v+1)%slides.length),ms);return()=>clearInterval(timer)},[slides.length,data?.offerDuration]);
 useEffect(()=>{const change=()=>setFullscreen(Boolean(document.fullscreenElement));document.addEventListener("fullscreenchange",change);return()=>document.removeEventListener("fullscreenchange",change)},[]);
 const toggleFullscreen=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};
 if(error)return <div className="dishyTvDisplayError"><b>Dishy TV</b><p>{error}</p></div>;
 if(!data)return <div className="dishyTvDisplayLoading">Carregando Dishy TV…</div>;
 const active=slides.length?slides[index%slides.length]:null,ready=data.orders||[];
 return <div className={"dishyTvDisplay "+(data.orientation==="portrait"?"portrait":"landscape")}>
  <button type="button" className="dishyTvFullscreen" onClick={toggleFullscreen} title={fullscreen?"Sair da tela inteira":"Tela inteira"} aria-label={fullscreen?"Sair da tela inteira":"Ativar tela inteira"}>{fullscreen?"⛶":"⛶"}<span>{fullscreen?"Sair da tela inteira":"Tela inteira"}</span></button>
  <header className="dishyTvDisplayHeader"><div className="dishyTvDisplayBrand">{data.logoUrl&&<img src={data.logoUrl} alt=""/>}<strong>{data.name}</strong></div><div className="dishyTvDisplayInfo">{data.showWeather&&<span className="dishyTvWeatherNow">☀ <b>CLIMA</b> {weather?weather.temperature+"°C":weatherStatus==="loading"?"Consultando":weatherStatus==="missing"?"Cidade não informada":"Indisponível"} <small>{weather?.condition||"Informações do tempo"}</small></span>}{data.showFootball&&<span className="dishyTvFootballHeader">⚽ FUTEBOL BRASILEIRO</span>}<b>{clock.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</b><small>{clock.toLocaleDateString("pt-BR")}</small></div></header>
  {data.showWeather&&<section className={"dishyTvWeatherAlert "+(alerts.length?(String(alerts[0].severity).toLowerCase().includes("vermel")?"danger":String(alerts[0].severity).toLowerCase().includes("laranja")?"orange":"yellow"):"neutral")}>{alerts.length?<><b>⚠ ALERTA METEOROLÓGICO — {alerts[0].severity}</b><span>{alerts[0].title}{alerts[0].description?" · "+alerts[0].description:""}</span></>:<><b>INMET — ALERTAS</b><span>{alertStatus==="loaded"?"Nenhum aviso ativo identificado para "+(data.city||"a região")+".":alertStatus==="loading"?"Consultando avisos meteorológicos...":"Não foi possível consultar os avisos meteorológicos."}</span></>}<small>Fonte: INMET</small></section>}
  <main className="dishyTvDisplayMain">
   <section className="dishyTvDisplayShowcase">{active?(<><small>{active.kind==="offer"?"OFERTA ESPECIAL":"DESTAQUE DO CARDÁPIO"}</small>{active.imageUrl&&<img className="dishyTvDisplayHeroImage" src={active.imageUrl} alt=""/>}<h1>{active.title}</h1>{active.description&&<p>{active.description}</p>}{active.priceCents>0&&<strong className="dishyTvDisplayPrice">{(active.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</strong>}</>):<><small>SEJA BEM-VINDO</small><h1>Confira nosso cardápio</h1></>}</section>
   <aside className="dishyTvDisplayCalls">{data.showFootball&&<section className="dishyTvFootball">
    <div className="dishyTvFootballTitle"><b>⚽ FUTEBOL BRASILEIRO</b><small>{footballStatus==="loading"?"ATUALIZANDO":footballStatus==="error"?"INDISPONÍVEL":"ESPN · BRASIL"}</small></div>
    {football?.live?.length>0?<><div className="dishyTvFootballMode live">● AO VIVO AGORA</div>{football.live.slice(0,3).map(match=><article className="dishyTvFootballMatch live" key={match.id}><div><b>{match.home}</b><b>{match.away}</b></div><strong>{match.homeScore} <i>×</i> {match.awayScore}</strong><small>{match.league} · {match.status}</small></article>)}</>:football?.upcoming?.length>0?<><div className="dishyTvFootballMode">PRÓXIMOS JOGOS</div>{football.upcoming.slice(0,3).map(match=><article className="dishyTvFootballMatch" key={match.id}><div><b>{match.home}</b><b>{match.away}</b></div><strong>{match.date?new Date(match.date).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})+" · "+new Date(match.date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"}):"A definir"}</strong><small>{match.league}</small></article>)}</>:football?.recent?.length>0?<><div className="dishyTvFootballMode">ÚLTIMOS RESULTADOS</div>{football.recent.slice(0,3).map(match=><article className="dishyTvFootballMatch" key={match.id}><div><b>{match.home}</b><b>{match.away}</b></div><strong>{match.homeScore} <i>×</i> {match.awayScore}</strong><small>{match.league}</small></article>)}</>:<div className="dishyTvFootballEmpty">{footballStatus==="loading"?"Consultando calendário do futebol brasileiro…":footballStatus==="error"?"Não foi possível atualizar os jogos agora.":"Sem partidas brasileiras programadas neste período."}<small>Brasileirão A e B, Copa do Brasil, Libertadores e Sul-Americana.</small></div>}
    <a href="https://www.espn.com.br/futebol/" target="_blank" rel="noreferrer">Fonte: ESPN</a>
   </section>}{data.showWeather&&<section className="dishyTvForecast"><b>CLIMA E PREVISÃO — {data.city||"Cidade não informada"}</b>{weather?<><div className="dishyTvWeatherMetrics"><span>Sensação <strong>{weather.feels}°</strong></span><span>Umidade <strong>{weather.humidity}%</strong></span><span>Vento <strong>{weather.wind} km/h</strong></span></div><div className="dishyTvForecastDays">{weather.days.map((d,i)=><div key={i}><b>{d.day}</b><span>{d.condition}</span><strong>{d.max}° / {d.min}°</strong><small>Chuva {d.rain}%</small></div>)}</div></>:<p>{weatherStatus==="loading"?"Carregando previsão do tempo...":weatherStatus==="missing"?"Informe cidade e estado no cadastro do estabelecimento.":"Não foi possível carregar a previsão do tempo."}</p>}</section>}<div className="dishyTvDisplayCallTitle">PEDIDOS PRONTOS</div>{ready.length?ready.map(o=><article key={o.id}><strong>#{o.number}</strong><b>{o.customerName}</b><span>{o.channel==="TABLE"?(o.table||"MESA/COMANDA"):"RETIRADA"}</span></article>):<p>Nenhum pedido aguardando.</p>}</aside>
  </main>
  <footer className="dishyTvDisplayTicker"><span>{data.gcText||"Obrigado pela preferência!"}</span></footer>
 </div>;
}
