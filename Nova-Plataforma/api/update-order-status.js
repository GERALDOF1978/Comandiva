import {randomBytes} from "node:crypto";
import remindPixPaymentHandler from "../src/lib/remind-pix-payment-server.js";
import {notifyCustomerPush} from "./_customer-notify.js";
import {cert,getApps,initializeApp} from "firebase-admin/app";
import {FieldValue,getFirestore} from "firebase-admin/firestore";
import {getAuth} from "firebase-admin/auth";
import {canAccessAnyModule} from "../src/lib/staffPermissions.js";
import {isScratchEligible} from "../src/lib/scratchCampaign.js";
function init(){if(getApps().length)return;const projectId=process.env.FIREBASE_PROJECT_ID,clientEmail=process.env.FIREBASE_CLIENT_EMAIL,privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n");if(!projectId||!clientEmail||!privateKey)throw new Error("Firebase Admin não configurado");initializeApp({credential:cert({projectId,clientEmail,privateKey})})}
const allowed={PENDING_PAYMENT:["CANCELLED"],RECEIVED:["ACCEPTED","CANCELLED"],ACCEPTED:["PREPARING","CANCELLED"],PREPARING:["READY","CANCELLED"],READY:["OUT_FOR_DELIVERY","COMPLETED","CANCELLED"],OUT_FOR_DELIVERY:["COMPLETED","CANCELLED"]};
async function accumulateScratchTickets(db,restaurantId,orderId){
 const restaurantRef=db.collection("restaurants").doc(restaurantId),orderRef=restaurantRef.collection("orders").doc(orderId);
 const settingsRef=restaurantRef.collection("settings").doc("scratchFidelity"),masterCampaignRef=db.collection("platformScratchCampaigns").doc(restaurantId);
 const code=()=> "DISHY-"+randomBytes(3).toString("hex").toUpperCase();
 return db.runTransaction(async tx=>{
  const [orderSnap,settingsSnap,masterSnap]=await Promise.all([tx.get(orderRef),tx.get(settingsRef),tx.get(masterCampaignRef)]);
  if(!orderSnap.exists||!settingsSnap.exists||!masterSnap.exists||masterSnap.data()?.enabled!==true)return {tickets:0};
  const order=orderSnap.data()||{},campaign=settingsSnap.data()||{};
  if(order.status!=="COMPLETED"||order.source!=="PUBLIC_MENU"||!order.customerUid||order.scratchFidelityProcessedAt||campaign.enabled!==true)return {tickets:0};
  const threshold=Math.max(100,Number(campaign.thresholdCents)||10000);
  const spend=Math.max(0,Math.floor(Number(order.subtotalCents??order.originalSubtotalCents??order.totalCents)||0));
  const balanceRef=restaurantRef.collection("scratchBalances").doc(order.customerUid),balanceSnap=await tx.get(balanceRef);
  const previous=Math.max(0,Number(balanceSnap.data()?.balanceCents)||0),total=previous+spend,count=Math.floor(total/threshold),remaining=total-count*threshold;
  const prizes=Array.isArray(campaign.prizes)?campaign.prizes:[];
  let stockChanged=false;const nextPrizes=prizes.map(p=>({...p}));
  const created=[];
  for(let n=0;n<count;n++){
   const eligible=nextPrizes.filter(p=>p.enabled!==false&&Number(p.weight)>0&&(p.type==="none"||Number(p.stock)>0));
   const totalWeight=eligible.reduce((sum,p)=>sum+Math.max(0,Number(p.weight)||0),0);
   let chosen=null;
   if(totalWeight>0){let pick=Math.random()*totalWeight;for(const p of eligible){pick-=Number(p.weight)||0;if(pick<=0){chosen=p;break}}}
   if(chosen&&chosen.type!=="none"){const item=nextPrizes.find(p=>p.id===chosen.id);item.stock=Math.max(0,Number(item.stock)-1);stockChanged=true}
   const ticketId=orderId+"_"+n,ticketRef=restaurantRef.collection("scratchTickets").doc(ticketId);
   const reward=chosen?{id:chosen.id,name:chosen.name,type:chosen.type,value:Number(chosen.value)||0,productName:chosen.productName||""}:{id:"none",name:"Não foi dessa vez! Faça mais um pedido e tente novamente.",type:"none",value:0};
   const ticket={customerUid:order.customerUid,sourceOrderId:orderId,reward,status:"available",code:code(),createdAt:FieldValue.serverTimestamp(),expiresAt:new Date(Date.now()+Math.max(1,Math.min(365,Number(campaign.validityDays)||30))*86400000)};
   tx.create(ticketRef,ticket);created.push(ticketId);
   if(reward.type!=="none")tx.create(restaurantRef.collection("scratchCoupons").doc(ticketId),{...ticket,discountPercent:reward.type==="percent"?Math.min(100,reward.value):0,minimumSubtotalCents:0,status:"active",ticketId});
  }
  tx.set(balanceRef,{customerUid:order.customerUid,balanceCents:remaining,lifetimeSpentCents:FieldValue.increment(spend),ticketsEarned:FieldValue.increment(count),updatedAt:FieldValue.serverTimestamp()},{merge:true});
  tx.update(orderRef,{scratchFidelityProcessedAt:FieldValue.serverTimestamp(),scratchFidelityTickets:created,scratchFidelitySpendCents:spend});
  if(stockChanged)tx.update(settingsRef,{prizes:nextPrizes,updatedAt:FieldValue.serverTimestamp()});
  return {tickets:count,balanceCents:remaining};
 });
}
export default async function handler(req,res){if(req.body?.action==="REMIND_PIX")return remindPixPaymentHandler(req,res);if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});try{init();const h=req.headers.authorization||"";if(!h.startsWith("Bearer "))return res.status(401).json({error:"unauthorized"});const user=await getAuth().verifyIdToken(h.slice(7),true);const {restaurantId,orderId,status}=req.body||{};if(!restaurantId||!orderId||!status)return res.status(400).json({error:"invalid_request"});const db=getFirestore(),member=await db.collection("restaurants").doc(restaurantId).collection("members").doc(user.uid).get();const requiredModules=["PREPARING","READY"].includes(status)?["Cozinha","Pedidos"]:["OUT_FOR_DELIVERY","COMPLETED"].includes(status)?["Delivery","Pedidos","Entregadores"]:["Pedidos"];if(!member.exists||!canAccessAnyModule(member.data(),requiredModules))return res.status(403).json({error:"forbidden"});const ref=db.collection("restaurants").doc(restaurantId).collection("orders").doc(orderId);const transition=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)throw new Error("not_found");const order=snap.data(),current=order.status;if(!(allowed[current]||[]).includes(status))throw new Error("invalid_transition");if(["PIX","CARD_ONLINE"].includes(order.paymentMethod)&&order.paymentStatus!=="PAID"&&status!=="CANCELLED")throw new Error("payment_not_confirmed");if(order.appliedScratchCouponId&&["COMPLETED","CANCELLED"].includes(status)){const couponRef=db.collection("restaurants").doc(restaurantId).collection("scratchCoupons").doc(order.appliedScratchCouponId),couponSnap=await tx.get(couponRef);if(couponSnap.exists&&couponSnap.data()?.reservedByOrderId===orderId){tx.update(couponRef,status==="COMPLETED"?{status:"used",usedAt:FieldValue.serverTimestamp()}:{status:"active",reservedByOrderId:FieldValue.delete(),reservedAt:FieldValue.delete()})}}tx.update(ref,{status,updatedAt:FieldValue.serverTimestamp(),[`statusTimestamps.${status}`]:FieldValue.serverTimestamp()});return {order}});if(status==="COMPLETED"){try{await accumulateScratchTickets(db,restaurantId,orderId)}catch(e){console.error("dishy_scratch_coupon_issue_failed",e.message)}}if(status==="ACCEPTED"&&process.env.DISHY_N8N_WEBHOOK_URL&&process.env.DISHY_N8N_WEBHOOK_SECRET){try{const o=transition.order;const restaurantSnap=await db.collection("restaurants").doc(restaurantId).get();const restaurant=restaurantSnap.data()||{};const phone=String(o.customerSnapshot?.phone||"").replace(/\D/g,"");const items=(o.items||[]).map(i=>({qty:Number(i.qty),name:String(i.name||""),totalCents:Number(i.totalCents??Number(i.unitPriceCents||i.priceCents||0)*Number(i.qty||0))}));const instance=String(restaurant.whatsappInstance||process.env.DISHY_WHATSAPP_INSTANCE||"").trim();if(phone&&items.length&&instance){const response=await fetch(process.env.DISHY_N8N_WEBHOOK_URL,{method:"POST",headers:{"Content-Type":"application/json","x-dishy-secret":process.env.DISHY_N8N_WEBHOOK_SECRET},body:JSON.stringify({event:"ORDER_ACCEPTED",restaurantName:String(restaurant.name||restaurant.displayName||"Restaurante"),customerName:String(o.customerSnapshot?.name||"Cliente"),orderNumber:String(o.number||orderId),customerPhone:phone,whatsappInstance:instance,items,totalCents:Number(o.totalCents||0)}),signal:AbortSignal.timeout(8000)});if(!response.ok)console.error("dishy_whatsapp_http",response.status)}else console.warn("dishy_whatsapp_missing_order_data",orderId)}catch(notifyError){console.error("dishy_whatsapp_notification_failed",notifyError)}}if(["ACCEPTED","PREPARING","READY","OUT_FOR_DELIVERY","COMPLETED"].includes(status)){try{await notifyCustomerPush(restaurantId,orderId,transition.order,status)}catch(pushError){console.error("dishy_order_push_failed",pushError)}}return res.status(200).json({ok:true,status})}catch(e){if(e.message==="not_found")return res.status(404).json({error:"not_found"});if(e.message==="invalid_transition")return res.status(409).json({error:"invalid_transition"});console.error("update-order-status",e);return res.status(500).json({error:"internal_error"})}}