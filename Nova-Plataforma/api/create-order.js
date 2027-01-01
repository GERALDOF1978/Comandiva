import {randomInt,randomBytes,createHash,createDecipheriv,randomUUID} from "node:crypto";
import {cert,getApps,initializeApp} from "firebase-admin/app";
import {FieldValue,getFirestore} from "firebase-admin/firestore";
import {resolvePizzaSelection} from "../src/lib/pizzaSelection.js";
import {marmitaUnitPriceCents} from "../src/lib/marmitaPricing.js";
import {enabledPaymentMethods} from "../src/lib/paymentMethods.js";
import {scratchDiscountCents} from "../src/lib/scratchCampaign.js";
import {enabledServiceModes} from "../src/lib/serviceModes.js";
import {restaurantMayReceiveOrders} from "../src/lib/subscriptionAccess.js";
import {isAcceptingOrders,orderAvailability,isValidNextOrderSlot} from "../src/lib/operationalStatus.js";
import {createInfiniteCheckout,confirmInfinitePayment} from "./_infinitepay.js";
import {getAuth} from "firebase-admin/auth";
import {notifyRevenueCapReached} from "../server-api/revenue-monthly-billing.js";

function init(){
  if(getApps().length)return;
  const projectId=process.env.FIREBASE_PROJECT_ID;
  const clientEmail=process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n");
  if(!projectId||!clientEmail||!privateKey)throw new Error("Firebase Admin não configurado");
  initializeApp({credential:cert({projectId,clientEmail,privateKey})});
}
const clean=v=>typeof v==="string"?v.trim():"";
const n=v=>{if(v===null||v===undefined||v==="")return null;const x=Number(v);return Number.isFinite(x)?x:null};
const stripUndefined=v=>Array.isArray(v)?v.map(stripUndefined):v&&typeof v==="object"&&!v._methodName?Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,stripUndefined(x)])):v;
async function serverRoute(origin,destination){
 const routeBase=process.env.ROUTING_BASE_URL||"https://router.project-osrm.org",geoBase=process.env.GEOCODER_BASE_URL||"https://nominatim.openstreetmap.org";
 async function point(p,address){if(n(p?.latitude)!==null&&n(p?.longitude)!==null)return{latitude:n(p.latitude),longitude:n(p.longitude)};const queries=Array.isArray(address)?address:[address];for(const q of queries){if(!clean(q))continue;const r=await fetch(geoBase+"/search?format=jsonv2&limit=1&countrycodes=br&q="+encodeURIComponent(q),{headers:{"User-Agent":"SaaS-Delivery/1.0","Accept-Language":"pt-BR"}});if(!r.ok)throw new Error("geocoder_unavailable");const d=await r.json();if(d?.length)return{latitude:Number(d[0].lat),longitude:Number(d[0].lon)}}throw new Error("address_not_found")}
 let a,b;try{a=await point(origin,origin.address)}catch(e){if(e.message==="address_not_found")throw new Error("origin_not_found");throw e}try{b=await point(destination,destination.address)}catch(e){if(e.message==="address_not_found")throw new Error("destination_not_found");throw e}const r=await fetch(routeBase+"/route/v1/driving/"+a.longitude+","+a.latitude+";"+b.longitude+","+b.latitude+"?overview=false",{headers:{"User-Agent":"SaaS-Delivery/1.0 (+https://agendaaki.shop)"}}),d=await r.json();if(!r.ok)throw new Error("routing_unavailable");if(d.code!=="Ok"||!d.routes?.length)throw new Error("route_not_found");return{distanceKm:Math.round(d.routes[0].distance/10)/100,durationMinutes:Math.max(1,Math.round(d.routes[0].duration/60)),destination:b}
}
async function tokenFor(db,restaurantId){
  const cfg=(await db.collection("restaurants").doc(restaurantId).collection("privateIntegrations").doc("mercadoPago").get()).data();
  const key=process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
  if(!cfg?.encryptedAccessToken||!/^[a-fA-F0-9]{64}$/.test(key||""))throw Error("payment_not_configured");
  const d=createDecipheriv("aes-256-gcm",Buffer.from(key,"hex"),Buffer.from(cfg.iv,"base64"));
  d.setAuthTag(Buffer.from(cfg.authTag,"base64"));
  return Buffer.concat([d.update(Buffer.from(cfg.encryptedAccessToken,"base64")),d.final()]).toString("utf8");
}
async function providerPayment(token,id){
  const response=await fetch("https://api.mercadopago.com/v1/payments/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error("payment_lookup_failed");
  return response.json();
}
async function notifyPixPaymentConfirmed(db,restaurantId,orderId){
 if(!process.env.DISHY_N8N_WEBHOOK_URL||!process.env.DISHY_N8N_WEBHOOK_SECRET)return;
 const ref=db.collection("restaurants").doc(restaurantId).collection("orders").doc(orderId);
 const claimed=await db.runTransaction(async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists)return false;
  const o=snap.data();
  if(o.paymentMethod!=="PIX"||o.paymentStatus!=="PAID"||o.paymentConfirmedWhatsappSentAt)return false;
  const claim=o.paymentConfirmedWhatsappClaimedAt?.toMillis?.()||0;
  if(claim&&Date.now()-claim<120000)return false;
  tx.update(ref,{paymentConfirmedWhatsappClaimedAt:FieldValue.serverTimestamp()});
  return true;
 });
 if(!claimed)return;
 try{
  const [orderSnap,restaurantSnap]=await Promise.all([ref.get(),db.collection("restaurants").doc(restaurantId).get()]);
  const o=orderSnap.data()||{},restaurant=restaurantSnap.data()||{};
  const phone=String(o.customerSnapshot?.phone||"").replace(/\D/g,"");
  const instance=String(restaurant.whatsappInstance||process.env.DISHY_WHATSAPP_INSTANCE||"").trim();
  if(!phone||!instance)throw Error("missing_whatsapp_data");
  const response=await fetch(process.env.DISHY_N8N_WEBHOOK_URL,{
   method:"POST",
   headers:{"Content-Type":"application/json","x-dishy-secret":process.env.DISHY_N8N_WEBHOOK_SECRET},
   body:JSON.stringify({event:"PAYMENT_CONFIRMED",restaurantName:String(restaurant.name||restaurant.displayName||"Restaurante"),customerName:String(o.customerSnapshot?.name||"Cliente"),orderNumber:String(o.number||orderId),customerPhone:phone,whatsappInstance:instance,totalCents:Number(o.totalCents||0)}),
   signal:AbortSignal.timeout(8000)
  });
  if(!response.ok)throw Error("n8n_http_"+response.status);
  await ref.update({paymentConfirmedWhatsappSentAt:FieldValue.serverTimestamp(),paymentConfirmedWhatsappClaimedAt:FieldValue.delete()});
 }catch(e){
  console.error("dishy_payment_confirmed_whatsapp_failed",{orderId,message:e.message});
  await ref.update({paymentConfirmedWhatsappClaimedAt:FieldValue.delete()}).catch(()=>{});
 }
}

