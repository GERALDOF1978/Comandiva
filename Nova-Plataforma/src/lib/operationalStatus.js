// Independent, opt-in schedule for new customer orders. Manual pause always wins.
const days=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const labels=["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
const minute=value=>typeof value==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
export const defaultOrderSchedule=()=>({enabled:false,timeZone:"America/Sao_Paulo",periods:[]});
export function validateOrderSchedule(raw){
 if(!raw||typeof raw.enabled!=="boolean"||!Array.isArray(raw.periods)||raw.periods.length>12)throw Error("invalid_schedule");
 const timeZone=typeof raw.timeZone==="string"?raw.timeZone.trim():"";
 if(!timeZone||timeZone.length>64)throw Error("invalid_timezone");
 new Intl.DateTimeFormat("en-US",{timeZone}).format();
 if(raw.enabled&&!raw.periods.length)throw Error("invalid_schedule");
 const used=new Uint8Array(10080);
 const periods=raw.periods.map(p=>{
  const start=minute(p.start),end=minute(p.end),week=Array.isArray(p.days)?[...new Set(p.days)].sort((a,b)=>a-b):[];
  if(start===null||end===null||!week.length||week.some(d=>!Number.isInteger(d)||d<0||d>6))throw Error("invalid_schedule");
  const length=(end-start+1440)%1440||1440;
  for(const day of week)for(let i=0;i<length;i++){const index=(day*1440+start+i)%10080;if(used[index])throw Error("overlapping_periods");used[index]=1}
  const name=typeof p.name==="string"?p.name.trim().slice(0,40):"";
  return {name,days:week,start:p.start,end:p.end};
 });
 return {enabled:raw.enabled,timeZone,periods};
}
export function orderAvailability(settings,date=new Date()){
 if(settings?.acceptingOrders===false)return {open:false,reason:"manual"};
 const raw=settings?.orderSchedule;
 if(raw?.enabled!==true)return {open:true,reason:"manual"};
 let schedule;try{schedule=validateOrderSchedule(raw)}catch{return {open:false,reason:"invalid"}}
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:schedule.timeZone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date).map(x=>[x.type,x.value]));
 const now=days.indexOf(p.weekday)*1440+Number(p.hour)*60+Number(p.minute);
 let next=null;
 for(const period of schedule.periods){
  const start=minute(period.start),end=minute(period.end),length=(end-start+1440)%1440||1440;
  for(const day of period.days){
   const offset=(now-day*1440-start+10080)%10080;
   if(offset<length)return {open:true,reason:"schedule"};
   const wait=(day*1440+start-now+10080)%10080;
   if(!next||wait<next.wait)next={wait,day,time:period.start,name:period.name||""};
  }
 }
 return {open:false,reason:"schedule",next:next?{...next,today:next.day===Math.floor(now/1440)&&next.wait<1440}:null};
}
export function isAcceptingOrders(settings,date){return orderAvailability(settings,date).open}
export function orderClosedMessage(settings,date){
 const availability=orderAvailability(settings,date);
 if(availability.open)return "";
 if(availability.next)return "Pedidos disponíveis "+(availability.next.today?"hoje":labels[availability.next.day])+" às "+availability.next.time+(availability.next.name?" ("+availability.next.name+")":"")+". Enquanto isso, explore nosso cardápio e escolha seu favorito!";
 return "No momento, os pedidos online estão pausados. Confira nosso cardápio e volte em breve!";
}

// Returns the next opening period's pickup/delivery slots, starting 30 minutes after opening.
export function nextOrderScheduleSlots(settings,date=new Date(),stepMinutes=30){
 const availability=orderAvailability(settings,date);
 if(settings?.acceptingOrders===false||availability.open||availability.reason!=="schedule")return [];
 let schedule;try{schedule=validateOrderSchedule(settings?.orderSchedule)}catch{return []}
 const fmt=new Intl.DateTimeFormat("en-US",{timeZone:schedule.timeZone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const partsAt=ts=>Object.fromEntries(fmt.formatToParts(new Date(ts)).map(x=>[x.type,x.value]));
 const startNow=Math.floor(date.getTime()/60000)*60000;
 let opening=null,periodFound=null;
 // Minute-by-minute search is bounded to one complete week and naturally handles timezone/DST changes.
 for(let offset=1;offset<=8*1440&&!opening;offset++){
  const ts=startNow+offset*60000,p=partsAt(ts),day=days.indexOf(p.weekday),minuteOfDay=Number(p.hour)*60+Number(p.minute);
  const match=schedule.periods.find(period=>period.days.includes(day)&&minute(period.start)===minuteOfDay);
  if(match){opening=ts;periodFound=match}
 }
 if(!opening||!periodFound)return [];
 const start=minute(periodFound.start),end=minute(periodFound.end),duration=(end-start+1440)%1440||1440;
 const slots=[];
 for(let elapsed=stepMinutes;elapsed<duration;elapsed+=stepMinutes){
  const ts=opening+elapsed*60000,p=partsAt(ts);
  const labelDate=new Intl.DateTimeFormat("pt-BR",{timeZone:schedule.timeZone,day:"2-digit",month:"2-digit"}).format(new Date(ts));
  slots.push({value:new Date(ts).toISOString(),label:labelDate+" às "+p.hour+":"+p.minute});
 }
 return slots;
}
export function isValidNextOrderSlot(settings,value,date=new Date()){
 if(typeof value!=="string"||!value)return false;
 const timestamp=Date.parse(value);
 if(!Number.isFinite(timestamp)||timestamp<=date.getTime())return false;
 return nextOrderScheduleSlots(settings,date).some(slot=>slot.value===new Date(timestamp).toISOString());
}
