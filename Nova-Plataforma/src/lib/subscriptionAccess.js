// Regras únicas de acesso comercial. O plano gratuito não tem prazo de teste.
export function subscriptionAccess(record,now=Date.now()){
 if(!record||typeof record!=="object")return {allowed:false,error:"subscription_unavailable"};
 // "trial" permanece como ID legado para não quebrar documentos existentes no Firestore.
 if(record.planId==="trial"){
  if(["canceled","suspended","pending_payment"].includes(record.status))return {allowed:false,error:"subscription_inactive"};
  return {allowed:true,status:"active",plan:"free"};
 }
 if(record.status!=="active")return {allowed:false,error:"subscription_inactive"};
 if(record.billingMode==="manual_checkout"){
  const paidUntil=record.paidUntil?.toMillis?.()??record.paidUntil?.toDate?.()?.getTime?.()??(record.paidUntil instanceof Date?record.paidUntil.getTime():typeof record.paidUntil==="string"?Date.parse(record.paidUntil):NaN);
  if(!Number.isFinite(paidUntil))return {allowed:false,error:"subscription_unavailable"};
  if(paidUntil<=now)return {allowed:false,error:"subscription_past_due",paidUntil};
 }
 return {allowed:true,status:"active"};
}
export async function restaurantMayReceiveOrders(db,restaurantId,now=Date.now()){
 const snapshot=await db.collection("subscriptions").doc(restaurantId).get();
 if(!snapshot.exists)return {allowed:true,status:"legacy_without_subscription"};
 return subscriptionAccess(snapshot.data(),now);
}
