export const DISHY_REVENUE_TIERS=Object.freeze([
 {id:"trial",name:"Grátis",minCents:0,maxCents:200000,priceCents:0,label:"Até R$ 2.000"},
 {id:"essencial",name:"Essencial",minCents:200001,maxCents:499999,priceCents:5990,label:"R$ 2.001 a R$ 4.999"},
 {id:"pro",name:"Pro",minCents:500000,maxCents:1000000,priceCents:8900,label:"R$ 5.000 a R$ 10.000"},
 {id:"avancado",name:"Avançado",minCents:1000001,maxCents:null,priceCents:15900,label:"Acima de R$ 10.000"}
]);
export function saoPauloMonthWindow(nowMs=Date.now(),offset=0){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"}).formatToParts(new Date(nowMs));
 const year=Number(parts.find(x=>x.type==="year")?.value),month=Number(parts.find(x=>x.type==="month")?.value);
 const first=new Date(Date.UTC(year,month-1+offset,1));
 const next=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,1));
 const start=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),1,3));
 const end=new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth(),1,3));
 const key=first.getUTCFullYear()+"-"+String(first.getUTCMonth()+1).padStart(2,"0");
 return {key,start,end};
}
export function monthKeyForTimestamp(value){
 const ms=value instanceof Date?value.getTime():Number(value);
 return saoPauloMonthWindow(Number.isFinite(ms)?ms:Date.now()).key;
}
export function nextMonthKey(key){
 const match=/^(\d{4})-(\d{2})$/.exec(String(key||""));
 if(!match)return "";
 const next=new Date(Date.UTC(Number(match[1]),Number(match[2]),1));
 return next.getUTCFullYear()+"-"+String(next.getUTCMonth()+1).padStart(2,"0");
}
export function revenueTier(grossCents){
 const value=Math.max(0,Number(grossCents)||0);
 return DISHY_REVENUE_TIERS.find(t=>t.maxCents===null||value<=t.maxCents)||DISHY_REVENUE_TIERS[DISHY_REVENUE_TIERS.length-1];
}
export function orderTimestampMs(order){
 const value=order?.createdAt??order?.created_at??order?.createdAtMs??order?.orderDate??order?.timestamp;
 let created=null;
 if(value?.toDate)created=value.toDate();
 else if(typeof value?.seconds==="number")created=new Date(value.seconds*1000);
 else if(typeof value==="number")created=new Date(value<1e12?value*1000:value);
 else if(typeof value==="string"&&value.trim())created=new Date(value);
 else if(value instanceof Date)created=value;
 if(created instanceof Date&&!Number.isNaN(created.getTime()))return created.getTime();
 const number=String(order?.number??"");
 if(/^1\d{12}$/.test(number)){const ms=Number(number);if(Number.isFinite(ms)&&ms>0)return ms}
 return null;
}
export function orderBelongsToPeriod(order,period){
 const ms=orderTimestampMs(order);
 return ms!==null&&ms>=period.start.getTime()&&ms<period.end.getTime();
}
export function sumConfirmedSalesForPeriod(orders,period){
 return (orders||[]).reduce((total,order)=>total+(orderBelongsToPeriod(order,period)&&isConfirmedSale(order)?Number(order.totalCents):0),0);
}
export function isConfirmedSale(order){
 const status=String(order?.status||"").toUpperCase(),method=String(order?.paymentMethod||"").toUpperCase();
 const paid=String(order?.paymentStatus||"").toUpperCase()==="PAID"||(["CASH","CARD_ON_DELIVERY"].includes(method)&&status==="COMPLETED");
 const amount=Number(order?.totalCents||0);
 return paid&&status!=="CANCELLED"&&Number.isSafeInteger(amount)&&amount>0;
}
export function sumConfirmedSales(orders){
 return (orders||[]).reduce((total,order)=>total+(isConfirmedSale(order)?Number(order.totalCents):0),0);
}
