import {cert,getApps,initializeApp} from "firebase-admin/app";
import {FieldValue,getFirestore} from "firebase-admin/firestore";
import {getAuth} from "firebase-admin/auth";

function init(){
 if(getApps().length)return;
 const projectId=process.env.FIREBASE_PROJECT_ID,clientEmail=process.env.FIREBASE_CLIENT_EMAIL,privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n");
 if(!projectId||!clientEmail||!privateKey)throw new Error("Firebase Admin não configurado");
 initializeApp({credential:cert({projectId,clientEmail,privateKey})});
}
function clean(value,max=160){return String(value??"").replace(/[<>]/g,"").trim().slice(0,max)}
export default async function handler(req,res){
 if(req.method!=="GET"&&req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
 try{
  init();const db=getFirestore();
  if(req.method==="GET"&&req.query.action==="weatherAlerts"){
   const city=clean(req.query.city,80).toLocaleLowerCase("pt-BR"),state=clean(req.query.state,2).toUpperCase();
   if(!city)return res.status(400).json({error:"invalid_location"});
   const upstream=await fetch("https://apiprevmet3.inmet.gov.br/avisos/ativos",{headers:{"User-Agent":"DishyTV/1.0 (+https://dishy.com.br)","Accept":"application/json"},signal:AbortSignal.timeout(9000)});
   if(!upstream.ok)throw new Error("inmet_unavailable");
   const payload=await upstream.json(),found=[],seen=new Set();
   const visit=(node)=>{
    if(!node||typeof node!=="object")return;
    if(Array.isArray(node)){node.forEach(visit);return}
    const props=node.properties&&typeof node.properties==="object"?node.properties:node;
    const normalizeText=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
    const blob=normalizeText(JSON.stringify(props));
    const cityKey=normalizeText(city),stateKey=normalizeText(state);
    if(blob.includes(cityKey)&&(!stateKey||blob.includes(stateKey))){
     const title=clean(props.titulo||props.title||props.evento||props.event||props.fenomeno||props.aviso||props.name||"Aviso meteorológico",120);
     const description=clean(props.descricao||props.description||props.instrucoes||props.instruction||props.headline||"",260);
     const severity=clean(props.severidade||props.severity||props.nivel||props.color||"Amarelo",30);
     const key=title+"|"+description;
     if(!seen.has(key)){seen.add(key);found.push({title,description,severity})}
    }
    for(const [k,v] of Object.entries(node)){if(k!=="properties"&&v&&typeof v==="object")visit(v)}
   };
   visit(payload?.hoje||payload);
   res.setHeader("Cache-Control","public, max-age=300, s-maxage=300");
   return res.status(200).json({alerts:found.slice(0,5),source:"INMET",updatedAt:Date.now()});
  }
  if(req.method==="GET"&&req.query.action==="football"){
   const leagues=[
    {slug:"bra.1",name:"Brasileirão Série A",priority:1},
    {slug:"bra.2",name:"Brasileirão Série B",priority:2},
    {slug:"bra.copa_do_brazil",name:"Copa do Brasil",priority:3},
    {slug:"conmebol.libertadores",name:"Libertadores",priority:4},
    {slug:"conmebol.sudamericana",name:"Sul-Americana",priority:5}
   ];
   const dateKey=date=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(date).replace(/-/g,"");
   const now=new Date(),from=new Date(now.getTime()-7*86400000),to=new Date(now.getTime()+14*86400000);
   const dates=dateKey(from)+"-"+dateKey(to);
   const results=await Promise.allSettled(leagues.map(async league=>{
    const url="https://site.api.espn.com/apis/site/v2/sports/soccer/"+league.slug+"/scoreboard?dates="+dates+"&limit=100&lang=pt";
    const response=await fetch(url,{headers:{"Accept":"application/json","User-Agent":"DishyTV/1.0"},signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw new Error("espn_"+response.status);
    const payload=await response.json();
    return (Array.isArray(payload.events)?payload.events:[]).map(event=>{
     const competition=event.competitions?.[0]||{},competitors=Array.isArray(competition.competitors)?competition.competitors:[];
     const home=competitors.find(team=>team.homeAway==="home")||competitors[0]||{},away=competitors.find(team=>team.homeAway==="away")||competitors[1]||{};
     const status=competition.status||event.status||{},type=status.type||{};
     const date=event.date||competition.date||null,epoch=date?Date.parse(date):NaN;
     return {id:String(event.id||league.slug+"-"+(date||"")),league:league.name,priority:league.priority,home:clean(home.team?.displayName||home.team?.name||"Time a definir",70),away:clean(away.team?.displayName||away.team?.name||"Time a definir",70),homeScore:home.score==null?"":String(home.score),awayScore:away.score==null?"":String(away.score),state:String(type.state||"pre"),status:clean(type.shortDetail||type.detail||"Agendado",45),date:Number.isFinite(epoch)?new Date(epoch).toISOString():null,venue:clean(competition.venue?.fullName||"",80)};
    }).filter(match=>match.date);
   }));
   const matches=results.flatMap((result,index)=>result.status==="fulfilled"?result.value:[]).sort((a,b)=>a.priority-b.priority||String(a.date).localeCompare(String(b.date)));
   const timestamp=Date.now(),live=matches.filter(x=>x.state==="in").slice(0,5),upcoming=matches.filter(x=>x.state==="pre"&&Date.parse(x.date)>=timestamp).slice(0,6),recent=matches.filter(x=>x.state==="post"&&Date.parse(x.date)<timestamp).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,4);
   res.setHeader("Cache-Control","public, max-age=120, s-maxage=180");
   return res.status(200).json({live,upcoming,recent,source:"ESPN",updatedAt:timestamp,available:results.some(x=>x.status==="fulfilled")});
  }
  if(req.method==="GET"&&req.query.action==="display"){
   const slug=clean(req.query.slug,90).toLowerCase(),key=clean(req.query.key,128);
   if(!/^[a-z0-9-]{1,90}$/.test(slug)||key.length<32)return res.status(400).json({error:"invalid_display"});
   const mapping=await db.collection("restaurantSlugs").doc(slug).get();
   if(!mapping.exists||mapping.data()?.active===false)return res.status(404).json({error:"store_not_found"});
   const rid=String(mapping.data()?.restaurantId||"");
   if(!/^[A-Za-z0-9_-]{5,128}$/.test(rid))return res.status(404).json({error:"store_not_found"});
   const restaurant=db.collection("restaurants").doc(rid);
   const [store,configSnap,publicSnap,categoriesSnap,productsSnap,promotionsSnap,ordersSnap]=await Promise.all([
    restaurant.get(),restaurant.collection("settings").doc("dishyTV").get(),restaurant.collection("settings").doc("public").get(),
    restaurant.collection("categories").get(),restaurant.collection("products").get(),restaurant.collection("promotions").get(),
    restaurant.collection("orders").orderBy("createdAt","desc").limit(100).get()
   ]);
   const config=configSnap.data()||{};
   if(!store.exists||store.data()?.status!=="active"||config.enabled!==true||config.displayKey!==key)return res.status(403).json({error:"display_not_enabled"});
   const pub=publicSnap.data()||{};
   const categories=categoriesSnap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.active!==false).map(x=>({id:x.id,name:clean(x.name,80),imageUrl:clean(x.imageUrl,500),order:Number(x.order)||0})).sort((a,b)=>a.order-b.order);
   const products=productsSnap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.active===true).map(x=>({id:x.id,name:clean(x.name,100),description:clean(x.description,180),imageUrl:clean(x.imageUrl,500),priceCents:Number(x.priceCents)||0,categoryId:clean(x.categoryId,128)})).slice(0,120);
   const promotions=promotionsSnap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.active===true).map(x=>({id:x.id,title:clean(x.title||x.name,100),description:clean(x.description,180),imageUrl:clean(x.imageUrl,500)})).slice(0,40);
   const orders=config.callReady===false?[]:ordersSnap.docs.map(d=>({id:d.id,...d.data()})).filter(o=>o.status==="READY"&&["PICKUP","TABLE"].includes(o.channel)).map(o=>({id:o.id,number:clean(o.number,30),customerName:clean(o.customerSnapshot?.name||"Cliente",60),channel:o.channel,table:clean(o.table,40),readyAt:o.statusTimestamps?.READY?.toDate?.()?.toISOString?.()||null}));
   res.setHeader("Cache-Control","no-store");
   return res.status(200).json({restaurantId:rid,name:clean(pub.name||store.data()?.name||"Dishy",80),city:clean(pub.city,80),state:clean(pub.state,2),latitude:Number.isFinite(Number(pub.latitude))?Number(pub.latitude):null,longitude:Number.isFinite(Number(pub.longitude))?Number(pub.longitude):null,logoUrl:clean(pub.logoUrl,500),brandPrimary:/^#[0-9a-f]{6}$/i.test(pub.brandPrimary||"")?pub.brandPrimary:"#f97316",orientation:config.orientation==="portrait"?"portrait":"landscape",showOffers:config.showOffers!==false,showMenu:config.showMenu!==false,showWeather:config.showWeather!==false,showFootball:config.showFootball!==false,gcText:clean(config.gcText,160),menuSpeed:Number(config.menuSpeed)||30,offerDuration:Number(config.offerDuration)||10,categories,products,promotions,orders,updatedAt:Date.now()});
  }
  if(req.method==="POST"&&req.body?.action==="setDishyTVEnabled"){
   const h=req.headers.authorization||"";if(!h.startsWith("Bearer "))return res.status(401).json({error:"unauthorized"});
   const user=await getAuth().verifyIdToken(h.slice(7),true),master=await db.collection("platformAdmins").doc(user.uid).get();
   if(master.data()?.active!==true)return res.status(403).json({error:"master_only"});
   const rid=String(req.body.restaurantId||""),enabled=req.body.enabled===true;
   if(!/^[A-Za-z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
   const ref=db.collection("restaurants").doc(rid),snap=await ref.get();if(!snap.exists)return res.status(404).json({error:"restaurant_not_found"});
   await ref.set({dishyTVEnabled:enabled,updatedAt:FieldValue.serverTimestamp()},{merge:true});
   await ref.collection("settings").doc("dishyTV").set({enabled,updatedAt:FieldValue.serverTimestamp(),updatedBy:user.uid},{merge:true});
   await ref.collection("audit").add({action:"MASTER_SET_DISHY_TV",enabled,actorUid:user.uid,createdAt:FieldValue.serverTimestamp()});
   return res.status(200).json({ok:true,enabled});
  }
  return res.status(400).json({error:"invalid_action"});
 }catch(error){console.error("dishy_tv_api_error",error);return res.status(500).json({error:"internal_error"});}
}