async function reconcile(db,restaurantId,orderId,payment){
  const ref=db.collection("restaurants").doc(restaurantId).collection("orders").doc(orderId);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);if(!snap.exists)return;
    const order=snap.data();
    if(!["PIX","CARD_ONLINE"].includes(order.paymentMethod))return;
    if(payment.external_reference!==restaurantId+":"+orderId)return;
    if(Math.round(Number(payment.transaction_amount)*100)!==Number(order.totalCents))return;
    if(order.providerPaymentId&&String(order.providerPaymentId)!==String(payment.id))return;
    if(order.paymentStatus==="PAID"||order.status==="CANCELLED")return;
    const approved=payment.status==="approved",paymentFailed=["rejected","cancelled","expired"].includes(String(payment.status||"").toLowerCase());
    const couponId=order.appliedScratchCouponId||order.scratchCouponId;const couponSnap=couponId?await tx.get(db.collection("restaurants").doc(restaurantId).collection("scratchCoupons").doc(couponId)):null;
    if(approved&&order.tabId){const tabRef=db.collection("restaurants").doc(restaurantId).collection("tabs").doc(order.tabId);const tab=await tx.get(tabRef);if(tab.exists&&tab.data().pixPayment?.paymentId===String(payment.id)&&tab.data().status==="BILL_REQUESTED"){tx.update(tabRef,{status:"CLOSED",paymentMethod:"PIX",financeOrderId:orderId,closedAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()})}}
    tx.update(ref,{providerPaymentId:String(payment.id),providerPaymentStatus:String(payment.status),paymentStatus:approved?"PAID":payment.status==="rejected"||payment.status==="cancelled"?"FAILED":"PENDING",...(approved?{status:order.source==="POS"&&order.requiresPreparation===false?"READY":"RECEIVED",paidAt:FieldValue.serverTimestamp()}:{}),updatedAt:FieldValue.serverTimestamp()});
    if(paymentFailed&&couponSnap?.exists&&couponSnap.data()?.reservedByOrderId===orderId)tx.update(couponSnap.ref,{status:"active",reservedByOrderId:FieldValue.delete(),reservedAt:FieldValue.delete()});
  });
  if(payment.status==="approved")await notifyPixPaymentConfirmed(db,restaurantId,orderId).catch(e=>console.error("dishy_payment_notification_error",e.message));
}

async function infinitepayWebhookHandler(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
 try{
  init();const db=getFirestore(),rid=String(req.query.restaurantId||""),id=String(req.query.orderId||"");
  const body=req.body||{};
  const nsu=String(body.order_nsu||""),transactionNsu=String(body.transaction_nsu||""),slug=String(body.invoice_slug||body.slug||"");
  const confirmed=await confirmInfinitePayment({db,restaurantId:rid,orderId:id,orderNsu:nsu,transactionNsu,slug});
  if(confirmed)await notifyPixPaymentConfirmed(db,rid,id).catch(e=>console.error("infinitepay-notification",e.message));
  return res.status(200).json({ok:true,confirmed});
 }catch(e){console.error("infinitepay-webhook",e.message);return res.status(500).json({error:"confirmation_failed"})}
}

