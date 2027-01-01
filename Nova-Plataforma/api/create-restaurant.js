import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {cert,getApps,initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {FieldValue,getFirestore} from "firebase-admin/firestore";
import {enabledPaymentMethods,validPaymentMethods} from "../src/lib/paymentMethods.js";
import {buildInfiniteTapLink} from "../src/lib/nfcTap.js";
import {createInfiniteCheckout} from "./_infinitepay.js";
import {restaurantMayReceiveOrders} from "../src/lib/subscriptionAccess.js";
import {PLAN_MODULES,normalizePlanModules,validPlanModules} from "../src/lib/planModules.js";
import {saoPauloMonthWindow,orderBelongsToPeriod,isConfirmedSale} from "../src/lib/revenueBilling.js";

// O identificador "trial" é mantido apenas por compatibilidade; representa o Plano Grátis.

function getAdmin(){
  if(getApps().length) return getApps()[0];
  const projectId=process.env.FIREBASE_PROJECT_ID;
  const clientEmail=process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n");
  if(!projectId||!clientEmail||!privateKey) throw new Error("Firebase Admin não configurado");
  return initializeApp({credential:cert({projectId,clientEmail,privateKey})});
}
// Cache curto por instância: reduz leituras repetidas de assinatura/restaurante/plano
// feitas pelo painel, sem manter alterações de plano desatualizadas por muito tempo.
const restaurantPlanCache=new Map();
async function getRestaurantPlanModules(db,restaurantId){
  const now=Date.now();
  const cached=restaurantPlanCache.get(restaurantId);
  if(cached&&cached.expiresAt>now)return cached.promise;
  const promise=(async()=>{
    const [sub,restaurant]=await Promise.all([db.collection("subscriptions").doc(restaurantId).get(),db.collection("restaurants").doc(restaurantId).get()]);
    const planId=sub.data()?.planId||restaurant.data()?.planId||"trial";
    const plan=await db.collection("plans").doc(planId).get();
    return {planId,modules:normalizePlanModules(plan.exists?plan.data()?.modules:undefined)};
  })();
  restaurantPlanCache.set(restaurantId,{expiresAt:now+60000,promise});
  try{return await promise}catch(error){
    if(restaurantPlanCache.get(restaurantId)?.promise===promise)restaurantPlanCache.delete(restaurantId);
    throw error;
  }
}
function dishyRevenueTier(priceCents){const price=Number(priceCents)||0;return price<=0?{label:"Até R$ 2.000"}:price<=5990?{label:"R$ 2.001 a R$ 4.999"}:price<=8900?{label:"R$ 5.000 a R$ 10.000"}:{label:"Acima de R$ 10.000"}}
async function dishyRestaurantMonthSales(db,restaurantId){const period=saoPauloMonthWindow(),ref=db.collection("restaurants").doc(restaurantId).collection("orders"),startMs=period.start.getTime(),endMs=period.end.getTime();const [byDate,byCreatedAtMs,byNumber]=await Promise.all([ref.where("createdAt",">=",period.start).where("createdAt","<",period.end).get(),ref.where("createdAtMs",">=",startMs).where("createdAtMs","<",endMs).get(),ref.where("number",">=",startMs).where("number","<",endMs).get()]);const unique=new Map();for(const doc of [...byDate.docs,...byCreatedAtMs.docs,...byNumber.docs])unique.set(doc.id,doc);let grossCents=0,orderCount=0;for(const doc of unique.values()){const order=doc.data()||{};if(!orderBelongsToPeriod(order,period)||!isConfirmedSale(order))continue;grossCents+=Number(order.totalCents);orderCount++}const value=Math.max(0,grossCents),tier=value<=200000?{id:"trial",name:"Grátis",label:"Até R$ 2.000",priceCents:0,priceLabel:"Grátis",nextThresholdCents:200001}:value<=499999?{id:"essencial",name:"Essencial",label:"R$ 2.001 a R$ 4.999",priceCents:5990,priceLabel:"R$ 59,90",nextThresholdCents:500000}:value<=1000000?{id:"pro",name:"Pro",label:"R$ 5.000 a R$ 10.000",priceCents:8900,priceLabel:"R$ 89,00",nextThresholdCents:1000001}:{id:"avancado",name:"Avançado",label:"Acima de R$ 10.000",priceCents:15900,priceLabel:"R$ 159,00",nextThresholdCents:null};return {grossCents,orderCount,monthKey:period.key,monthStart:period.start.toISOString(),tier}}
function slugify(v){return v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50)}
export default async function handler(req,res){
  if(req.method!=="POST"&&req.method!=="GET") return res.status(405).json({error:"method_not_allowed"});
  try{
    const dishyTVAction=String(req.method==="GET"?req.query?.action||"":req.body?.action||"");
    if(dishyTVAction==="display"||dishyTVAction==="orders"||dishyTVAction==="ordersToken"||dishyTVAction==="setDishyTVEnabled"||dishyTVAction==="weatherAlerts"||dishyTVAction==="weatherForecast"){
      const {default:handleDishyTV}=await import("../server-api/dishy-tv.js");
      return handleDishyTV(req,res);
    }
    // Leads AI integra o Master existente sem consumir uma função serverless extra
    // na Vercel Hobby. A autorização Master é revalidada dentro do handler.
    const leadsAction=String(req.method==="GET"?req.query?.action||"":req.body?.action||"");
    if(["lead_list","lead_discover","lead_create","lead_update","lead_assess","lead_handles","lead_handle_discover","lead_handle_import","lead_handle_add","lead_handle_review"].includes(leadsAction)){
      const {default:handleLeads}=await import("../server-api/master-leads.js");
      return handleLeads(req,res);
    }
    getAdmin();
    if(req.method==="GET"&&req.query.action==="publicBrand"){const snap=await getFirestore().doc("platformSettings/branding").get(),d=snap.data()||{};res.setHeader("Cache-Control","public, max-age=60, s-maxage=300");return res.status(200).json({logoUrl:d.logoUrl||"",bannerUrl:d.bannerUrl||""})}
    if(req.method==="GET"&&req.query.action==="tenantManifest"){
      const slug=String(req.query.slug||"").trim().toLowerCase();
      if(!/^[a-z0-9-]{1,90}$/.test(slug))return res.status(400).json({error:"invalid_slug"});
      const db=getFirestore(),mapping=await db.collection("restaurantSlugs").doc(slug).get();
      if(!mapping.exists)return res.status(404).json({error:"restaurant_not_found"});
      const restaurantId=String(mapping.data()?.restaurantId||"");
      if(!/^[\w-]{5,128}$/.test(restaurantId))return res.status(404).json({error:"restaurant_not_found"});
      const [settingsDoc,restaurantDoc,brandDoc]=await Promise.all([db.collection("restaurants").doc(restaurantId).collection("settings").doc("public").get(),db.collection("restaurants").doc(restaurantId).get(),db.doc("platformSettings/branding").get()]);
      const settings=settingsDoc.data()||{},restaurant=restaurantDoc.data()||{},brand=brandDoc.data()||{};
      const name=String(settings.name||restaurant.name||"Cardápio").trim().slice(0,80);
      const icon=String(settings.logoUrl||brand.logoUrl||"");
      const safeIcon=/^https:\/\/[^\s"<>]+$/i.test(icon)?icon:"/dishy-icon.svg?v=20261030-d";
      const extension=(()=>{try{return new URL(safeIcon,"https://dishy.com.br").pathname.split(".").pop()?.toLowerCase()}catch{return "svg"}})();
      const mime={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",svg:"image/svg+xml"}[extension]||"image/webp";
      const manifest={id:"/cardapio/"+slug,name,short_name:name.slice(0,24),description:"Cardápio digital de "+name,start_url:"/?loja="+encodeURIComponent(slug),scope:"/",display:"standalone",background_color:"#ffffff",theme_color:/^#[0-9a-f]{6}$/i.test(settings.brandPrimary||"")?settings.brandPrimary:"#ff7000",icons:safeIcon==="/dishy-icon.svg?v=20261030-d"?[{src:safeIcon,sizes:"any",type:"image/svg+xml",purpose:"any"}]:[{src:safeIcon,sizes:"any",type:mime,purpose:"any"}]};
      res.setHeader("Content-Type","application/manifest+json; charset=utf-8");
      res.setHeader("Cache-Control","public, max-age=60, s-maxage=300");
      return res.status(200).send(JSON.stringify(manifest));
    }
    const authHeader=req.headers.authorization||"";
    if(!authHeader.startsWith("Bearer ")) return res.status(401).json({error:"unauthorized"});
    const decoded=await getAuth().verifyIdToken(authHeader.slice(7),true);
    // Autorização comercial também no servidor para operações protegidas nesta API.
    // A permissão de funcionário/owner continua sendo conferida pelos handlers.
    const actionName=String(req.method==="GET"?req.query?.action||"":req.body?.action||"");
    if(actionName==="resellerManagement"){
      res.setHeader("Cache-Control","private, no-store");
      const db=getFirestore(),master=await db.collection("platformAdmins").doc(decoded.uid).get();
      if(master.data()?.active!==true)return res.status(403).json({error:"master_access_denied"});
      if(req.method==="GET"){
        const [resellerDocs,commissionDocs,restaurantDocs]=await Promise.all([db.collection("resellers").limit(500).get(),db.collection("resellerCommissions").limit(1000).get(),db.collection("restaurants").limit(2000).get()]);
        const iso=value=>value?.toDate?.()?.toISOString?.()||(value instanceof Date?value.toISOString():null);
        const resellers=resellerDocs.docs.map(d=>({id:d.id,...d.data(),createdAt:iso(d.data().createdAt)}));
        const commissions=commissionDocs.docs.map(d=>({id:d.id,...d.data(),paidAt:iso(d.data().paidAt),paidOutAt:iso(d.data().paidOutAt),createdAt:iso(d.data().createdAt)})).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
        const referrals=restaurantDocs.docs.filter(d=>d.data()?.resellerId).map(d=>({id:d.id,name:d.data().name||"",resellerId:d.data().resellerId,resellerCode:d.data().resellerCode||"",createdAt:iso(d.data().createdAt),status:d.data().status||"active"}));
        return res.status(200).json({resellers,commissions,referrals});
      }
      const operation=String(req.body?.operation||"");
      if(operation==="create")return res.status(403).json({error:"owner_reseller_only"});
      if(operation==="create"){
        const name=String(req.body?.name||"").trim().slice(0,100),email=String(req.body?.email||"").trim().toLowerCase().slice(0,254),phone=String(req.body?.phone||"").replace(/[^0-9+]/g,"").slice(0,20);
        if(name.length<3||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return res.status(400).json({error:"invalid_reseller"});
        const resellerRef=db.collection("resellers").doc(),now=FieldValue.serverTimestamp();
        let code="";
        for(let attempt=0;attempt<5;attempt++){
          const candidate="DISHY-"+randomBytes(4).toString("hex").toUpperCase(),codeRef=db.collection("resellerCodes").doc(candidate);
          const created=await db.runTransaction(async tx=>{
            const exists=await tx.get(codeRef);if(exists.exists)return false;
            tx.create(codeRef,{resellerId:resellerRef.id,active:true,createdAt:now});
            tx.create(resellerRef,{name,email,phone,code:candidate,active:true,commissionPercent:20,commissionLimit:10,createdAt:now,createdBy:decoded.uid});
            tx.create(db.collection("platformAudit").doc(),{action:"MASTER_CREATE_RESELLER",resellerId:resellerRef.id,code:candidate,actorUid:decoded.uid,createdAt:now});
            return true;
          });
          if(created){code=candidate;break;}
        }
        if(!code)return res.status(503).json({error:"reseller_code_generation_failed"});
        return res.status(201).json({ok:true,reseller:{id:resellerRef.id,name,email,phone,code,active:true,commissionPercent:20,commissionLimit:10}});
      }
      if(operation==="setActive"){
        const resellerId=String(req.body?.resellerId||""),active=req.body?.active;
        if(!/^[A-Za-z0-9_-]{5,128}$/.test(resellerId)||typeof active!=="boolean")return res.status(400).json({error:"invalid_reseller"});
        const ref=db.collection("resellers").doc(resellerId);
        await db.runTransaction(async tx=>{
          const snap=await tx.get(ref);if(!snap.exists)throw Error("reseller_not_found");
          const code=String(snap.data()?.code||"");
          tx.update(ref,{active,updatedAt:FieldValue.serverTimestamp(),updatedBy:decoded.uid});
          if(code)tx.set(db.collection("resellerCodes").doc(code),{active,updatedAt:FieldValue.serverTimestamp()},{merge:true});
          tx.create(db.collection("platformAudit").doc(),{action:"MASTER_SET_RESELLER_STATUS",resellerId,active,actorUid:decoded.uid,createdAt:FieldValue.serverTimestamp()});
        });
        return res.status(200).json({ok:true,active});
      }
      if(operation==="markCommissionPaid"){
        const commissionId=String(req.body?.commissionId||"");
        if(!/^[A-Za-z0-9_-]{5,128}$/.test(commissionId))return res.status(400).json({error:"invalid_commission"});
        const ref=db.collection("resellerCommissions").doc(commissionId);
        await db.runTransaction(async tx=>{
          const snap=await tx.get(ref);
          if(!snap.exists)throw Error("commission_not_found");
          if(snap.data()?.status!=="pending")throw Error("commission_not_pending");
          tx.update(ref,{status:"paid",paidOutAt:FieldValue.serverTimestamp(),paidOutBy:decoded.uid});
          tx.create(db.collection("platformAudit").doc(),{action:"MASTER_MARK_RESELLER_COMMISSION_PAID",commissionId,actorUid:decoded.uid,createdAt:FieldValue.serverTimestamp()});
        });
        return res.status(200).json({ok:true});
      }
      return res.status(400).json({error:"invalid_reseller_operation"});
    }
    if(actionName==="ownerReferral"){
      res.setHeader("Cache-Control","private, no-store");
      const db=getFirestore(),restaurantId=String(req.method==="GET"?req.query?.restaurantId||"":req.body?.restaurantId||"");
      if(!/^[A-Za-z0-9_-]{5,128}$/.test(restaurantId))return res.status(400).json({error:"invalid_restaurant"});
      const restaurantRef=db.collection("restaurants").doc(restaurantId);
      const [store,member,linked]=await Promise.all([
        restaurantRef.get(),
        restaurantRef.collection("members").doc(decoded.uid).get(),
        db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(restaurantId).get()
      ]);
      const isOwner=store.exists&&store.data()?.ownerUid===decoded.uid;
      const isLinkedOwner=member.exists&&member.data()?.active===true&&member.data()?.role==="owner"&&linked.exists&&linked.data()?.active===true&&linked.data()?.role==="owner";
      if(!isOwner&&!isLinkedOwner)return res.status(403).json({error:"owner_only"});
      const resellerRef=db.collection("resellers").doc("owner_"+restaurantId);
      if(req.method==="POST"){
        if(req.body?.operation!=="create")return res.status(400).json({error:"invalid_owner_referral_operation"});
        if(decoded.email_verified!==true)return res.status(403).json({error:"email_not_verified"});
        const existing=await resellerRef.get();
        if(existing.exists){
          if(existing.data()?.ownerUid!==decoded.uid||existing.data()?.restaurantId!==restaurantId)return res.status(409).json({error:"reseller_already_linked"});
          return res.status(200).json({ok:true,reseller:{id:existing.id,...existing.data()}});
        }
        let createdReseller=null;
        for(let attempt=0;attempt<8&&!createdReseller;attempt++){
          const candidate="DISHY-"+randomBytes(4).toString("hex").toUpperCase(),codeRef=db.collection("resellerCodes").doc(candidate);
          const result=await db.runTransaction(async tx=>{
            const [codeSnap,resellerSnap]=await Promise.all([tx.get(codeRef),tx.get(resellerRef)]);
            if(resellerSnap.exists)return {existing:{id:resellerSnap.id,...resellerSnap.data()}};
            if(codeSnap.exists)return null;
            const now=FieldValue.serverTimestamp(),name=String(store.data()?.name||"Proprietário Dishy").slice(0,100);
            const reseller={name,email:String(decoded.email||"").slice(0,254),phone:String(store.data()?.phone||"").slice(0,20),code:candidate,active:true,commissionPercent:20,commissionLimit:10,ownerUid:decoded.uid,restaurantId,createdAt:now,createdBy:decoded.uid};
            tx.create(codeRef,{resellerId:resellerRef.id,active:true,createdAt:now});
            tx.create(resellerRef,reseller);
            tx.create(db.collection("platformAudit").doc(),{action:"OWNER_CREATE_RESELLER_CODE",resellerId:resellerRef.id,restaurantId,code:candidate,actorUid:decoded.uid,createdAt:now});
            return {created:{id:resellerRef.id,name,email,phone,code:candidate,active:true,commissionPercent:20,commissionLimit:10,ownerUid:decoded.uid,restaurantId}};
          });
          createdReseller=result?.created||result?.existing||null;
        }
        if(!createdReseller)return res.status(503).json({error:"reseller_code_generation_failed"});
        return res.status(201).json({ok:true,reseller:createdReseller});
      }
      if(req.method!=="GET")return res.status(405).json({error:"method_not_allowed"});
      const resellerSnap=await resellerRef.get();
      if(!resellerSnap.exists)return res.status(200).json({reseller:null,referrals:[],commissions:[]});
      if(resellerSnap.data()?.ownerUid!==decoded.uid||resellerSnap.data()?.restaurantId!==restaurantId)return res.status(403).json({error:"owner_only"});
      const [referralDocs,commissionDocs]=await Promise.all([
        db.collection("restaurants").where("resellerId","==",resellerRef.id).limit(2000).get(),
        db.collection("resellerCommissions").where("resellerId","==",resellerRef.id).limit(1000).get()
      ]);
      const iso=value=>value?.toDate?.()?.toISOString?.()||(value instanceof Date?value.toISOString():null);
      const referrals=referralDocs.docs.map(d=>({id:d.id,name:d.data()?.name||"",createdAt:iso(d.data()?.createdAt),status:d.data()?.status||"active"})).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
      const commissions=commissionDocs.docs.map(d=>({id:d.id,...d.data(),paidAt:iso(d.data()?.paidAt),paidOutAt:iso(d.data()?.paidOutAt),createdAt:iso(d.data()?.createdAt)})).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
      return res.status(200).json({reseller:{id:resellerSnap.id,...resellerSnap.data()},referrals,commissions});
    }
    if(actionName==="masterSalesOverview"){
      if(req.method!=="GET")return res.status(405).json({error:"method_not_allowed"});
      res.setHeader("Cache-Control","private, no-store");
      const db=getFirestore(),master=await db.collection("platformAdmins").doc(decoded.uid).get();
      if(master.data()?.active!==true)return res.status(403).json({error:"master_access_denied"});
      const period=saoPauloMonthWindow(),restaurantDocs=await db.collection("restaurants").get(),totals=new Map();
      // Consulta cada subcoleção sem collectionGroup: evita índice global e inclui pedidos legados com data recuperável.
      for(let offset=0;offset<restaurantDocs.docs.length;offset+=20){
        const batch=restaurantDocs.docs.slice(offset,offset+20);
        const orderSnaps=await Promise.all(batch.map(doc=>doc.ref.collection("orders").get()));
        for(let i=0;i<batch.length;i++){
          const restaurantId=batch[i].id,current={restaurantId,grossCents:0,orderCount:0};
          for(const orderDoc of orderSnaps[i].docs){const order=orderDoc.data()||{};if(!orderBelongsToPeriod(order,period)||!isConfirmedSale(order))continue;current.grossCents+=Number(order.totalCents);current.orderCount++}
          if(current.orderCount)totals.set(restaurantId,current);
        }
      }
      const monthStart=period.start;
      const [invoiceDocs,billingRestaurantDocs]=await Promise.all([db.collection("revenueMonthlyInvoices").limit(1000).get(),db.collection("restaurants").limit(2000).get()]);
      const restaurantNames=new Map(billingRestaurantDocs.docs.map(d=>[d.id,String(d.data()?.name||d.id)]));
      const billing=invoiceDocs.docs.map(d=>{const x=d.data()||{};return {id:d.id,restaurantId:x.restaurantId||"",restaurantName:restaurantNames.get(x.restaurantId)||x.restaurantId||"",periodKey:x.periodKey||"",planName:x.planName||"",grossCents:Number(x.grossCents)||0,priceCents:Number(x.priceCents)||0,dueAtMs:Number(x.dueAtMs)||0,status:x.status||"unknown",paymentMethod:x.paymentMethod||"",paidAt:x.paidAt?.toDate?.()?.toISOString?.()||null}}).sort((a,b)=>String(b.periodKey).localeCompare(String(a.periodKey))||String(a.restaurantName).localeCompare(String(b.restaurantName),"pt-BR"));
      return res.status(200).json({monthStart:monthStart.toISOString(),sales:[...totals.values()],billing});
    }
    const gatedActions={posTapSettings:"PDV",posSale:"PDV",pointTerminals:"PDV",pointSelectTerminal:"PDV",addEmployee:"Funcionários e permissões",setEmployeePermissions:"Funcionários e permissões",shifts:"Equipe em serviço",shift:"Equipe em serviço"};
    if(gatedActions[actionName]){
      const rid=String(req.method==="GET"?req.query?.restaurantId||"":req.body?.restaurantId||"");
      if(!/^[A-Za-z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const membership=await getFirestore().collection("restaurants").doc(rid).collection("members").doc(decoded.uid).get();
      if(!membership.exists||membership.data()?.active!==true)return res.status(403).json({error:"access_denied"});
      const capabilities=await getRestaurantPlanModules(getFirestore(),rid);
      if(!capabilities.modules.includes(gatedActions[actionName]))return res.status(403).json({error:"plan_module_not_included"});
    }

    // Suporte Dishy: fila privada por API autenticada; nenhum acesso direto do cliente à coleção Master.
    const supportAction=String(req.method==="GET"?req.query?.action||"":req.body?.action||"");
    if(["supportTenant","supportCreate","supportMaster","supportMasterSave","supportMasterStatus"].includes(supportAction)){
      res.setHeader("Cache-Control","private, no-store");
      const database=getFirestore(),now=Date.now();
      if(decoded.email_verified!==true)return res.status(403).json({error:"email_not_verified"});
      if(supportAction.startsWith("supportMaster")){
        const admin=await database.collection("platformAdmins").doc(decoded.uid).get();
        if(admin.data()?.active!==true)return res.status(403).json({error:"master_only"});
        if(supportAction==="supportMaster"){
          if(req.method!=="GET")return res.status(405).json({error:"method_not_allowed"});
          const [cases,config]=await Promise.all([
            database.collection("platformSupportRequests").orderBy("createdAt","desc").limit(100).get(),
            database.doc("platformSettings/support").get()
          ]);
          const items=cases.docs.map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate?.()?.toISOString?.()||null,updatedAt:d.data().updatedAt?.toDate?.()?.toISOString?.()||null}));
          return res.status(200).json({items,unread:items.filter(x=>x.status==="new").length,whatsapp:config.data()?.whatsapp||""});
        }
        if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
        if(supportAction==="supportMasterSave"){
          let whatsapp=String(req.body.whatsapp||"").replace(/\D/g,"");
          if(whatsapp&&/^\d{10,11}$/.test(whatsapp))whatsapp="55"+whatsapp;
          if(whatsapp&&!/^55\d{10,11}$/.test(whatsapp))return res.status(400).json({error:"invalid_whatsapp"});
          await database.doc("platformSettings/support").set({whatsapp,updatedBy:decoded.uid,updatedAt:FieldValue.serverTimestamp()},{merge:true});
          return res.status(200).json({ok:true,whatsapp});
        }
        if(supportAction==="supportMasterStatus"){
          const caseId=String(req.body.id||""),status=String(req.body.status||"");
          if(!/^[A-Za-z0-9_-]{8,128}$/.test(caseId)||!["new","in_progress","resolved"].includes(status))return res.status(400).json({error:"invalid_request"});
          const ticket=database.collection("platformSupportRequests").doc(caseId);
          if(!(await ticket.get()).exists)return res.status(404).json({error:"request_not_found"});
          await ticket.update({status,updatedBy:decoded.uid,updatedAt:FieldValue.serverTimestamp()});
          return res.status(200).json({ok:true});
        }
      }
      const rid=String(req.method==="GET"?req.query.restaurantId||"":req.body?.restaurantId||"");
      if(!/^[A-Za-z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const restaurant=database.collection("restaurants").doc(rid);
      const [store,member,linked]=await Promise.all([
        restaurant.get(),restaurant.collection("members").doc(decoded.uid).get(),
        database.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(rid).get()
      ]);
      if(!store.exists)return res.status(404).json({error:"restaurant_not_found"});
      const owner=store.data()?.ownerUid===decoded.uid;
      const responsible=member.exists&&member.data()?.active===true&&["owner","manager"].includes(member.data()?.role)&&linked.exists&&linked.data()?.active===true;
      if(!owner&&!responsible)return res.status(403).json({error:"support_access_denied"});
      if(supportAction==="supportTenant"){
        if(req.method!=="GET")return res.status(405).json({error:"method_not_allowed"});
        const [config,tickets]=await Promise.all([
          database.doc("platformSettings/support").get(),
          database.collection("platformSupportRequests").where("restaurantId","==",rid).limit(60).get()
        ]);
        const items=tickets.docs.map(d=>({id:d.id,status:d.data().status||"new",subject:d.data().subject||"",createdAt:d.data().createdAt?.toDate?.()?.toISOString?.()||null})).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
        return res.status(200).json({whatsapp:config.data()?.whatsapp||"",items:items.slice(0,20)});
      }
      if(supportAction==="supportCreate"){
        if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
        const subject=String(req.body.subject||"").trim(),message=String(req.body.message||"").trim(),kind=String(req.body.kind||"");
        const contact=String(req.body.contact||"").trim().slice(0,30);
        if(subject.length<5||subject.length>120||message.length<15||message.length>2000||!["setup","menu","payments","orders","deliveries","other"].includes(kind))return res.status(400).json({error:"invalid_support_request"});
        if(contact&&(!/^\+?[\d\s().-]+$/.test(contact)||contact.replace(/\D/g,"").length<10||contact.replace(/\D/g,"").length>13))return res.status(400).json({error:"invalid_contact"});
        const cooldown=database.collection("supportSubmissionCooldown").doc(decoded.uid+"_"+rid),ticket=database.collection("platformSupportRequests").doc();
        try{
          await database.runTransaction(async tx=>{
            const last=await tx.get(cooldown);
            if(last.exists&&now-Number(last.data()?.lastAtMs||0)<120000)throw Error("support_rate_limited");
            tx.set(cooldown,{lastAtMs:now});
            tx.create(ticket,{restaurantId:rid,restaurantName:String(store.data()?.name||"Estabelecimento").slice(0,100),userUid:decoded.uid,email:String(decoded.email||"").slice(0,254),contact,kind,subject,message,status:"new",createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
          });
        }catch(e){if(e.message==="support_rate_limited")return res.status(429).json({error:"support_rate_limited"});throw e;}
        return res.status(201).json({ok:true,requestId:ticket.id});
      }
    }
    if((req.method==="GET"&&req.query?.action==="posTapSettings")||(req.method==="POST"&&req.body?.action==="posTapSettings")){
      const rid=String(req.method==="GET"?req.query.restaurantId:req.body.restaurantId||"");
      if(!/^[A-Za-z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const restaurant=getFirestore().collection("restaurants").doc(rid);
      const [rs,member,access,tap]=await Promise.all([restaurant.get(),restaurant.collection("members").doc(decoded.uid).get(),getFirestore().collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(rid).get(),restaurant.collection("settings").doc("nfcTap").get()]);
      if(!rs.exists)return res.status(404).json({error:"restaurant_not_found"});
      const owner=rs.data().ownerUid===decoded.uid||(member.exists&&member.data().active===true&&member.data().role==="owner");
      const operator=member.exists&&member.data().active===true&&access.exists&&access.data().active===true&&(member.data().permissions||[]).includes("PDV");
      if(!owner&&!operator)return res.status(403).json({error:"access_denied"});
      if(req.method==="GET"){const [mpCfg,infCfg]=await Promise.all([restaurant.collection("privateIntegrations").doc("mercadoPago").get(),restaurant.collection("privateIntegrations").doc("infinitepay").get()]);return res.status(200).json({enabled:tap.data()?.enabled===true,handle:tap.data()?.handle||"",pixProviders:{mercado_pago:!!mpCfg.data()?.encryptedAccessToken,infinitepay:!!infCfg.data()?.encryptedApiKey}})}
      if(!owner)return res.status(403).json({error:"owner_only"});
      const handle=String(req.body.handle||"").trim(),enabled=req.body.enabled===true;
      if((enabled&&!/^[A-Za-z0-9_.-]{2,64}$/.test(handle))||handle.length>64)return res.status(400).json({error:"invalid_tap_handle"});
      await tap.ref.set({handle,enabled,updatedBy:decoded.uid,updatedAt:FieldValue.serverTimestamp()},{merge:true});
      return res.status(200).json({ok:true,enabled,handle,pagbankReady:false});
    }
    if(req.method==="POST"&&req.body?.action==="posTapConfirm"){
      const rid=String(req.body.restaurantId||""),orderId=String(req.body.orderId||""),nsu=String(req.body.nsu||"").trim();
      if(!/^[A-Za-z0-9_-]{5,128}$/.test(rid)||!/^[A-Za-z0-9_-]{5,128}$/.test(orderId)||!/^[A-Za-z0-9_-]{5,100}$/.test(nsu)||req.body.verifiedInApp!==true)return res.status(400).json({error:"invalid_tap_confirmation"});
      const db=getFirestore(),restaurant=db.collection("restaurants").doc(rid),orderRef=restaurant.collection("orders").doc(orderId);
      const [rs,member,access]=await Promise.all([restaurant.get(),restaurant.collection("members").doc(decoded.uid).get(),db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(rid).get()]);
      if(!rs.exists)return res.status(404).json({error:"restaurant_not_found"});
      const owner=rs.data().ownerUid===decoded.uid||(member.exists&&member.data().active===true&&member.data().role==="owner");
      const operator=member.exists&&member.data().active===true&&access.exists&&access.data().active===true&&(member.data().permissions||[]).includes("PDV");
      if(!owner&&!operator)return res.status(403).json({error:"access_denied"});
      try{await db.runTransaction(async tx=>{const snap=await tx.get(orderRef);const o=snap.data();if(!snap.exists||o.source!=="POS"||o.paymentMethod!=="NFC_INFINITE_TAP"||o.paymentStatus!=="PENDING"||o.status!=="PENDING_PAYMENT")throw Error("invalid_tap_order_state");tx.update(orderRef,{paymentStatus:"PAID",status:o.requiresPreparation===false?"READY":"RECEIVED",paidAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp(),nfcApprovalReference:nsu,nfcConfirmedBy:decoded.uid,nfcConfirmationMode:"MANUAL_MERCHANT_VERIFICATION"})})}catch(e){return res.status(409).json({error:e.message==="invalid_tap_order_state"?e.message:"tap_confirmation_failed"})}
      return res.status(200).json({ok:true,orderId});
    }
    if(req.method==="POST"&&req.body?.action==="posSale"){
      const body=req.body||{},rid=String(body.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const db=getFirestore(),restaurant=db.collection("restaurants").doc(rid);
      const [restaurantSnap,member,access]=await Promise.all([restaurant.get(),restaurant.collection("members").doc(decoded.uid).get(),db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(rid).get()]);
      if(!restaurantSnap.exists)return res.status(404).json({error:"restaurant_not_found"});
      const isOwner=restaurantSnap.data().ownerUid===decoded.uid||(member.exists&&member.data().active===true&&member.data().role==="owner");
      const isMember=member.exists&&member.data().active===true&&access.exists&&access.data().active===true;
      if(!isOwner&&!isMember)return res.status(403).json({error:"access_denied"});
      if(restaurantSnap.data().status!=="active")return res.status(403).json({error:"restaurant_suspended"});
      const entitlement=await restaurantMayReceiveOrders(db,rid);
      if(!entitlement.allowed)return res.status(403).json({error:entitlement.error});
      if(!(await getRestaurantPlanModules(db,rid)).modules.includes("PDV"))return res.status(403).json({error:"plan_module_not_included"});
      if(!isOwner){const perms=member.data()?.permissions||[];if(!Array.isArray(perms)||!perms.includes("PDV"))return res.status(403).json({error:"pos_permission_required"})}
      const method=String(body.paymentMethod||"");
      if(!["CASH","CARD_ON_DELIVERY","PIX","NFC_INFINITE_TAP"].includes(method))return res.status(400).json({error:"pos_payment_not_supported"});
      const payCfg=await restaurant.collection("settings").doc("public").get();
      if(method!=="NFC_INFINITE_TAP"&&!enabledPaymentMethods(payCfg.data()?.paymentMethods).includes(method))return res.status(400).json({error:"payment_method_disabled"});
      const tapCfg=method==="NFC_INFINITE_TAP"?(await restaurant.collection("settings").doc("nfcTap").get()).data():null;
      if(method==="NFC_INFINITE_TAP"&&(tapCfg?.enabled!==true||!/^[A-Za-z0-9_.-]{2,64}$/.test(String(tapCfg?.handle||""))))return res.status(409).json({error:"nfc_not_configured"});
      const raw=Array.isArray(body.items)?body.items:[];
      if(!raw.length||raw.length>40)return res.status(400).json({error:"invalid_items"});
      const requests=[];
      for(const item of raw){const id=String(item.productId||""),qty=Number(item.quantity);if(!/^[a-zA-Z0-9_-]{5,128}$/.test(id)||!Number.isInteger(qty)||qty<1||qty>99)return res.status(400).json({error:"invalid_item"});requests.push({id,qty,pizzaSelection:item.pizzaSelection||null,optionSelection:item.optionSelection||null})}
      const entries=await Promise.all([...new Set(requests.map(x=>x.id))].map(id=>restaurant.collection("products").doc(id).get()));
      const byId=new Map(entries.map(x=>[x.id,x]));const items=[];let totalCents=0;
      for(const request of requests){const snap=byId.get(request.id),p=snap?.data();if(!snap?.exists||p.active===false||p.available===false)return res.status(409).json({error:"product_unavailable"});let price=Number(p.priceCents),options=[],pizzaSelection=null;
        if(p.productType==="pizza"&&p.pizzaConfig){const c=p.pizzaConfig,sel=request.pizzaSelection,si=sel?.sizeIndex,quarters=sel?.quarterIndices,ci=sel?.crustIndex,extra=sel?.extrasIndices||[];if(!Number.isInteger(si)||si<0||si>=c.sizes.length||!Array.isArray(quarters)||quarters.length!==4||!Array.isArray(extra)||extra.length>30||new Set(extra).size!==extra.length||new Set(quarters).size>Number(c.sizes[si].maxFlavors||1))return res.status(400).json({error:"invalid_pizza_selection"});const prices=[];for(const fi of quarters){if(!Number.isInteger(fi)||fi<0||fi>=c.flavors.length)return res.status(400).json({error:"invalid_pizza_flavor"});const v=c.flavors[fi].pricesBySize?.[si];if(!Number.isSafeInteger(v)||v<0)return res.status(400).json({error:"invalid_pizza_price"});prices.push(v)}let crust=null;if(ci!==null&&ci!==undefined){if(!Number.isInteger(ci)||ci<0||ci>=(c.crusts||[]).length)return res.status(400).json({error:"invalid_pizza_crust"});crust=c.crusts[ci]}let extrasCents=0;for(const ei of extra){if(!Number.isInteger(ei)||ei<0||ei>=(c.extras||[]).length)return res.status(400).json({error:"invalid_pizza_extra"});extrasCents+=Number(c.extras[ei].priceCents||0)}price=(c.pricingRule==="average"?Math.round(prices.reduce((a,b)=>a+b,0)/4):Math.max(...prices))+Number(c.sizes[si].priceCents||0)+Number(crust?.priceCents||0)+extrasCents;pizzaSelection={sizeIndex:si,quarterIndices:quarters,crustIndex:ci??null,extrasIndices:extra};options=[{group:"Tamanho",name:c.sizes[si].name},...quarters.map((fi,i)=>({group:"Fatia "+(i+1),name:c.flavors[fi].name})),...(crust?[{group:"Borda",name:crust.name}]:[]),...extra.map(i=>({group:"Adicional",name:c.extras[i].name}))]}
        else if(request.pizzaSelection)return res.status(400).json({error:"invalid_pizza_product"});
        if(!pizzaSelection&&Array.isArray(p.optionGroups)&&p.optionGroups.length){const groups=p.optionGroups,chosen=request.optionSelection;if(!Array.isArray(chosen)||chosen.length!==groups.length)return res.status(400).json({error:"invalid_option_selection"});const sizeIndex=p.productType==="marmita"?chosen[0]?.[0]:null;if(p.productType==="marmita"&&sizeIndex!=null&&Number(groups[0]?.options?.[sizeIndex]?.priceCents||0)>0)price=0;for(let gi=0;gi<groups.length;gi++){const g=groups[gi],indices=chosen[gi],limit=p.productType==="marmita"&&gi>0&&sizeIndex!=null?Number(g.limitsBySize?.[sizeIndex]??g.max??1):Number(g.max??1),minimum=Math.max(Number(g.min||0),g.required?1:0);if(!Array.isArray(indices)||indices.length<minimum||indices.length>limit||indices.some(i=>!Number.isInteger(i)||i<0||i>=(g.options||[]).length)||(!g.allowRepeat&&new Set(indices).size!==indices.length))return res.status(400).json({error:"invalid_option_selection"});for(const i of indices){const o=g.options[i],amount=Number(o.priceCents||0);if(!Number.isSafeInteger(amount)||amount<0)return res.status(409).json({error:"invalid_option_price"});price+=amount;options.push({group:g.name,name:o.name,priceCents:amount})}}}
        else if(request.optionSelection)return res.status(400).json({error:"invalid_option_product"});
        if(!Number.isSafeInteger(price)||price<0)return res.status(409).json({error:"invalid_product_price"});const quantity=request.qty;items.push({productId:snap.id,name:String(p.name||"Produto").slice(0,120),quantity,qty:quantity,unitPriceCents:price,priceCents:price,totalCents:price*quantity,...(pizzaSelection?{pizzaSelection}:{}),...(options.length?{options}:{})});totalCents+=price*quantity}
      if(totalCents<=0||totalCents>100000000)return res.status(400).json({error:"invalid_total"});
      const cashReceived=method==="CASH"?body.cashReceivedCents:undefined;
      if(cashReceived!==undefined&&(!Number.isSafeInteger(cashReceived)||cashReceived<totalCents||cashReceived>99999999999))return res.status(400).json({error:"invalid_cash_received"});
      const ref=restaurant.collection("orders").doc(),now=FieldValue.serverTimestamp();
      const ready=items.every(item=>{const p=entries.find(d=>d.id===item.productId).data();return p.requiresPreparation===false});
      const needsPayment=method==="PIX"||method==="NFC_INFINITE_TAP";const status=needsPayment?"PENDING_PAYMENT":ready?"READY":"RECEIVED";
      if(method==="NFC_INFINITE_TAP"){try{buildInfiniteTapLink({amountCents:totalCents,orderId:ref.id,handle:tapCfg.handle,paymentMethod:String(body.tapKind||"debit"),installments:Number(body.tapInstallments||1),ios:body.tapIOS===true})}catch(e){return res.status(400).json({error:e.message})}}
      await ref.create({...((cashReceived!==undefined)?{cashReceivedCents:cashReceived,cashChangeCents:cashReceived-totalCents}:{}),code:"PDV-"+ref.id.slice(0,6).toUpperCase(),number:"PDV-"+ref.id.slice(0,6).toUpperCase(),channel:"PICKUP",source:"POS",customer:{name:String(body.customerName||"Balcão").trim().slice(0,80)||"Balcão",phone:""},customerSnapshot:{name:String(body.customerName||"Balcão").trim().slice(0,80)||"Balcão"},customerName:String(body.customerName||"Balcão").trim().slice(0,80)||"Balcão",items,totalCents,subtotalCents:totalCents,deliveryFeeCents:0,paymentMethod:method,paymentStatus:needsPayment?"PENDING":"PAID",status,requiresPreparation:!ready,createdAt:now,updatedAt:now,...(!needsPayment?{paidAt:now}:{}),createdBy:decoded.uid,notes:String(body.notes||"").slice(0,500)});
      if(method==="NFC_INFINITE_TAP"){
        try{const deeplink=buildInfiniteTapLink({amountCents:totalCents,orderId:ref.id,handle:tapCfg.handle,paymentMethod:String(body.tapKind||"debit"),installments:Number(body.tapInstallments||1),ios:body.tapIOS===true});return res.status(201).json({ok:true,orderId:ref.id,code:"PDV-"+ref.id.slice(0,6).toUpperCase(),totalCents,tap:{deeplink,provider:"infinitepay"}})}catch(e){await ref.update({paymentStatus:"ERROR",paymentError:e.message});return res.status(400).json({error:e.message,orderId:ref.id})}
      }
      if(method==="PIX"){
        const selectedPixProvider=body.pixProvider==null?"":String(body.pixProvider);
        if(selectedPixProvider&&!["mercado_pago","infinitepay"].includes(selectedPixProvider))return res.status(400).json({error:"invalid_pix_provider"});
        const pixProvider=selectedPixProvider||payCfg.data()?.paymentProviders?.PIX||"mercado_pago";
        if(pixProvider==="infinitepay"){
          try{
            const payment=await createInfiniteCheckout({db,restaurantId:rid,orderId:ref.id,slug:"",number:"PDV-"+ref.id.slice(0,6).toUpperCase(),totalCents,name:String(body.customerName||"Balcão").trim()||"Balcão",returnTo:"pos",paymentMethods:["pix"]});
            await ref.update({provider:"infinitepay",providerOrderNsu:payment.orderNsu,updatedAt:FieldValue.serverTimestamp()});
            return res.status(201).json({ok:true,orderId:ref.id,code:"PDV-"+ref.id.slice(0,6).toUpperCase(),totalCents,payment:{type:"INFINITEPAY",checkoutUrl:payment.checkoutUrl}});
          }catch(e){
            await ref.update({paymentStatus:"ERROR",paymentError:String(e.message).slice(0,120),updatedAt:FieldValue.serverTimestamp()}).catch(()=>{});
            return res.status(502).json({error:e.message==="infinitepay_not_configured"?"infinitepay_not_configured":"infinitepay_checkout_failed",orderId:ref.id});
          }
        }
        try{
          const cfg=(await restaurant.collection("privateIntegrations").doc("mercadoPago").get()).data(),key=process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
          if(!cfg?.encryptedAccessToken||!/^[a-fA-F0-9]{64}$/.test(key||""))throw Error("payment_not_configured");
          const decipher=createDecipheriv("aes-256-gcm",Buffer.from(key,"hex"),Buffer.from(cfg.iv,"base64"));decipher.setAuthTag(Buffer.from(cfg.authTag,"base64"));
          const token=Buffer.concat([decipher.update(Buffer.from(cfg.encryptedAccessToken,"base64")),decipher.final()]).toString("utf8");
          const base=process.env.PAYMENT_PUBLIC_HOST||process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.VERCEL_URL;
          const webhook=base?"https://"+String(base).replace(/^https?:\/\//,"").replace(/\/$/,"")+"/api/create-order?action=payment-status&restaurantId="+encodeURIComponent(rid):null;
          const payload={transaction_amount:totalCents/100,description:"Venda PDV "+ref.id.slice(0,6),payment_method_id:"pix",payer:{email:"pdv-"+ref.id+"@example.com",first_name:"Balcao"},external_reference:rid+":"+ref.id,...(webhook?{notification_url:webhook}:{})};
          const response=await fetch("https://api.mercadopago.com/v1/payments",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Idempotency-Key":ref.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
          const mp=await response.json(),data=mp.point_of_interaction?.transaction_data||{};
          if(!response.ok||!data.qr_code||!mp.id)throw Error("pix_creation_failed");
          await ref.update({provider:"mercado_pago",providerPaymentId:String(mp.id),updatedAt:FieldValue.serverTimestamp()});
          return res.status(201).json({ok:true,orderId:ref.id,code:"PDV-"+ref.id.slice(0,6).toUpperCase(),totalCents,payment:{qrCode:data.qr_code,qrCodeBase64:data.qr_code_base64||null}});
        }catch(e){await ref.update({paymentStatus:"ERROR",paymentError:String(e.message).slice(0,100)}).catch(()=>{});return res.status(502).json({error:e.message==="payment_not_configured"?"payment_not_configured":"pix_creation_failed",orderId:ref.id})}
      }
      return res.status(201).json({ok:true,orderId:ref.id,code:"PDV-"+ref.id.slice(0,6).toUpperCase(),totalCents,ready});

    }
    if(actionName==="scratchFidelity"){
      res.setHeader("Cache-Control","private, no-store");
      const restaurantId=String(req.method==="GET"?req.query?.restaurantId||"":req.body?.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId))return res.status(400).json({error:"invalid_restaurant"});
      const db=getFirestore(),restaurantRef=db.collection("restaurants").doc(restaurantId);
      const [restaurant,member,linked]=await Promise.all([restaurantRef.get(),restaurantRef.collection("members").doc(decoded.uid).get(),db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(restaurantId).get()]);
      if(!restaurant.exists)return res.status(404).json({error:"restaurant_not_found"});
      const owner=restaurant.data()?.ownerUid===decoded.uid||(member.exists&&member.data()?.active===true&&member.data()?.role==="owner"&&linked.exists&&linked.data()?.active===true&&linked.data()?.role==="owner");
      if(!owner)return res.status(403).json({error:"owner_only"});
      const ref=restaurantRef.collection("settings").doc("scratchFidelity");
      if(req.method==="GET"){const snap=await ref.get();return res.status(200).json({campaign:snap.exists?snap.data():null})}
      if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
      const input=req.body?.campaign||{},thresholdCents=Number(input.thresholdCents),validityDays=Number(input.validityDays||30),prizes=Array.isArray(input.prizes)?input.prizes:[];
      if(!Number.isSafeInteger(thresholdCents)||thresholdCents<100||thresholdCents>100000000||!Number.isInteger(validityDays)||validityDays<1||validityDays>365||prizes.length<1||prizes.length>30)return res.status(400).json({error:"invalid_campaign"});
      const allowedTypes=["percent","discount","cashback","free_delivery","product","none"];
      const cleanPrizes=[];
      for(const p of prizes){
        const id=String(p.id||""),name=String(p.name||"").trim(),type=String(p.type||""),value=Number(p.value||0),stock=Number(p.stock||0),weight=Number(p.weight||0);
        if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||!name||name.length>100||!allowedTypes.includes(type)||!Number.isFinite(value)||value<0||value>10000000||!Number.isInteger(stock)||stock<0||stock>1000000||!Number.isFinite(weight)||weight<0||weight>100000)return res.status(400).json({error:"invalid_prize"});
        if(type==="percent"&&value>100)return res.status(400).json({error:"invalid_prize"});
        const minimumSubtotalCents=Number(p.minimumSubtotalCents??5000);if(!Number.isSafeInteger(minimumSubtotalCents)||minimumSubtotalCents<0||minimumSubtotalCents>100000000)return res.status(400).json({error:"invalid_prize"});cleanPrizes.push({id,name,type,value,stock,weight,minimumSubtotalCents,enabled:p.enabled!==false,...(type==="product"?{productName:String(p.productName||"").trim().slice(0,100)}:{})});
      }
      const campaign={enabled:input.enabled===true,thresholdCents,validityDays,prizes:cleanPrizes,updatedAt:FieldValue.serverTimestamp(),updatedBy:decoded.uid};
      await ref.set(campaign,{merge:false});
      await restaurantRef.collection("audit").add({action:"OWNER_UPDATE_SCRATCH_FIDELITY",enabled:campaign.enabled,thresholdCents,actorUid:decoded.uid,createdAt:FieldValue.serverTimestamp()});
      return res.status(200).json({ok:true,campaign:{...campaign,updatedAt:new Date().toISOString()}});
    }
    if(actionName==="scratchCampaigns"){
      const db=getFirestore(),master=await db.collection("platformAdmins").doc(decoded.uid).get();
      if(master.data()?.active!==true)return res.status(403).json({error:"master_access_denied"});
      res.setHeader("Cache-Control","private, no-store");
      if(req.method==="GET"){
        const snap=await db.collection("platformScratchCampaigns").limit(2000).get();
        const campaigns=snap.docs.map(d=>({restaurantId:d.id,...d.data()}));
        return res.status(200).json({campaigns});
      }
      if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
      const restaurantId=String(req.body?.restaurantId||"");
      const enabled=req.body?.enabled;
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId)||typeof enabled!=="boolean")return res.status(400).json({error:"invalid_request"});
      const restaurantRef=db.collection("restaurants").doc(restaurantId),campaignRef=db.collection("platformScratchCampaigns").doc(restaurantId);
      const now=FieldValue.serverTimestamp();
      const campaign={restaurantId,enabled,eligibility:{pixSubtotalMinCents:5000,minProductQuantity:3,operator:"OR"},reward:{type:"guaranteed_discount",discountPercent:10,minimumSubtotalCents:5000},updatedAt:now,updatedBy:decoded.uid};
      try{
        await db.runTransaction(async tx=>{
          const restaurant=await tx.get(restaurantRef);
          if(!restaurant.exists)throw new Error("restaurant_not_found");
          tx.set(campaignRef,campaign,{merge:true});
          tx.create(restaurantRef.collection("audit").doc(),{action:"MASTER_SET_SCRATCH_CAMPAIGN",enabled,actorUid:decoded.uid,createdAt:now});
        });
      }catch(e){if(e.message==="restaurant_not_found")return res.status(404).json({error:"restaurant_not_found"});throw e}
      return res.status(200).json({ok:true,campaign:{...campaign,updatedAt:new Date().toISOString()}});
    }
    if((req.method==="GET"&&req.query.action==="platformBrand")||(req.method==="POST"&&req.body?.action==="platformBrand")){
      const admin=await getFirestore().doc("platformAdmins/"+decoded.uid).get();
      if(!admin.exists||admin.data().active!==true)return res.status(403).json({error:"master_only"});
      const ref=getFirestore().doc("platformSettings/branding");
      if(req.method==="GET"){const snap=await ref.get();return res.status(200).json({logoUrl:snap.data()?.logoUrl||"",bannerUrl:snap.data()?.bannerUrl||""})}
      const logoUrl=String(req.body.logoUrl||""),bannerUrl=String(req.body.bannerUrl||"");
      if([logoUrl,bannerUrl].some(v=>v&&(!/^https:\/\//i.test(v)||v.length>2048)))return res.status(400).json({error:"invalid_brand_url"});
      await ref.set({logoUrl,bannerUrl,updatedBy:decoded.uid,updatedAt:FieldValue.serverTimestamp()},{merge:true});
      return res.status(200).json({ok:true});
    }
    if((req.method==="GET"&&req.query.action==="pointTerminals")||(req.method==="POST"&&req.body?.action==="pointSelectTerminal")){
      const rid=String(req.method==="GET"?req.query.restaurantId:req.body?.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const restaurant=getFirestore().collection("restaurants").doc(rid);
      const [rs,member]=await Promise.all([restaurant.get(),restaurant.collection("members").doc(decoded.uid).get()]);
      if(!rs.exists)return res.status(404).json({error:"restaurant_not_found"});
      if(rs.data().ownerUid!==decoded.uid&&!(member.exists&&member.data().active===true&&member.data().role==="owner"))return res.status(403).json({error:"owner_only"});
      const integration=(await restaurant.collection("privateIntegrations").doc("mercadoPago").get()).data()||{};
      if(!integration.encryptedAccessToken)return res.status(409).json({error:"mercado_pago_not_connected"});
      const key=process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
      if(!/^[a-fA-F0-9]{64}$/.test(key||""))return res.status(503).json({error:"encryption_key_not_configured"});
      const decipher=createDecipheriv("aes-256-gcm",Buffer.from(key,"hex"),Buffer.from(integration.iv,"base64"));decipher.setAuthTag(Buffer.from(integration.authTag,"base64"));
      const token=Buffer.concat([decipher.update(Buffer.from(integration.encryptedAccessToken,"base64")),decipher.final()]).toString("utf8");
      const mp=await fetch("https://api.mercadopago.com/point/integration-api/devices",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
      const payload=await mp.json().catch(()=>({}));
      if(!mp.ok)return res.status(502).json({error:"point_devices_unavailable",providerStatus:mp.status});
      const terminals=(Array.isArray(payload.devices)?payload.devices:Array.isArray(payload)?payload:[]).map(d=>({id:String(d.id||""),name:String(d.name||d.id||""),status:String(d.status||"unknown")})).filter(d=>d.id);
      if(req.method==="GET"){
        const selected=(await restaurant.collection("privateIntegrations").doc("mercadoPagoPoint").get()).data()||{};
        return res.status(200).json({terminals,selectedTerminalId:selected.terminalId||null,enabled:false,reason:"awaiting_terminal_validation"});
      }
      const id=String(req.body.terminalId||"");
      if(!terminals.some(t=>t.id===id))return res.status(400).json({error:"terminal_not_in_account"});
      await restaurant.collection("privateIntegrations").doc("mercadoPagoPoint").set({terminalId:id,accountId:integration.accountId||"",enabled:false,validationStatus:"PENDING_HARDWARE_TEST",updatedBy:decoded.uid,updatedAt:FieldValue.serverTimestamp()},{merge:true});
      return res.status(200).json({ok:true,selectedTerminalId:id,enabled:false,validationStatus:"PENDING_HARDWARE_TEST"});
    }
    // InfinitePay (Checkout Integrado): chaves por estabelecimento, protegidas no servidor.
    if((req.method==="GET"&&req.query.action==="infinitepayCredentials")||(req.method==="POST"&&req.body?.action==="infinitepayCredentials")){
      const rid=String(req.method==="GET"?req.query.restaurantId:req.body.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const restaurant=getFirestore().collection("restaurants").doc(rid);
      const [restSnap,member]=await Promise.all([restaurant.get(),restaurant.collection("members").doc(decoded.uid).get()]);
      if(!restSnap.exists)return res.status(404).json({error:"restaurant_not_found"});
      if(restSnap.data().ownerUid!==decoded.uid&&!(member.exists&&member.data().active===true&&member.data().role==="owner"))return res.status(403).json({error:"owner_only"});
      const ref=restaurant.collection("privateIntegrations").doc("infinitepay");
      const current=(await ref.get()).data()||{};
      if(req.method==="GET")return res.status(200).json({configured:!!current.encryptedApiKey,handle:current.handle||"",lastConfiguredAt:current.updatedAt?.toDate?.()?.toISOString?.()||null});
      if(current.encryptedApiKey&&req.body.confirmReplace!==true)return res.status(409).json({error:"credentials_locked"});
      const handle=String(req.body.handle||"").replace(/^\$/,"").trim();
      const apiKey=String(req.body.apiKey||"").trim();
      if(!/^[A-Za-z0-9_.-]{2,80}$/.test(handle)||!/^inchk_[A-Za-z0-9_-]{10,}$/.test(apiKey))return res.status(400).json({error:"invalid_infinitepay_credentials"});
      const key=process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
      if(!/^[a-f0-9]{64}$/i.test(key||""))return res.status(503).json({error:"encryption_key_not_configured"});
      const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",Buffer.from(key,"hex"),iv);
      const encrypted=Buffer.concat([cipher.update(apiKey,"utf8"),cipher.final()]);
      await ref.set({provider:"infinitepay",handle,encryptedApiKey:encrypted.toString("base64"),iv:iv.toString("base64"),authTag:cipher.getAuthTag().toString("base64"),updatedAt:FieldValue.serverTimestamp(),updatedBy:decoded.uid});
      return res.status(200).json({ok:true,configured:true,handle,validation:"pending_real_payment"});
    }
    // Escolha independente de gateway para PIX e cartão; Mercado Pago continua padrão.
    if((req.method==="GET"&&req.query.action==="gatewaySelection")||(req.method==="POST"&&req.body?.action==="gatewaySelection")){
      const rid=String(req.method==="GET"?req.query.restaurantId:req.body.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const restaurant=getFirestore().collection("restaurants").doc(rid);
      const [restSnap,member,settings]=await Promise.all([restaurant.get(),restaurant.collection("members").doc(decoded.uid).get(),restaurant.collection("settings").doc("public").get()]);
      if(!restSnap.exists)return res.status(404).json({error:"restaurant_not_found"});
      if(restSnap.data().ownerUid!==decoded.uid&&!(member.exists&&member.data().active===true&&member.data().role==="owner"))return res.status(403).json({error:"owner_only"});
      const defaults={PIX:"mercado_pago",CARD_ONLINE:"mercado_pago"};
      if(req.method==="GET")return res.status(200).json({providers:{...defaults,...settings.data()?.paymentProviders}});
      const providers=req.body.providers;
      if(!providers||Object.keys(providers).sort().join(",")!=="CARD_ONLINE,PIX"||!Object.values(providers).every(v=>["mercado_pago","infinitepay"].includes(v)))return res.status(400).json({error:"invalid_payment_providers"});
      if(Object.values(providers).includes("infinitepay")){
       const cfg=(await restaurant.collection("privateIntegrations").doc("infinitepay").get()).data();
       if(!cfg?.encryptedApiKey)return res.status(409).json({error:"infinitepay_not_configured"});
      }
      if(Object.values(providers).includes("mercado_pago")){
       const cfg=(await restaurant.collection("privateIntegrations").doc("mercadoPago").get()).data();
       if(!cfg?.encryptedAccessToken)return res.status(409).json({error:"mercado_pago_not_configured"});
      }
      await restaurant.collection("settings").doc("public").set({paymentProviders:providers,paymentProvidersUpdatedBy:decoded.uid,paymentProvidersUpdatedAt:FieldValue.serverTimestamp()},{merge:true});
      return res.status(200).json({ok:true,providers});
    }
    // Formas de pagamento por estabelecimento: somente o proprietário pode alterar.
    if((req.method==="GET"&&req.query.action==="paymentOptions")||(req.method==="POST"&&req.body?.action==="paymentOptions")){
      const rid=String(req.method==="GET"?req.query.restaurantId:req.body?.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(rid))return res.status(400).json({error:"invalid_restaurant"});
      const base=getFirestore().collection("restaurants").doc(rid);
      const [restaurant,member]=await Promise.all([base.get(),base.collection("members").doc(decoded.uid).get()]);
      if(!restaurant.exists)return res.status(404).json({error:"restaurant_not_found"});
      if(restaurant.data().ownerUid!==decoded.uid&&!(member.exists&&member.data().active===true&&member.data().role==="owner"))return res.status(403).json({error:"owner_only"});
      const settings=base.collection("settings").doc("public");
      if(req.method==="GET"){const snap=await settings.get();return res.status(200).json({paymentMethods:enabledPaymentMethods(snap.data()?.paymentMethods)})}
      const methods=req.body.paymentMethods;
      if(!validPaymentMethods(methods))return res.status(400).json({error:"invalid_payment_methods"});
      await settings.set({paymentMethods:[...methods],paymentMethodsUpdatedBy:decoded.uid,paymentMethodsUpdatedAt:FieldValue.serverTimestamp()},{merge:true});
      return res.status(200).json({ok:true,paymentMethods:[...methods]});
    }
    if((req.method==="GET"&&req.query.action==="mpCredentials")||(req.method==="POST"&&req.body?.action==="mpCredentials")){
      const restaurantId=String(req.method==="GET"?req.query.restaurantId:req.body?.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId))return res.status(400).json({error:"invalid_restaurant"});
      const db=getFirestore(),restaurant=db.collection("restaurants").doc(restaurantId);
      const [member,restaurantSnap]=await Promise.all([restaurant.collection("members").doc(decoded.uid).get(),restaurant.get()]);
      if(!restaurantSnap.exists)return res.status(404).json({error:"restaurant_not_found"});
      if(restaurantSnap.data().ownerUid!==decoded.uid&&(!member.exists||member.data().active!==true||member.data().role!=="owner"))return res.status(403).json({error:"owner_only"});
      const ref=restaurant.collection("privateIntegrations").doc("mercadoPago");
      if(req.method==="GET"){
        const snap=await ref.get(),data=snap.data()||{};
        return res.status(200).json({configured:!!data.encryptedAccessToken,publicKey:data.publicKey||"",lastVerifiedAt:data.lastVerifiedAt?.toDate?.()?.toISOString?.()||null});
      }
      const current=await ref.get();
      if(current.exists&&current.data()?.encryptedAccessToken&&req.body.confirmReplace!==true)return res.status(409).json({error:"credentials_locked"});
      const accessToken=String(req.body.accessToken||"").trim(),publicKey=String(req.body.publicKey||"").trim();
      if(!/^APP_USR-[A-Za-z0-9-]{20,}$/.test(accessToken)||!/^APP_USR-[A-Za-z0-9-]{10,}$/.test(publicKey))return res.status(400).json({error:"invalid_production_credentials"});
      const keyHex=process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
      if(!/^[a-fA-F0-9]{64}$/.test(keyHex||""))return res.status(503).json({error:"encryption_key_not_configured"});
      const mp=await fetch("https://api.mercadopago.com/users/me",{headers:{Authorization:"Bearer "+accessToken},signal:AbortSignal.timeout(10000)});
      if(!mp.ok)return res.status(400).json({error:"mercado_pago_credentials_rejected"});
      const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",Buffer.from(keyHex,"hex"),iv);
      const encrypted=Buffer.concat([cipher.update(accessToken,"utf8"),cipher.final()]);
      await ref.set({provider:"mercado_pago",encryptedAccessToken:encrypted.toString("base64"),iv:iv.toString("base64"),authTag:cipher.getAuthTag().toString("base64"),publicKey,accountId:String((await mp.json()).id||""),lastVerifiedAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp(),updatedBy:decoded.uid});
      return res.status(200).json({ok:true,configured:true});
    }
    if((req.method==="GET"&&req.query.action==="shifts")||(req.method==="POST"&&req.body?.action==="shift")){
      const restaurantId=String(req.method==="GET"?req.query.restaurantId:req.body?.restaurantId||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId))return res.status(400).json({error:"invalid_restaurant"});
      const db=getFirestore(),restaurant=db.collection("restaurants").doc(restaurantId);
      const actor=await restaurant.collection("members").doc(decoded.uid).get();
      if(!actor.exists||actor.data().active!==true)return res.status(403).json({error:"access_denied"});
      const role=actor.data().role;
      if(role!=="owner"&&!(Array.isArray(actor.data().permissions)&&actor.data().permissions.includes("Equipe em serviço")))return res.status(403).json({error:"shift_permission_required"});
      const supervisor=role==="owner"||(role==="manager"&&Array.isArray(actor.data().permissions)&&actor.data().permissions.includes("Equipe em serviço"));
      const shifts=restaurant.collection("staffShifts");
      if(req.method==="GET"){
        const snap=supervisor?await shifts.limit(150).get():await shifts.where("uid","==",decoded.uid).limit(20).get();
        return res.status(200).json({supervisor,shifts:snap.docs.map(d=>({uid:d.id,name:d.data().name||"",email:d.data().email||"",status:d.data().status||"off",requestedAt:d.data().requestedAt?.toDate?.()?.toISOString?.()||null,startedAt:d.data().startedAt?.toDate?.()?.toISOString?.()||null,endedAt:d.data().endedAt?.toDate?.()?.toISOString?.()||null}))});
      }
      const operation=String(req.body.operation||"");
      const uid=operation==="request"?decoded.uid:String(req.body.uid||"");
      if(!/^[a-zA-Z0-9_-]{5,128}$/.test(uid))return res.status(400).json({error:"invalid_employee"});
      if(operation!=="request"&&!supervisor)return res.status(403).json({error:"supervisor_only"});
      if(!["request","approve","end","reject"].includes(operation))return res.status(400).json({error:"invalid_operation"});
      const member=await restaurant.collection("members").doc(uid).get();
      if(!member.exists||member.data().active!==true||member.data().role==="owner")return res.status(403).json({error:"invalid_employee"});
      const ref=shifts.doc(uid),now=FieldValue.serverTimestamp();
      await db.runTransaction(async tx=>{
        const current=await tx.get(ref),status=current.exists?current.data().status:"off";
        if(operation==="request"&&status!=="off"&&status!=="ended"&&status!=="rejected")throw new Error("shift_already_pending_or_active");
        if(operation==="approve"&&status!=="pending")throw new Error("shift_not_pending");
        if(operation==="end"&&status!=="active")throw new Error("shift_not_active");
        if(operation==="reject"&&status!=="pending")throw new Error("shift_not_pending");
        const next=operation==="request"?"pending":operation==="approve"?"active":operation==="end"?"ended":"rejected";
        tx.set(ref,{uid,name:member.data().name||"",email:member.data().email||"",status:next,updatedAt:now,...(operation==="request"?{requestedAt:now,startedAt:null,endedAt:null}:operation==="approve"?{startedAt:now,approvedBy:decoded.uid}:operation==="end"?{endedAt:now,endedBy:decoded.uid}:{rejectedAt:now,rejectedBy:decoded.uid})},{merge:true});
        tx.set(restaurant.collection("audit").doc(),{action:"SHIFT_"+operation.toUpperCase(),actorUid:decoded.uid,targetUid:uid,createdAt:now});
      });
      return res.status(200).json({ok:true});
    }
    if(req.method==="GET"&&req.query.action==="employees"){
      const id=String(req.query.restaurantId||"");if(!/^[a-zA-Z0-9_-]{5,128}$/.test(id))return res.status(400).json({error:"invalid_restaurant"});
      const db=getFirestore(),access=await db.collection("restaurants").doc(id).collection("members").doc(decoded.uid).get();
      if(!access.exists||access.data().active!==true)return res.status(403).json({error:"access_denied"});
      const role=access.data().role||"employee";
      const planAccess=await getRestaurantPlanModules(db,id);
      const permissions=(role==="owner"?PLAN_MODULES:(Array.isArray(access.data().permissions)?access.data().permissions:[])).filter(mod=>planAccess.modules.includes(mod));
      if(role!=="owner")return res.status(200).json({role,permissions,planId:planAccess.planId,planModules:planAccess.modules,employees:[]});
      const members=await db.collection("restaurants").doc(id).collection("members").get();
      return res.status(200).json({role,permissions,planId:planAccess.planId,planModules:planAccess.modules,employees:members.docs.map(d=>({uid:d.id,email:d.data().email||"",name:d.data().name||"",role:d.data().role||"employee",active:d.data().active===true,permissions:Array.isArray(d.data().permissions)?d.data().permissions:[]}))});
    }
    if(req.method==="GET"){
        const restaurantId=String(req.query.restaurantId||"");if(!/^[a-zA-Z0-9_-]{5,128}$/.test(restaurantId))return res.status(400).json({error:"invalid_restaurant"});
  const db=getFirestore(),restaurantRef=db.collection("restaurants").doc(restaurantId);
  const [access,restaurant,member]=await Promise.all([
    db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(restaurantId).get(),
    restaurantRef.get(),
    restaurantRef.collection("members").doc(decoded.uid).get()
  ]);
  if(!restaurant.exists)return res.status(404).json({error:"restaurant_not_found"});
  const accessData=access.data()||{},memberData=member.data()||{},restaurantData=restaurant.data()||{};
  const isOwner=(access.exists&&accessData.active===true&&accessData.role==="owner")
    ||(member.exists&&memberData.active===true&&memberData.role==="owner")
    ||restaurantData.ownerUid===decoded.uid;
  if(!isOwner)return res.status(403).json({error:"owner_only"});
  // Mantém o vínculo centralizado usado pelo Master e pelos demais módulos.
  // Se o cadastro principal confirmar o proprietário, repara o índice de acesso legado.
  if(!(access.exists&&accessData.active===true&&accessData.role==="owner")){
    await db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(restaurantId).set({
      restaurantId,restaurantName:String(restaurantData.name||memberData.restaurantName||""),
      role:"owner",active:true,updatedAt:FieldValue.serverTimestamp()
    },{merge:true});
  }
  const [subscription,planCatalog,billingMetrics]=await Promise.all([
    db.collection("subscriptions").doc(restaurantId).get(),
    db.collection("plans").get(),
    dishyRestaurantMonthSales(db,restaurantId)
  ]);
  let raw=subscription.exists?subscription.data():null;
  // Compatibilidade com o identificador legado "trial", agora exibido como Plano Grátis.
  const planId=raw?.planId||restaurant.data().planId||"trial";
  const plan=await db.collection("plans").doc(planId).get();
  function iso(v){return v?.toDate?.()?.toISOString?.()|| (v instanceof Date?v.toISOString():typeof v==="string"?v:null)}
  res.setHeader("Cache-Control","private, no-store");
  const availablePlans=planCatalog.docs.filter(p=>p.id!=="trial"&&p.data().active===true)
    .map(p=>({id:p.id,name:p.data().name||p.id,priceCents:Number(p.data().priceCents)||0,modules:normalizePlanModules(p.data().modules)}))
    .sort((a,b)=>a.priceCents-b.priceCents||a.name.localeCompare(b.name,"pt-BR"));
  const trialPlan=planCatalog.docs.find(p=>p.id==="trial")?.data()||{};
  res.setHeader("Cache-Control","private, no-store");
  return res.status(200).json({
    subscription:{planId,status:raw?.status==="trial"?"active":raw?.status||"unknown",billingMode:raw?.billingMode||"revenue_monthly",updatedAt:iso(raw?.updatedAt)},
    plan:plan?.exists?{name:planId==="trial"?"Plano Grátis":plan.data().name,priceCents:plan.data().priceCents,active:plan.data().active,modules:normalizePlanModules(plan.data().modules)}:(planId==="trial"?{name:"Plano Grátis",priceCents:0,active:true,modules:PLAN_MODULES}:null),
    billingMetrics,
    availablePlans:[{id:"trial",name:"Plano Grátis",priceCents:0,revenueRange:"Até R$ 2.000/mês",modules:normalizePlanModules(trialPlan.modules)},...availablePlans.map(p=>({...p,revenueRange:dishyRevenueTier(p.priceCents).label+" / mês"}))]
  });

    }
    if(req.method==="POST"&&req.body?.action==="addEmployee"){
      const {restaurantId,email,name,role,permissions}=req.body||{};
      const valid=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{5,128}$/.test(v);
      const roles=["manager","attendant","kitchen","driver","finance","employee"];
      const modules=["Equipe em serviço","Início","Pedidos","Cardápio","Clientes","Financeiro","Cozinha","PDV","Mesas e comandas","Delivery","Entregadores","Promoções","Marketing","Configurações","Meu plano","Funcionários e permissões"];
      if(!valid(restaurantId)||typeof email!=="string"||email.length>254||!email.includes("@")||!roles.includes(role)||!Array.isArray(permissions)||permissions.some(p=>!modules.includes(p)))return res.status(400).json({error:"invalid_employee"});
      const db=getFirestore(),restaurant=db.collection("restaurants").doc(restaurantId),owner=await restaurant.collection("members").doc(decoded.uid).get();
      if(!owner.exists||owner.data().role!=="owner"||owner.data().active!==true)return res.status(403).json({error:"owner_only"});
      let target;try{target=await getAuth().getUserByEmail(email.trim().toLowerCase())}catch(e){if(e.code==="auth/user-not-found")return res.status(404).json({error:"employee_account_not_found"});throw e}
      if(target.uid===decoded.uid)return res.status(400).json({error:"cannot_add_self"});
      const existing=await restaurant.collection("members").doc(target.uid).get();
      if(existing.exists)return res.status(409).json({error:"employee_already_exists"});
      const restaurantSnap=await restaurant.get();if(!restaurantSnap.exists)return res.status(404).json({error:"restaurant_not_found"});
      const batch=db.batch(),now=FieldValue.serverTimestamp();
      batch.create(restaurant.collection("members").doc(target.uid),{uid:target.uid,email:target.email,name:typeof name==="string"?name.trim().slice(0,100):"",role,permissions:[...new Set(permissions)],active:true,createdAt:now});
      batch.set(db.collection("userRestaurantAccess").doc(target.uid).collection("restaurants").doc(restaurantId),{restaurantId,restaurantName:restaurantSnap.data().name||"",role,permissions:[...new Set(permissions)],active:true,createdAt:now});
      batch.create(restaurant.collection("audit").doc(),{action:"OWNER_ADD_EMPLOYEE",actorUid:decoded.uid,targetUid:target.uid,createdAt:now});
      await batch.commit();return res.status(201).json({ok:true});
    }
    if(req.method==="POST"&&req.body?.action==="setEmployeePermissions"){
      const {restaurantId,uid,permissions,active}=req.body||{};
      const valid=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{5,128}$/.test(v);
      const allowed=["Equipe em serviço","Início","Pedidos","Cardápio","Clientes","Financeiro","Cozinha","PDV","Mesas e comandas","Delivery","Entregadores","Promoções","Marketing","Configurações","Meu plano","Funcionários e permissões"];
      if(!valid(restaurantId)||!valid(uid)||!Array.isArray(permissions)||permissions.length>allowed.length||permissions.some(p=>!allowed.includes(p))||typeof active!=="boolean")return res.status(400).json({error:"invalid_permissions"});
      const db=getFirestore(),members=db.collection("restaurants").doc(restaurantId).collection("members");
      const owner=await members.doc(decoded.uid).get();
      if(!owner.exists||owner.data().role!=="owner"||owner.data().active!==true)return res.status(403).json({error:"owner_only"});
      const target=await members.doc(uid).get();
      if(!target.exists)return res.status(404).json({error:"employee_not_found"});
      if(target.data().role==="owner"||uid===decoded.uid)return res.status(403).json({error:"owner_cannot_be_changed"});
      const batch=db.batch();
      batch.update(target.ref,{permissions:[...new Set(permissions)],active,updatedAt:FieldValue.serverTimestamp()});
      batch.set(db.collection("userRestaurantAccess").doc(uid).collection("restaurants").doc(restaurantId),{active,role:target.data().role||"employee",permissions:[...new Set(permissions)]},{merge:true});
      batch.create(db.collection("restaurants").doc(restaurantId).collection("audit").doc(),{action:"OWNER_UPDATE_EMPLOYEE_PERMISSIONS",actorUid:decoded.uid,targetUid:uid,createdAt:FieldValue.serverTimestamp()});
      await batch.commit();return res.status(200).json({ok:true});
    }
    if(["createPlan","updatePlan","updateTrialPlan","setPlanActive","assignSubscription","setSubscriptionStatus"].includes(req.body?.action)){
      const db=getFirestore(),master=await db.collection("platformAdmins").doc(decoded.uid).get();
      if(master.data()?.active!==true)return res.status(403).json({error:"master_access_denied"});
      const {action,planId,restaurantId,name,priceCents,active,modules}=req.body;
      const validId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
      const now=FieldValue.serverTimestamp();
      if(["createPlan","updatePlan","updateTrialPlan"].includes(action)&&modules!==undefined&&!validPlanModules(modules))return res.status(400).json({error:"invalid_plan_modules"});
      if(action==="updateTrialPlan"){
        if(planId!=="trial"||modules===undefined||!validPlanModules(modules))return res.status(400).json({error:"invalid_trial_plan"});
        const normalized=normalizePlanModules(modules);
        const batch=db.batch();
        batch.set(db.collection("plans").doc("trial"),{name:"Plano Grátis",priceCents:0,active:true,modules:normalized,updatedAt:now},{merge:true});
        batch.create(db.collection("platformAudit").doc(),{action:"MASTER_UPDATE_TRIAL_MODULES",actorUid:decoded.uid,modules:normalized,createdAt:now});
        await batch.commit();
        return res.status(200).json({ok:true});
      }
      if(action==="createPlan"){
        if(!validId(planId)||planId==="trial"||typeof name!=="string"||name.trim().length<3||name.length>80||!Number.isSafeInteger(priceCents)||priceCents<0||priceCents>100000000)return res.status(400).json({error:"invalid_plan"});
        const ref=db.collection("plans").doc(planId);
        if((await ref.get()).exists)return res.status(409).json({error:"plan_exists"});
        await ref.create({name:name.trim(),priceCents,active:true,...(modules!==undefined?{modules:normalizePlanModules(modules)}:{}),createdAt:now,updatedAt:now});
        return res.status(201).json({ok:true});
      }
      if(action==="updatePlan"){
        if(!validId(planId)||planId==="trial"||typeof name!=="string"||name.trim().length<3||name.length>80||!Number.isSafeInteger(priceCents)||priceCents<0||priceCents>100000000)return res.status(400).json({error:"invalid_plan"});
        const ref=db.collection("plans").doc(planId);
        if(!(await ref.get()).exists)return res.status(404).json({error:"plan_not_found"});
        const batch=db.batch();
        batch.update(ref,{name:name.trim(),priceCents,...(modules!==undefined?{modules:normalizePlanModules(modules)}:{}),updatedAt:now});
        batch.create(db.collection("platformAudit").doc(),{action:"MASTER_UPDATE_PLAN",planId,actorUid:decoded.uid,createdAt:now});
        await batch.commit();
        return res.status(200).json({ok:true});
      }
      if(action==="setSubscriptionStatus"){
        if(!validId(restaurantId)||!["active","pending_payment","canceled"].includes(req.body.status))return res.status(400).json({error:"invalid_subscription_status"});
        const ref=db.collection("subscriptions").doc(restaurantId),current=await ref.get();
        if(!current.exists||!current.data().planId||current.data().planId==="trial")return res.status(409).json({error:"paid_plan_required"});
        const batch=db.batch();
        batch.update(ref,{status:req.body.status,statusUpdatedBy:decoded.uid,updatedAt:now});
        batch.create(db.collection("restaurants").doc(restaurantId).collection("audit").doc(),{action:"MASTER_SUBSCRIPTION_STATUS",status:req.body.status,actorUid:decoded.uid,createdAt:now});
        await batch.commit();
        return res.status(200).json({ok:true});
      }
      if(action==="setPlanActive"){
        if(!validId(planId)||planId==="trial"||typeof active!=="boolean")return res.status(400).json({error:"invalid_plan"});
        const ref=db.collection("plans").doc(planId);
        if(!(await ref.get()).exists)return res.status(404).json({error:"plan_not_found"});
        await ref.update({active,updatedAt:now});
        return res.status(200).json({ok:true});
      }
      if(!validId(restaurantId)||!validId(planId))return res.status(400).json({error:"invalid_subscription"});
      const restaurantRef=db.collection("restaurants").doc(restaurantId);
      if(!(await restaurantRef.get()).exists)return res.status(404).json({error:"restaurant_not_found"});
      if(planId!=="trial"){
        const plan=await db.collection("plans").doc(planId).get();
        if(!plan.exists||plan.data().active!==true)return res.status(400).json({error:"plan_unavailable"});
      }
      const batch=db.batch();
      batch.set(db.collection("subscriptions").doc(restaurantId),{restaurantId,planId,status:planId==="trial"?"active":"pending_payment",...(planId==="trial"?{trialEndsAt:FieldValue.delete(),trialDurationDays:FieldValue.delete(),billingMode:FieldValue.delete(),paidUntil:FieldValue.delete()}:{}),updatedAt:now},{merge:true});
      batch.update(restaurantRef,{planId,updatedAt:now});
      batch.create(restaurantRef.collection("audit").doc(),{action:"MASTER_ASSIGN_PLAN",planId,actorUid:decoded.uid,createdAt:now});
      await batch.commit();
      return res.status(200).json({ok:true});
    }
    if(req.body?.action==="setInstadeliveryIntegration"){
      const db=getFirestore(),master=await db.collection("platformAdmins").doc(decoded.uid).get();
      if(master.data()?.active!==true)return res.status(403).json({error:"master_access_denied"});
      const {restaurantId,enabled}=req.body,sourceSlug=String(req.body.sourceSlug||"").trim().toLowerCase();
      if(typeof restaurantId!=="string"||!/^[A-Za-z0-9_-]{5,128}$/.test(restaurantId)||typeof enabled!=="boolean"||(enabled&&!/^[a-z0-9-]{2,80}$/.test(sourceSlug)))return res.status(400).json({error:"invalid_instadelivery_integration"});
      const restaurant=db.collection("restaurants").doc(restaurantId),snapshot=await restaurant.get();
      if(!snapshot.exists)return res.status(404).json({error:"restaurant_not_found"});
      const integration=restaurant.collection("settings").doc("menuIntegration"),now=FieldValue.serverTimestamp();
      await db.runTransaction(async tx=>{const current=await tx.get(integration),existing=current.data()||{};tx.set(integration,{...existing,instadeliveryEnabled:enabled,sourceSlug:enabled?sourceSlug:"",integrationProvider:enabled?"instadelivery":"",integrationUpdatedAt:now,integrationUpdatedBy:decoded.uid},{merge:true});tx.create(restaurant.collection("audit").doc(),{action:"MASTER_SET_INSTADELIVERY_INTEGRATION",enabled,sourceSlug:enabled?sourceSlug:"",actorUid:decoded.uid,createdAt:now})});
      return res.status(200).json({ok:true,enabled,sourceSlug:enabled?sourceSlug:""});
    }
    if(req.body?.action==="setRestaurantStatus"){
      const db=getFirestore();
      const master=await db.collection("platformAdmins").doc(decoded.uid).get();
      if(master.data()?.active!==true)return res.status(403).json({error:"master_access_denied"});
      const {restaurantId,status}=req.body;
      if(typeof restaurantId!=="string"||!/^[a-zA-Z0-9_-]{1,128}$/.test(restaurantId)||!["active","suspended"].includes(status))return res.status(400).json({error:"invalid_request"});
      const ref=db.collection("restaurants").doc(restaurantId),snap=await ref.get();
      if(!snap.exists)return res.status(404).json({error:"restaurant_not_found"});
      const batch=db.batch(),now=FieldValue.serverTimestamp();
      batch.update(ref,{status,updatedAt:now});
      const slug=snap.data().slug;
      if(typeof slug==="string"&&/^[a-z0-9-]{1,80}$/.test(slug))batch.set(db.collection("restaurantSlugs").doc(slug),{active:status==="active"},{merge:true});
      batch.create(ref.collection("audit").doc(),{action:"MASTER_SET_STATUS",status,actorUid:decoded.uid,createdAt:now});
      await batch.commit();
      return res.status(200).json({ok:true});
    }
    if(!decoded.email) return res.status(400).json({error:"email_required"});
    if(decoded.email_verified!==true)return res.status(403).json({error:"email_not_verified"});
    const {name,type,phone}=req.body||{};
    const resellerCode=String(req.body?.resellerCode||"").trim().toUpperCase();
    if(typeof name!=="string"||name.trim().length<3||name.trim().length>100) return res.status(400).json({error:"invalid_name"});
    if(typeof type!=="string"||!["restaurant","pizzeria","snack_bar","burger_shop","marmitaria","acai_shop","ice_cream_shop","snack_cart","food_truck","pastry_shop","sweet_shop","cafe","juice_bar","bar","barbecue","skewers","bakery","other"].includes(type)) return res.status(400).json({error:"invalid_type"});
    if(typeof phone!=="string"||phone.replace(/\D/g,"").length<10||phone.replace(/\D/g,"").length>13) return res.status(400).json({error:"invalid_phone"});

    const db=getFirestore();
    const existing=await db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").limit(1).get();
    if(!existing.empty) return res.status(409).json({error:"account_already_linked"});
    let referral=null;
    if(resellerCode){
      if(!/^DISHY-[A-F0-9]{8}$/.test(resellerCode))return res.status(400).json({error:"invalid_reseller_code"});
      const codeSnap=await db.collection("resellerCodes").doc(resellerCode).get();
      if(!codeSnap.exists||codeSnap.data()?.active!==true)return res.status(400).json({error:"invalid_reseller_code"});
      const resellerSnap=await db.collection("resellers").doc(String(codeSnap.data()?.resellerId||"")).get();
      if(!resellerSnap.exists||resellerSnap.data()?.active!==true||!resellerSnap.data()?.ownerUid||!resellerSnap.data()?.restaurantId)return res.status(400).json({error:"invalid_reseller_code"});
      referral={resellerId:resellerSnap.id,resellerCode,resellerName:resellerSnap.data().name||""};
    }

    const restaurantRef=db.collection("restaurants").doc();
    const base=slugify(name)||"estabelecimento";
    let slug=base;
    let n=1;
    while((await db.collection("restaurantSlugs").doc(slug).get()).exists){slug=`${base}-${++n}`}

    const now=FieldValue.serverTimestamp();
    const batch=db.batch();
    batch.create(restaurantRef,{name:name.trim(),type,phone:phone.trim(),slug,status:"active",ownerUid:decoded.uid,planId:"trial",...(referral?{resellerId:referral.resellerId,resellerCode:referral.resellerCode,resellerName:referral.resellerName}:{}),createdAt:now,updatedAt:now});
    batch.create(restaurantRef.collection("members").doc(decoded.uid),{uid:decoded.uid,email:decoded.email,name:decoded.name||"",role:"owner",active:true,createdAt:now});
    batch.create(db.collection("userRestaurantAccess").doc(decoded.uid).collection("restaurants").doc(restaurantRef.id),{restaurantId:restaurantRef.id,restaurantName:name.trim(),role:"owner",active:true,createdAt:now});
    batch.create(db.collection("restaurantSlugs").doc(slug),{restaurantId:restaurantRef.id,active:true,createdAt:now});
    batch.create(restaurantRef.collection("settings").doc("public"),{name:name.trim(),type,phone:phone.trim(),slug,published:false,createdAt:now,updatedAt:now});
    batch.create(db.collection("subscriptions").doc(restaurantRef.id),{restaurantId:restaurantRef.id,planId:"trial",status:"active",billingMode:"revenue_monthly",createdAt:now});
    batch.create(restaurantRef.collection("audit").doc(),{action:"RESTAURANT_CREATED",actorUid:decoded.uid,actorEmail:decoded.email,createdAt:now});
    await batch.commit();
    return res.status(201).json({ok:true,restaurantId:restaurantRef.id,slug});
  }catch(e){
    console.error("create-restaurant",e);
    return res.status(500).json({error:"internal_error"});
  }
}