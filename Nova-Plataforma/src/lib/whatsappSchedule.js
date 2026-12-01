// Shared, tenant-specific schedule rules. No restaurant names or IDs are hardcoded.
export const scheduleDays=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
export const defaultSchedule=()=>({enabled:false,timeZone:"America/Sao_Paulo",closedMessage:"Olá! No momento estamos fora do horário de funcionamento. Confira nosso cardápio e volte durante nosso atendimento.",closedBannerUrl:"",shifts:[]});
const minuteOf=value=>typeof value==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
const dayNames=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const clean=(value,max)=>typeof value==="string"?value.trim().slice(0,max):"";
function bannerUrl(value){
 if(!value)return "";
 if(typeof value!=="string"||value.length>4096)throw Error("invalid_banner");
 const url=new URL(value);
 if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash||!["i.ibb.co","i.ibb.co.com","firebasestorage.googleapis.com"].includes(url.hostname))throw Error("invalid_banner");
 if(url.hostname==="firebasestorage.googleapis.com"&&(!url.pathname.startsWith("/v0/b/saas-delivery-551a4.firebasestorage.app/o/")||url.searchParams.get("alt")!=="media"))throw Error("invalid_banner");
 if(!/\.(png|jpe?g|webp)$/i.test(url.pathname))throw Error("invalid_banner");
 return url.href;
}
export function validateSchedule(raw){
 if(!raw||typeof raw.enabled!=="boolean"||!Array.isArray(raw.shifts)||raw.shifts.length>12)throw Error("invalid_schedule");
 const timeZone=clean(raw.timeZone,64);new Intl.DateTimeFormat("en-US",{timeZone}).format();
 const closedMessage=clean(raw.closedMessage,1500);
 if(raw.enabled&&(!closedMessage||!raw.shifts.length))throw Error("invalid_schedule");
 const used=new Uint8Array(10080),ids=new Set();
 const shifts=raw.shifts.map(s=>{
  const id=clean(s.id,64),name=clean(s.name,80),message=clean(s.message,1500);
  const days=Array.isArray(s.days)?[...new Set(s.days)].sort((a,b)=>a-b):[];
  const start=minuteOf(s.start),end=minuteOf(s.end);
  if(!/^[\w-]{1,64}$/.test(id)||ids.has(id)||!name||!message||!days.length||days.some(d=>!Number.isInteger(d)||d<0||d>6)||start===null||end===null)throw Error("invalid_schedule");
  ids.add(id);
  // Equal times explicitly represent a 24h shift. Overnight shifts belong to their start day.
  const length=(end-start+1440)%1440||1440;
  for(const day of days)for(let m=0;m<length;m++){const i=(day*1440+start+m)%10080;if(used[i])throw Error("overlapping_shifts");used[i]=1}
  return {id,name,days,start:s.start,end:s.end,message,bannerUrl:bannerUrl(s.bannerUrl)};
 });
 return {enabled:raw.enabled,timeZone,closedMessage,closedBannerUrl:bannerUrl(raw.closedBannerUrl),shifts};
}
export function resolveSchedule(raw,date=new Date()){
 if(raw?.enabled!==true)return null;
 let schedule;try{schedule=validateSchedule(raw)}catch{return null}
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:schedule.timeZone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date).map(p=>[p.type,p.value]));
 const now=dayNames.indexOf(parts.weekday)*1440+Number(parts.hour)*60+Number(parts.minute);
 for(const shift of schedule.shifts){const start=minuteOf(shift.start),end=minuteOf(shift.end),length=(end-start+1440)%1440||1440;
  if(shift.days.some(d=>(now-(d*1440+start)+10080)%10080<length))return {key:"shift:"+shift.id,name:shift.name,message:shift.message,bannerUrl:shift.bannerUrl};
 }
 return {key:"closed",name:"Fora do horário",message:schedule.closedMessage,bannerUrl:schedule.closedBannerUrl};
}