async function paymentStatusHandler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"method_not_allowed"});
  try{
    init();const db=getFirestore();
    if(req.method==="GET"){
      const restaurantId=String(req.query.restaurantId||""),orderId=String(req.query.orderId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId)||!/^[a-zA-Z0-9_-]{5,128}$/.test(orderId))return res.status(400).json({error:"invalid_order"});
      const snap=await db.collection("restaurants").doc(restaurantId).collection("orders").doc(orderId).get();
      if(!snap.exists)return res.status(404).json({error:"order_not_found"});
      const order=snap.data();
      if(order.paymentStatus==="PAID"&&order.paymentMethod==="PIX"&&!order.paymentConfirmedWhatsappSentAt){await notifyPixPaymentConfirmed(db,restaurantId,orderId).catch(e=>console.error("dishy_payment_notification_error",e.message))}
      if(order.paymentStatus!=="PAID"&&order.provider==="infinitepay"&&req.query.transaction_nsu&&req.query.slug){
        try{await confirmInfinitePayment({db,restaurantId,orderId,orderNsu:restaurantId+":"+orderId,transactionNsu:String(req.query.transaction_nsu),slug:String(req.query.slug)})}catch(e){console.error("infinitepay-return-reconcile",e.message)}
      }
      if(order.paymentStatus!=="PAID"&&order.provider!=="infinitepay"&&order.providerPaymentId){
        try{await reconcile(db,restaurantId,orderId,await providerPayment(await tokenFor(db,restaurantId),order.providerPaymentId))}catch(e){console.error("payment-status-reconcile",e.message)}
      }
      const fresh=(await snap.ref.get()).data();
      return res.status(200).json({paymentStatus:fresh.paymentStatus,status:fresh.status});
    }
    const id=String(req.body?.data?.id||req.query["data.id"]||req.body?.id||"");
    if(!/^\d{1,24}$/.test(id))return res.status(200).json({ok:true});
    // Never trust the webhook payload for approval: query Mercado Pago using the restaurant's own token.
    // Resolve restaurant only from an order reference returned by Mercado Pago, not caller-supplied status.
    const restaurantId=String(req.query.restaurantId||"");
    if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId))return res.status(200).json({ok:true});
    const payment=await providerPayment(await tokenFor(db,restaurantId),id);
    const parts=String(payment.external_reference||"").split(":");
    if(parts.length===2&&parts[0]===restaurantId&&/^[a-zA-Z0-9_-]{5,128}$/.test(parts[1]))await reconcile(db,restaurantId,parts[1],payment);
    return res.status(200).json({ok:true});
  }catch(e){console.error("payment-status",e.message);return res.status(200).json({ok:true})}
}

