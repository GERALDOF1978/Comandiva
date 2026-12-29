import {saoPauloMonthWindow,sumConfirmedSales} from "./revenueBilling.js";
function millis(value){return value?.toMillis?.()??value?.toDate?.()?.getTime?.()??(value instanceof Date?value.getTime():typeof value==="string"?Date.parse(value):NaN)}
export function subscriptionAccess(record,now=Date.now()){
 if(!record||typeof record!=="object")return {allowed:false,error:"subscription_unavailable"};
 const revenueBilling=record.billingMode==="revenue_monthly";
 if(["canceled","suspended"].includes(record.status))return {allowed:false,error:"subscription_inactive"};
 if(record.status==="pending_payment"&&!revenueBilling)return {allowed:false,error:"subscription_inactive"};
 if(record.planId==="trial")return {allowed:true,status:"active",plan:"free"};
 if(revenueBilling)return {allowed:true,status:"active",plan:"revenue_tier"};
 if(record.status!=="active")return {allowed:false,error:"subscription_inactive"};
 if(record.billingMode==="manual_checkout"){
  const paidUntil=millis(record.paidUntil);
  if(!Number.isFinite(paidUntil))return {allowed:false,error:"subscription_unavailable"};
  if(paidUntil<=now)return {allowed:false,error:"subscription_past_due",paidUntil};
 }
 return {allowed:true,status:"active"};
}
export async function restaurantMayReceiveOrders(db,restaurantId,now=Date.now()){
 const snapshot=await db.collection("subscriptions").doc(restaurantId).get();
 if(!snapshot.exists)return {allowed:true,status:"legacy_without_subscription"};
 const record=snapshot.data()||{},base=subscriptionAccess(record,now);
 if(!base.allowed)return base;
 const restriction=record.billingRestriction||{},capCents=Number(restriction.capCents||200000),effectiveMonth=String(restriction.effectiveMonth||"");
 const current=saoPauloMonthWindow(now);
 if(restriction.type!=="free_tier_cap"||!effectiveMonth||current.key<effectiveMonth||!Number.isSafeInteger(capCents)||capCents<=0)return base;
 const orders=await db.collection("restaurants").doc(restaurantId).collection("orders").where("createdAt",">=",current.start).where("createdAt","<",current.end).get();
 const grossCents=sumConfirmedSales(orders.docs.map(d=>d.data()||{})),remainingCents=Math.max(0,capCents-grossCents);
 if(remainingCents<=0)return {allowed:false,error:"monthly_revenue_limit_reached",grossCents,capCents,monthKey:current.key,remainingCents:0};
 return {...base,billingCapCents:capCents,grossCents,remainingCents,monthKey:current.key};
}
