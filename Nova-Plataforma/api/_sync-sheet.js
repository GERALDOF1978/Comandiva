import {cert,getApps,initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";

function adminApp(){
  if(getApps().length)return getApps()[0];
  const projectId=process.env.FIREBASE_PROJECT_ID,clientEmail=process.env.FIREBASE_CLIENT_EMAIL,privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n");
  if(!projectId||!clientEmail||!privateKey)throw new Error("Firebase Admin não configurado");
  return initializeApp({credential:cert({projectId,clientEmail,privateKey})});
}
function respond(res,status,error,message){return res.status(status).json({ok:false,error,message});}

export default async function handler(req,res){
  if(req.method!=="POST")return respond(res,405,"method_not_allowed","Use POST para sincronizar a planilha.");
  try{
    adminApp();
    const authorization=req.headers.authorization||"";
    if(!authorization.startsWith("Bearer "))return respond(res,401,"unauthorized","Sua sessão expirou. Entre novamente no Dishy.");
    const user=await getAuth().verifyIdToken(authorization.slice(7),true);
    const {restaurantId,slug,sheetId}=req.body||{};
    if(typeof restaurantId!=="string"||!/^[A-Za-z0-9_-]{5,128}$/.test(restaurantId)||typeof slug!=="string"||!/^[a-z0-9-]{2,80}$/.test(slug)||typeof sheetId!=="string"||!/^[A-Za-z0-9_-]{10,150}$/.test(sheetId))return respond(res,400,"invalid_request","Estabelecimento, slug ou planilha inválidos.");
    const db=getFirestore();
    const [memberSnap,slugSnap]=await Promise.all([
      db.doc(`restaurants/${restaurantId}/members/${user.uid}`).get(),
      db.doc("restaurantSlugs/"+slug).get()
    ]);
    if(!memberSnap.exists||memberSnap.data().active!==true||!["owner","manager"].includes(memberSnap.data().role))return respond(res,403,"forbidden","Somente o proprietário ou gerente autorizado pode sincronizar.");
    if(!slugSnap.exists||slugSnap.data().restaurantId!==restaurantId)return respond(res,403,"slug_mismatch","Esta planilha não está vinculada a este estabelecimento.");
    const integrationRef=db.doc("restaurants/"+restaurantId+"/settings/menuIntegration");
    const integration=await integrationRef.get(),config=integration.data()||{};
    if(!integration.exists||config.sheetId!==sheetId)return respond(res,403,"sheet_mismatch","A planilha informada não corresponde à planilha vinculada a este estabelecimento.");
    if(config.instadeliveryEnabled!==true||typeof config.sourceSlug!=="string"||!/^[a-z0-9-]{2,80}$/.test(config.sourceSlug))return respond(res,403,"integration_required","Este estabelecimento não possui integração Instadelivery autorizada pelo Dishy Master.");
    const sourceSlug=config.sourceSlug,lockNow=Date.now();
    try{await db.runTransaction(async tx=>{const current=await tx.get(integrationRef),state=current.data()||{};if(state.syncInProgress===true&&lockNow-Number(state.syncStartedAtMs||0)<60000)throw Error("sync_in_progress");tx.set(integrationRef,{syncInProgress:true,syncStartedAtMs:lockNow},{merge:true})})}catch(error){if(error.message==="sync_in_progress")return respond(res,429,"sync_in_progress","Já existe uma atualização desta planilha em andamento. Aguarde a conclusão.");throw error}
    let lockAcquired=true;
    try{

    const endpoint=process.env.APPS_SCRIPT_WEBAPP_URL,token=process.env.APPS_SCRIPT_SYNC_TOKEN;
    if(!endpoint||!token)return respond(res,500,"sync_not_configured","A integração com Google Apps Script ainda não está configurada no servidor.");
    let target;
    try{target=new URL(endpoint)}catch{return respond(res,500,"sync_not_configured","O endereço do Apps Script configurado é inválido.");}
    if(target.protocol!=="https:"||!/(^|\\.)script\\.google\\.com$/i.test(target.hostname))return respond(res,500,"sync_not_configured","Configure uma URL HTTPS válida do Google Apps Script.");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
    let upstream;
    try{
      upstream=await fetch(target.href,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,slug:sourceSlug}),signal:controller.signal,redirect:"follow"});
    }catch(error){
      if(error.name==="AbortError")return respond(res,500,"upstream_timeout","O Google Apps Script demorou demais para responder. Tente novamente.");
      throw error;
    }finally{clearTimeout(timer);}
    const raw=await upstream.text();
    let data;try{data=JSON.parse(raw)}catch{return respond(res,500,"invalid_upstream_response","O Google Apps Script retornou uma resposta inválida.");}
    if(upstream.status===401||data?.error==="unauthorized"||data?.error==="invalid_token")return respond(res,500,"upstream_unauthorized","O token de sincronização foi recusado. Confira APPS_SCRIPT_SYNC_TOKEN.");
    if(upstream.status===429)return respond(res,429,"rate_limited","O Google Apps Script limitou as solicitações. Aguarde um pouco e tente novamente.");
    if(upstream.status>=500)return respond(res,500,"upstream_error","O Google Apps Script apresentou um erro temporário.");
    if(!upstream.ok||data?.ok!==true)return respond(res,500,data?.error||"sync_failed",data?.message||"A planilha não foi sincronizada.");
    const resumo=data.resumo||{};
    const count=value=>Number.isInteger(Number(value))&&Number(value)>=0?Number(value):null;
    const result={ok:true,slug,syncedAt:typeof data.syncedAt==="string"?data.syncedAt:new Date().toISOString(),resumo:{categorias:count(resumo.categorias),produtos:count(resumo.produtos),vinculos:count(resumo.vinculos)}};
    if(Object.values(result.resumo).some(v=>v===null))return respond(res,502,"invalid_upstream_response","A resposta do Apps Script não trouxe o resumo completo da sincronização.");
    return res.status(200).json(result);
    }finally{if(lockAcquired){try{await integrationRef.set({syncInProgress:false,syncStartedAtMs:0},{merge:true})}catch(lockError){console.error("sync-sheet-lock-release",lockError)}}}
  }catch(error){
    console.error("sync-sheet",error);
    if(error.code==="auth/id-token-expired"||error.code==="auth/argument-error"||error.code==="auth/id-token-revoked")return respond(res,401,"unauthorized","Sua sessão expirou. Entre novamente no Dishy.");
    return respond(res,500,"internal_error","Não foi possível concluir a sincronização. Tente novamente.");
  }
}