export default async function handler(req,res){
  if(req.query?.action==="payment-status")return paymentStatusHandler(req,res);
  if(req.query?.action==="infinitepay-webhook")return infinitepayWebhookHandler(req,res);
  if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
  try{
    init(); const db=getFirestore(); const body=req.body||{};
    const slug=clean(body.slug), channel=body.channel, paymentMethod=body.paymentMethod, quoteOnly=body.quoteOnly===true;
    if(!slug||!["DELIVERY","PICKUP","TABLE"].includes(channel)||!["PIX","CARD_ONLINE","CASH","CARD_ON_DELIVERY"].includes(paymentMethod))return res.status(400).json({error:"invalid_order"});
    const name=clean(body.customer?.name),phone=clean(body.customer?.phone);
    if(!quoteOnly&&(name.length<2||phone.replace(/\D/g,"").length<10))return res.status(400).json({error:"invalid_customer"});
    if(channel==="DELIVERY"&&(!clean(body.delivery?.address)||!clean(body.delivery?.number)))return res.status(400).json({error:"invalid_address"});
    if(channel==="TABLE"&&!clean(body.table))return res.status(400).json({error:"invalid_table"});
    if(!Array.isArray(body.items)||!body.items.length||body.items.length>50)return res.status(400).json({error:"invalid_items"});
    const slugDoc=await db.collection("restaurantSlugs").doc(slug).get();
    if(!slugDoc.exists||slugDoc.data().active===false)return res.status(404).json({error:"restaurant_not_found"});
    const restaurantId=slugDoc.data().restaurantId;
    const [restaurant,settings,deliveryConfig]=await Promise.all([db.collection("restaurants").doc(restaurantId).get(),db.collection("restaurants").doc(restaurantId).collection("settings").doc("public").get(),db.collection("restaurants").doc(restaurantId).collection("settings").doc("delivery").get()]);
    if(!restaurant.exists||restaurant.data().status!=="active"||!settings.exists||settings.data().published!==true)return res.status(403).json({error:"restaurant_unavailable"});
    const availability=orderAvailability(settings.data());const isScheduledClosed=!quoteOnly&&!availability.open&&availability.reason==="schedule"&&settings.data()?.acceptingOrders!==false;const scheduledFor=clean(body.scheduledFor);if(!quoteOnly){if(isScheduledClosed){if(channel==="TABLE"||paymentMethod!=="PIX"||!enabledPaymentMethods(settings.data().paymentMethods).includes("PIX"))return res.status(403).json({error:"scheduled_order_pix_required"});if(!isValidNextOrderSlot(settings.data(),scheduledFor))return res.status(422).json({error:"invalid_schedule_slot"});}else if(!availability.open)return res.status(403).json({error:"restaurant_closed"});else if(scheduledFor)return res.status(422).json({error:"schedule_not_available"});}
    const entitlement=await restaurantMayReceiveOrders(db,restaurantId);
    if(!entitlement.allowed&&!quoteOnly){if(entitlement.error==="monthly_revenue_limit_reached")await notifyRevenueCapReached(db,restaurantId,entitlement.grossCents,entitlement.monthKey).catch(()=>{});return res.status(403).json({error:entitlement.error});}
    if(!enabledServiceModes(settings.data().serviceModes).includes(channel))return res.status(403).json({error:"service_disabled"});
    if(!enabledPaymentMethods(settings.data().paymentMethods).includes(paymentMethod))return res.status(400).json({error:"payment_method_disabled"});
    let totalCents=0; const items=[];
    for(const raw of body.items){
      const qty=Number(raw.qty);
      if(!Number.isInteger(qty)||qty<1||qty>99)return res.status(400).json({error:"invalid_quantity"});
      const product=await db.collection("restaurants").doc(restaurantId).collection("products").doc(clean(raw.productId)).get();
      if(!product.exists||product.data().active===false||(channel==="TABLE"?product.data().sellAtTable===false:product.data().sellForDelivery===false))return res.status(400).json({error:"product_unavailable"});
      const p=product.data();
      if(p.productType==="pizza"||p.pizzaConfig){
        if(p.productType!=="pizza"||!p.pizzaConfig||p.active!==true)return res.status(400).json({error:"pizza_unavailable"});
        let resolved;
        try{resolved=resolvePizzaSelection(p.pizzaConfig,raw.pizzaSelection)}
        catch{return res.status(400).json({error:"invalid_pizza_selection"})}
        const lineTotalCents=resolved.unitPriceCents*qty;
        if(!Number.isSafeInteger(lineTotalCents)||lineTotalCents>100000000)return res.status(400).json({error:"invalid_total"});
        totalCents+=lineTotalCents;
        items.push({productId:product.id,name:clean(p.name),qty,basePriceCents:resolved.unitPriceCents,unitPriceCents:resolved.unitPriceCents,options:resolved.options,pizzaSelection:resolved.selection,totalCents:lineTotalCents});
        continue;
      }
      const selected=[],groups=Array.isArray(p.optionGroups)?p.optionGroups:[];
      const incoming=Array.isArray(raw.options)?raw.options:[];
      if(incoming.length>100||incoming.some(o=>!groups.some(g=>clean(g.name)===clean(o.group))))return res.status(400).json({error:"invalid_option"});
      const isMarmita=p.productType==="marmita";
      const sizeGroup=isMarmita?groups[0]:null;
      const chosenSize=isMarmita?incoming.filter(o=>clean(o.group)===clean(sizeGroup?.name)):[];
      if(isMarmita&&(clean(sizeGroup?.name)!=="Tamanho da marmita"||chosenSize.length!==1))return res.status(400).json({error:"invalid_marmita_size"});
      const sizeIndex=isMarmita?(sizeGroup.options||[]).findIndex(o=>clean(o.name)===clean(chosenSize[0].name)):-1;
      if(isMarmita&&(sizeIndex<0||!Number.isSafeInteger(Number(sizeGroup.options[sizeIndex].priceCents||0))||Number(sizeGroup.options[sizeIndex].priceCents||0)<0))return res.status(400).json({error:"invalid_marmita_price"});
      for(const [gi,g] of groups.entries()){
        const chosen=incoming.filter(o=>clean(o.group)===clean(g.name));
        const min=Math.max(Number(g.min||0),g.required?1:0);
        const max=isMarmita&&gi>0?Number(g.limitsBySize?.[sizeIndex]??g.max):Number(g.max||1);
        if(!Number.isInteger(max)||max<0||max>30||chosen.length<min||chosen.length>max)return res.status(400).json({error:"invalid_option_count"});
        if(g.allowRepeat!==true&&new Set(chosen.map(o=>clean(o.name))).size!==chosen.length)return res.status(400).json({error:"duplicate_option"});
        for(const c of chosen){
          const valid=(g.options||[]).find(o=>clean(o.name)===clean(c.name));
          if(!valid||!Number.isSafeInteger(Number(valid.priceCents))||Number(valid.priceCents)<0)return res.status(400).json({error:"invalid_option"});
          selected.push({group:clean(g.name),name:clean(valid.name),priceCents:Number(valid.priceCents||0)});
        }
      }
      const sizePriceCents=isMarmita?Number(sizeGroup.options[sizeIndex]?.priceCents||0):0;const basePriceCents=isMarmita?sizePriceCents:Number(p.priceCents||0);let unitPriceCents;if(isMarmita){try{unitPriceCents=marmitaUnitPriceCents(sizePriceCents,selected.slice(1).map(o=>o.priceCents))}catch{return res.status(400).json({error:"invalid_marmita_price"})}}else unitPriceCents=basePriceCents+selected.reduce((n,o)=>n+o.priceCents,0);
      totalCents+=unitPriceCents*qty;
      items.push({productId:product.id,name:clean(p.name),qty,basePriceCents,unitPriceCents,options:selected,totalCents:unitPriceCents*qty});
    }
    if(totalCents<0||totalCents>100000000)return res.status(400).json({error:"invalid_total"});
    let deliveryFeeCents=0,originalDeliveryFeeCents=0,deliveryMeta=null;
    if(channel==="DELIVERY"){
      const cfg=deliveryConfig.exists?deliveryConfig.data():{},neighborhood=clean(body.delivery?.neighborhood),key=neighborhood.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
      if(cfg.mode!=="DISTANCE"&&!key)return res.status(400).json({error:"neighborhood_required"});
      const normalize=v=>clean(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
      const areaRef=db.collection("restaurants").doc(restaurantId).collection("deliveryAreas");
      const savedAreas=await areaRef.where("active","==",true).get();
      const savedArea=savedAreas.docs.map(d=>({id:d.id,...d.data()})).find(x=>normalize(x.neighborhoodKey||x.neighborhood)===key&&normalize(x.city)===normalize(body.delivery?.city)&&normalize(x.state)===normalize(body.delivery?.state));
      const useSavedArea=!!savedArea;
      if(useSavedArea){
        if(totalCents<Number(savedArea.minimumOrderCents||0))return res.status(422).json({error:"minimum_order",minimumOrderCents:Number(savedArea.minimumOrderCents||0)});
        originalDeliveryFeeCents=Number(savedArea.feeCents);
        if(!Number.isFinite(originalDeliveryFeeCents)||originalDeliveryFeeCents<0)return res.status(422).json({error:"invalid_delivery_fee"});
        const free=!!cfg.freeEnabled&&cfg.freeType==="NEIGHBORHOOD"&&totalCents>=Number(cfg.freeMinimumCents||0)&&key===normalize(cfg.freeNeighborhood);
        deliveryFeeCents=free?0:originalDeliveryFeeCents;
        deliveryMeta={mode:"NEIGHBORHOOD",neighborhood:savedArea.neighborhood||neighborhood,areaId:savedArea.id,estimatedMinutes:Number(savedArea.estimatedMinutes||0),freeShipping:free,originalFeeCents:originalDeliveryFeeCents};
      }else{
        const source=restaurant.data(),pub=settings.data();
        const street=clean(pub.address)||clean(source.address);
        const number=clean(pub.number)||clean(source.number);
        const city=clean(pub.city)||clean(source.city);
        const state=clean(pub.state)||clean(source.state);
        const neighborhoodOrigin=clean(pub.neighborhood)||clean(source.neighborhood);
        const embeddedNumber=/(?:^|[,\s])(?:n[º°.]?\s*)?\d{1,6}(?:\s*[-/]\s*[a-z0-9]+)?(?=\s*(?:,|-|$))/i.test(street);
        const originAddress=[street,number&&!embeddedNumber?number:"",neighborhoodOrigin,city,state,"Brasil"].filter(Boolean).join(", ");
        const originLat=n(pub.latitude)??n(source.latitude);
        const originLng=n(pub.longitude)??n(source.longitude);
        const hasOriginCoords=originLat!==null&&originLng!==null&&originLat>=-34&&originLat<=6&&originLng>=-74&&originLng<=-28;
        if(!hasOriginCoords&&(!street||(!number&&!embeddedNumber)||!city||!state))return res.status(422).json({error:"origin_address_incomplete"});
        const dest=body.delivery;
        if(!clean(dest.city)||!clean(dest.state)||!clean(dest.neighborhood))return res.status(422).json({error:"invalid_address"});
        const destinationAddress=[dest.address,dest.number,dest.neighborhood,dest.city,dest.state,"Brasil"].filter(Boolean).join(", ");
        const destLat=n(dest.latitude),destLng=n(dest.longitude);
        const hasDestinationCoords=destLat!==null&&destLng!==null&&destLat>=-34&&destLat<=6&&destLng>=-74&&destLng<=-28;
        const destinationPoint=hasDestinationCoords?{address:destinationAddress,latitude:destLat,longitude:destLng}:{address:destinationAddress};
        const route=await serverRoute(hasOriginCoords?{address:originAddress,latitude:originLat,longitude:originLng}:{address:originAddress},destinationPoint);
        if(!Number.isFinite(route.distanceKm)||route.distanceKm<=0)return res.status(422).json({error:"route_not_found"});
        const ranges=await db.collection("restaurants").doc(restaurantId).collection("deliveryRanges").where("active","==",true).get();
        const match=ranges.docs.map(d=>({id:d.id,...d.data()})).filter(x=>Number.isFinite(Number(x.minKm))&&Number.isFinite(Number(x.maxKm))&&Number(x.maxKm)>Number(x.minKm)).sort((a,b)=>Number(a.minKm)-Number(b.minKm)).find(x=>route.distanceKm>=Number(x.minKm)&&route.distanceKm<=Number(x.maxKm));
        if(!match)return res.status(422).json({error:"outside_delivery_distance",distanceKm:route.distanceKm});
        if(totalCents<Number(match.minimumOrderCents||0))return res.status(422).json({error:"minimum_order",minimumOrderCents:Number(match.minimumOrderCents||0)});
        originalDeliveryFeeCents=Number(match.feeCents||0);
        if(!Number.isFinite(originalDeliveryFeeCents)||originalDeliveryFeeCents<0)return res.status(422).json({error:"invalid_delivery_fee"});
        const free=!!cfg.freeEnabled&&cfg.freeType==="RADIUS"&&route.distanceKm<=Number(cfg.freeMaxKm||0)&&totalCents>=Number(cfg.freeMinimumCents||0);
        deliveryFeeCents=free?0:originalDeliveryFeeCents;
        deliveryMeta={mode:"DISTANCE",distanceKm:route.distanceKm,routeMinutes:route.durationMinutes,rangeId:match.id,estimatedMinutes:Number(match.estimatedMinutes||0),freeShipping:free,originalFeeCents:originalDeliveryFeeCents};
        // Primeiro cálculo validado do bairro: grava taxa fixa. Nunca sobrescreve valor do proprietário.
        if(key&&clean(dest.city)&&clean(dest.state)){
          const areaId=[normalize(dest.state),normalize(dest.city),key].join("_").replace(/ /g,"-");
          const newArea=areaRef.doc(areaId);
          try{
            await db.runTransaction(async tx=>{
              const existing=await tx.get(newArea);
              if(!existing.exists)tx.create(newArea,{neighborhood,neighborhoodKey:key,city:clean(dest.city),state:clean(dest.state),feeCents:originalDeliveryFeeCents,minimumOrderCents:0,estimatedMinutes:Number(match.estimatedMinutes||0),active:true,source:"AUTO_ROUTE",createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
            });
          }catch(err){console.error("delivery_area_auto_save_failed",err.message)}
        }
      }
    }
    if(quoteOnly)return res.status(200).json({ok:true,quote:true,subtotalCents:totalCents,deliveryFeeCents,totalCents:totalCents+deliveryFeeCents,distanceKm:deliveryMeta?.distanceKm??null});
    if(body.expectedDeliveryFeeCents!==undefined&&Number(body.expectedDeliveryFeeCents)!==deliveryFeeCents)return res.status(409).json({error:"delivery_fee_changed",deliveryFeeCents,totalCents:totalCents+deliveryFeeCents});
    let customerUid=null;
    const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"").trim();
    if(token){try{customerUid=(await getAuth().verifyIdToken(token)).uid}catch{return res.status(401).json({error:"invalid_customer_session"})}}
    const originalSubtotalCents=totalCents;
    let discountCents=0,scratchCoupon=null,scratchRewardType="",scratchRewardProduct="";
    const requestedCouponCode=clean(body.scratchCouponCode||body.couponCode||"").trim().toUpperCase();
    if(requestedCouponCode&&!customerUid)return res.status(401).json({error:"coupon_login_required"});
    if(customerUid&&requestedCouponCode){
      try{
        const couponDocs=await db.collection("restaurants").doc(restaurantId).collection("scratchCoupons").where("customerUid","==",customerUid).limit(100).get();
        const now=Date.now();
        const candidates=couponDocs.docs.filter(d=>{const c=d.data()||{},expires=c.expiresAt?.toMillis?.()??(c.expiresAt instanceof Date?c.expiresAt.getTime():Number(c.expiresAt||0));return String(c.code||"").trim().toUpperCase()===requestedCouponCode&&c.revealed===true&&c.status==="active"&&(!expires||expires>now)&&Number(c.minimumSubtotalCents??5000)<=originalSubtotalCents});
        if(!candidates.length)return res.status(422).json({error:"invalid_or_ineligible_coupon"});
        for(const selected of candidates){
          const coupon=selected.data()||{},type=String(coupon.rewardType||"percent");
          let value=0,product=null;
          if(type==="free_delivery"&&channel==="DELIVERY")value=deliveryFeeCents;
          else if(type==="product"){
            const key=clean(coupon.reward?.productName||coupon.productName||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
            product=items.find(item=>key&&clean(item.name).normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase()===key&&Number(item.qty)>0);
            if(product)value=Math.min(Number(product.unitPriceCents)||0,Number(product.totalCents)||0);
          }else value=scratchDiscountCents(originalSubtotalCents,coupon);
          if(value<=0)return res.status(422).json({error:"coupon_not_applicable"});
          discountCents=value;
          if(type==="free_delivery")deliveryFeeCents=0;
          else if(type==="product"&&product){product.totalCents=Math.max(0,product.totalCents-value);product.scratchFreeQty=1;totalCents=Math.max(0,originalSubtotalCents-value)}
          else totalCents=Math.max(0,originalSubtotalCents-value);
          scratchCoupon={id:selected.id,ref:selected.ref,code:String(coupon.code||"")};
          scratchRewardType=type;scratchRewardProduct=product?.name||"";
          break;
        }
      }catch(e){console.error("scratch_coupon_lookup_failed",e.message);return res.status(422).json({error:"coupon_validation_failed"})}
    }
    const orderTotalCents=totalCents+deliveryFeeCents;
    if(!quoteOnly&&entitlement.billingCapCents&&orderTotalCents>Number(entitlement.remainingCents||0)){await notifyRevenueCapReached(db,restaurantId,entitlement.grossCents,entitlement.monthKey).catch(()=>{});return res.status(403).json({error:"monthly_revenue_limit_reached",capCents:entitlement.billingCapCents});}
    const orderRef=db.collection("restaurants").doc(restaurantId).collection("orders").doc();
    const deliveryPin=channel==="DELIVERY"?String(randomInt(0,10000)).padStart(4,"0"):null;
    const pinSalt=deliveryPin?randomBytes(16).toString("hex"):null;
    const pinHash=deliveryPin?createHash("sha256").update(pinSalt+":"+deliveryPin).digest("hex"):null;
    const changeForCents=paymentMethod==="CASH"&&channel==="DELIVERY"&&body.changeForCents!==undefined?Number(body.changeForCents):null;
    if(changeForCents!==null&&(!Number.isSafeInteger(changeForCents)||changeForCents<totalCents+deliveryFeeCents||changeForCents>100000000))return res.status(400).json({error:"invalid_change_amount"});
    const number=Date.now();
    try{
      const orderData=stripUndefined({number,channel,status:["PIX","CARD_ONLINE"].includes(paymentMethod)?"PENDING_PAYMENT":"RECEIVED",paymentStatus:"PENDING",paymentMethod,...(isScheduledClosed?{scheduledFor,scheduledOrder:true,scheduledChannel:channel}:{}),changeForCents,deliveryPinHash:pinHash,deliveryPinSalt:pinSalt,deliveryPinAttempts:0,subtotalCents:totalCents,originalSubtotalCents,discountCents,...(scratchCoupon?{appliedScratchCouponId:scratchCoupon.id,appliedScratchCouponCode:scratchCoupon.code,appliedScratchRewardType:scratchRewardType,...(scratchRewardProduct?{appliedScratchRewardProduct:scratchRewardProduct}:{})}:{}),deliveryFeeCents,originalDeliveryFeeCents,totalCents:totalCents+deliveryFeeCents,customerUid,customerSnapshot:{name,phone},notes:clean(body.notes).slice(0,500),deliverySnapshot:channel==="DELIVERY"?{cep:clean(body.delivery.cep),address:clean(body.delivery.address),number:clean(body.delivery.number),complement:clean(body.delivery.complement),neighborhood:clean(body.delivery.neighborhood),city:clean(body.delivery.city),state:clean(body.delivery.state),latitude:null,longitude:null,...deliveryMeta}:null,table:channel==="TABLE"?clean(body.table):null,items,source:"PUBLIC_MENU",createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
      if(scratchCoupon){
        await db.runTransaction(async tx=>{
          const couponSnap=await tx.get(scratchCoupon.ref);
          if(!couponSnap.exists||couponSnap.data()?.status!=="active"||couponSnap.data()?.revealed!==true)throw new Error("scratch_coupon_unavailable");
          tx.create(orderRef,orderData);
          tx.update(scratchCoupon.ref,{status:"reserved",reservedByOrderId:orderRef.id,reservedAt:FieldValue.serverTimestamp()});
        });
      }else await orderRef.set(orderData);
    }catch(err){
      console.error("order-write",{name:err?.name,message:err?.message,code:err?.code,stack:err?.stack});
      const e=new Error("order_write_failed");
      e.firestoreCode=String(err?.code||err?.name||"unknown");
      e.writeMessage=String(err?.message||"unknown").slice(0,180);
      throw e;
    }
    let payment=null;
    if(["PIX","CARD_ONLINE"].includes(paymentMethod)){
      try{
        const gateway=settings.data()?.paymentProviders?.[paymentMethod]==="infinitepay"?"infinitepay":"mercado_pago";
        if(gateway==="infinitepay"){
          payment=await createInfiniteCheckout({db,restaurantId,orderId:orderRef.id,slug,number,totalCents:totalCents+deliveryFeeCents,name,phone,email:clean(body.customer?.email),...(isScheduledClosed?{paymentMethods:["pix"]}:{})});
          await orderRef.update({provider:"infinitepay",providerPaymentId:null,providerOrderNsu:payment.orderNsu,updatedAt:FieldValue.serverTimestamp()});
        }else{
        const config=(await db.collection("restaurants").doc(restaurantId).collection("privateIntegrations").doc("mercadoPago").get()).data();
        const key=process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
        if(!config?.encryptedAccessToken||!config?.iv||!config?.authTag||!/^[a-fA-F0-9]{64}$/.test(key||""))throw new Error("payment_not_configured");
        const decipher=createDecipheriv("aes-256-gcm",Buffer.from(key,"hex"),Buffer.from(config.iv,"base64"));
        decipher.setAuthTag(Buffer.from(config.authTag,"base64"));
        const accessToken=Buffer.concat([decipher.update(Buffer.from(config.encryptedAccessToken,"base64")),decipher.final()]).toString("utf8");
        const amount=(totalCents+deliveryFeeCents)/100;
        if(amount<=0)throw new Error("invalid_payment_amount");
        const externalReference=restaurantId+":"+orderRef.id;
        const base=process.env.PAYMENT_PUBLIC_HOST||process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.VERCEL_URL;
        if(!base)throw new Error("payment_callback_not_configured");
        const webhookUrl=base?"https://"+String(base).replace(/^https?:\/\//,"").replace(/\/$/,"")+"/api/create-order?action=payment-status&restaurantId="+encodeURIComponent(restaurantId):undefined;
        let endpoint,payload;
        if(paymentMethod==="PIX"){
          const suppliedEmail=clean(body.customer?.email).toLowerCase();
          const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail)?suppliedEmail:"pedido-"+orderRef.id+"@example.com";
          endpoint="https://api.mercadopago.com/v1/payments";
          payload={transaction_amount:amount,description:"Pedido "+number,payment_method_id:"pix",payer:{email,first_name:name.slice(0,80)},external_reference:externalReference,...(webhookUrl?{notification_url:webhookUrl}:{})};
        }else{
          endpoint="https://api.mercadopago.com/checkout/preferences";
          const returnBase="https://"+String(base).replace(/^https?:\/\//,"").replace(/\/$/,"");
          const returnUrl=returnBase+"/?loja="+encodeURIComponent(slug)+"&pedido="+encodeURIComponent(orderRef.id);
          payload={items:[{title:"Pedido "+number,quantity:1,unit_price:amount,currency_id:"BRL"}],external_reference:externalReference,back_urls:{success:returnUrl+"&mp_return=success",pending:returnUrl+"&mp_return=pending",failure:returnUrl+"&mp_return=failure"},payment_methods:{excluded_payment_types:[{id:"ticket"},{id:"bank_transfer"}]},...(webhookUrl?{notification_url:webhookUrl}:{})};
        }
        const response=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json","X-Idempotency-Key":orderRef.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
        const mp=await response.json();
        if(!response.ok)throw new Error("mercado_pago_create_failed_"+response.status);
        if(paymentMethod==="PIX"){
          const transaction=mp.point_of_interaction?.transaction_data||{};
          if(!transaction.qr_code||!mp.id)throw new Error("pix_response_incomplete");
          payment={type:"PIX",qrCode:transaction.qr_code,qrCodeBase64:transaction.qr_code_base64||null,paymentId:String(mp.id)};
        }else{
          if(!mp.init_point)throw new Error("card_checkout_unavailable");
          payment={type:"CARD_ONLINE",checkoutUrl:mp.init_point,preferenceId:String(mp.id)};
        }
        await orderRef.update({provider:"mercado_pago",providerPaymentId:payment.paymentId||null,providerPreferenceId:payment.preferenceId||null,updatedAt:FieldValue.serverTimestamp()});
        }
      }catch(paymentError){
        console.error("payment-creation",{orderId:orderRef.id,message:paymentError.message});
        await orderRef.update({paymentStatus:"ERROR",paymentError:String(paymentError.message).slice(0,120),updatedAt:FieldValue.serverTimestamp()}).catch(()=>{});
        if(scratchCoupon)await scratchCoupon.ref.update({status:"active",reservedByOrderId:FieldValue.delete(),reservedAt:FieldValue.delete()}).catch(()=>{});
        return res.status(502).json({error:paymentError.message==="payment_email_required"?"payment_email_required":paymentError.message==="payment_not_configured"?"payment_not_configured":"payment_creation_failed",orderId:orderRef.id});
      }
    }
    return res.status(201).json({ok:true,orderId:orderRef.id,restaurantId,number,subtotalCents:totalCents,deliveryFeeCents,originalDeliveryFeeCents,totalCents:totalCents+deliveryFeeCents,discountCents,paymentMethod,deliveryPin,payment,status:["PIX","CARD_ONLINE"].includes(paymentMethod)?"PENDING_PAYMENT":"RECEIVED"});
  }catch(e){console.error("create-order",e);const code=e?.message||"internal_error";const known=["address_not_found","origin_not_found","destination_not_found","route_not_found","geocoder_unavailable","routing_unavailable","order_write_failed","origin_address_incomplete"];const safe=known.includes(code)?code:code==="Firebase Admin não configurado"?"firebase_admin_not_configured":"internal_error";return res.status(safe==="origin_address_incomplete"?422:safe==="internal_error"?500:502).json({error:safe,...(code==="order_write_failed"?{firestoreCode:e.firestoreCode||"unknown",writeMessage:e.writeMessage||"unknown"}:{})})}
}