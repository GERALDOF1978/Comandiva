import React,{useEffect,useState} from "react";
import {defaultSchedule,scheduleDays,validateSchedule,resolveSchedule} from "../lib/whatsappSchedule.js";
import {auth} from "../lib/firebase.js";

const zones=[["America/Sao_Paulo","Brasília / São Paulo"],["America/Manaus","Manaus"],["America/Rio_Branco","Rio Branco"],["America/Cuiaba","Cuiabá"],["America/Belem","Belém"],["America/Noronha","Fernando de Noronha"]];
const field={display:"grid",gap:5};
const panel={display:"grid",gap:12,border:"1px solid #dce5ef",borderRadius:12,padding:12,background:"#f8fafc"};
const validationMessage=e=>e.message==="overlapping_shifts"?"Existem turnos sobrepostos. Ajuste os horários e os dias.":e.message==="invalid_banner"?"Use uma imagem hospedada pelo Dishy.":"Preencha os nomes, mensagens, dias e horários de todos os turnos.";
async function resizeImage(file){
 if(!file||!file.type.startsWith("image/")||file.size>12*1024*1024)throw Error("invalid_image");
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
  const scale=Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",.85);
 }finally{URL.revokeObjectURL(url)}
}
export default function WhatsAppScheduleSettings({restaurantId,initial,onSave,disabled}){
 const [previewChoice,setPreviewChoice]=useState("auto");
 const [form,setForm]=useState(()=>initial||defaultSchedule()),[busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState(""),[uploading,setUploading]=useState("");
 useEffect(()=>{setForm(initial||defaultSchedule());setStatus("");setError("")},[restaurantId,initial]);
 const update=(key,value)=>setForm(f=>({...f,[key]:value}));
 const shiftChange=(id,changes)=>setForm(f=>({...f,shifts:f.shifts.map(s=>s.id===id?{...s,...changes}:s)}));
 function addShift(){setForm(f=>({...f,shifts:[...f.shifts,{id:crypto.randomUUID(),name:"",days:[1,2,3,4,5],start:"08:00",end:"17:00",message:"Olá! Estamos atendendo. Confira nossas opções!",bannerUrl:""}]}))}
 async function upload(file,id){
  if(!file)return;setUploading(id);setError("");setStatus("");
  try{const image=await resizeImage(file),token=await auth.currentUser.getIdToken(),r=await fetch("/api/upload-image",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({restaurantId,image})}),data=await r.json();
   if(!r.ok||!data.url)throw Error("upload_failed");
   if(id==="closed")update("closedBannerUrl",data.url);else shiftChange(id,{bannerUrl:data.url});setStatus("Imagem carregada. Salve a configuração.");
  }catch{setError("Não foi possível carregar a imagem. Use PNG ou JPG de até 12 MB.")}finally{setUploading("")}
 }
 async function save(e){e.preventDefault();setError("");setStatus("");let schedule;try{schedule=validateSchedule(form)}catch(e){setError(validationMessage(e));return}
  setBusy(true);try{const token=await auth.currentUser.getIdToken(),r=await fetch("/api/whatsapp-connection",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({restaurantId,action:"saveAssistantSchedule",schedule})}),data=await r.json();if(!r.ok)throw Error(data.error||"save_failed");onSave(data.assistantSchedule);setStatus("Horários e mensagens salvos com sucesso.")}catch(e){setError(e.message==="assistant_plan_required"?"O plano ativo precisa incluir o assistente.":e.message==="overlapping_shifts"?"Corrija os horários sobrepostos.":"Não foi possível salvar as configurações.")}finally{setBusy(false)}
 }
 function imageField(id,url,remove){return <div style={field}><span>Banner opcional (se vazio, usa o banner da loja)</span>{url&&<><img src={url} alt="Banner personalizado" style={{width:"100%",maxHeight:160,objectFit:"contain",borderRadius:8}}/><button type="button" className="integrationSecondaryButton" disabled={busy||!!uploading} onClick={remove}>Remover banner deste turno</button></>}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy||!!uploading||disabled} onChange={e=>upload(e.target.files?.[0],id)}/>{uploading===id&&<small>Enviando imagem...</small>}</div>}
 const selectedShift=form.shifts.find(s=>s.id===previewChoice);
 const preview=previewChoice==="auto"?resolveSchedule(form):previewChoice==="closed"?{name:"Fora do horário",message:form.closedMessage,bannerUrl:form.closedBannerUrl}:selectedShift;
 return <form onSubmit={save} className="integrationConnect" style={{display:"grid",gap:12}}>
 <h3>Atendimento inteligente 24h</h3><p>Configure mensagens e imagens por dia e horário. As respostas continuam sendo enviadas pelo assistente quando o cliente entra em contato.</p>
 <label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" checked={form.enabled} disabled={disabled||busy} onChange={e=>update("enabled",e.target.checked)}/> Ativar atendimento por turnos</label>
 <label style={field}>Fuso horário<select value={form.timeZone} onChange={e=>update("timeZone",e.target.value)}>{zones.map(([v,l])=><option key={v} value={v}>{l}</option>)}{!zones.some(([v])=>v===form.timeZone)&&<option value={form.timeZone}>{form.timeZone}</option>}</select></label>
 {form.shifts.map((shift,index)=><div key={shift.id} style={panel}>
 <strong>Turno {index+1}</strong>
 <label style={field}>Nome do atendimento<input value={shift.name} maxLength={80} placeholder="Ex.: Almoço, jantar, balcão" onChange={e=>shiftChange(shift.id,{name:e.target.value})}/></label>
 <div style={field}><span>Dias de início do turno</span><div style={{display:"flex",flexWrap:"wrap",gap:8}}>{scheduleDays.map((d,i)=><label key={d} style={{display:"inline-flex",alignItems:"center",gap:4,padding:6,background:"#fff",borderRadius:6}}><input type="checkbox" checked={shift.days.includes(i)} onChange={e=>shiftChange(shift.id,{days:e.target.checked?[...shift.days,i]:shift.days.filter(x=>x!==i)})}/>{d}</label>)}</div></div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}><label style={field}>Início<input type="time" value={shift.start} onChange={e=>shiftChange(shift.id,{start:e.target.value})}/></label><label style={field}>Fim<input type="time" value={shift.end} onChange={e=>shiftChange(shift.id,{end:e.target.value})}/></label></div>
 <small>Se o fim for menor que o início, o atendimento termina no dia seguinte. Horários iguais representam 24 horas.</small>
 <label style={field}>Mensagem automática<textarea rows={5} maxLength={1500} value={shift.message} onChange={e=>shiftChange(shift.id,{message:e.target.value})}/></label>
 {imageField(shift.id,shift.bannerUrl,()=>shiftChange(shift.id,{bannerUrl:""}))}
 <button type="button" className="integrationSecondaryButton" disabled={busy||!!uploading} onClick={()=>setForm(f=>({...f,shifts:f.shifts.filter(s=>s.id!==shift.id)}))}>Remover turno</button>
 </div>)}
 <button type="button" className="integrationSecondaryButton" disabled={busy||!!uploading||form.shifts.length>=12} onClick={addShift}>＋ Adicionar turno</button>
 <div style={panel}><strong>Fora dos horários cadastrados</strong><label style={field}>Mensagem de boas-vindas e horários<textarea rows={5} maxLength={1500} value={form.closedMessage} onChange={e=>update("closedMessage",e.target.value)}/></label>{imageField("closed",form.closedBannerUrl,()=>update("closedBannerUrl",""))}</div>
 <label style={field}>Simular uma resposta<select value={previewChoice} onChange={e=>setPreviewChoice(e.target.value)}><option value="auto">Horário atual</option>{form.shifts.map(s=><option key={s.id} value={s.id}>{s.name||"Turno sem nome"}</option>)}<option value="closed">Fora do horário</option></select></label>
 {preview&&<div style={{...panel,background:"#eaf5ec"}}><strong>Prévia: {preview.name}</strong><p style={{whiteSpace:"pre-wrap",margin:0}}>{preview.message}</p><small>O link do cardápio da loja será acrescentado automaticamente.</small>{preview.bannerUrl&&<img src={preview.bannerUrl} alt="Banner da prévia" style={{width:"100%",maxHeight:160,objectFit:"contain"}}/>}</div>}
 <small>Os turnos do WhatsApp são independentes dos horários de pedidos. Configure os pedidos em Meu estabelecimento → Horários de recebimento de pedidos online. O link do cardápio permanece igual; o sistema informa a próxima abertura quando os pedidos estão fechados. A prévia mostra a mensagem personalizada, sem a informação dinâmica dos pedidos.</small>
 {error&&<p role="alert" className="integrationError">{error}</p>}{status&&<p role="status" className="integrationSuccess">{status}</p>}
 <button type="submit" className="integrationPrimaryButton" disabled={disabled||busy||!!uploading}>{busy?"Salvando...":"Salvar atendimento por turnos"}</button>
 </form>
}