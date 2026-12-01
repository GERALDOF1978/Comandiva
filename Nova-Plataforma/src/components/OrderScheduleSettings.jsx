import React from "react";
import {defaultOrderSchedule,orderAvailability,orderClosedMessage} from "../lib/operationalStatus.js";
const days=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const zones=[["America/Sao_Paulo","Brasília / São Paulo"],["America/Manaus","Manaus"],["America/Rio_Branco","Rio Branco"],["America/Cuiaba","Cuiabá"],["America/Belem","Belém"],["America/Noronha","Fernando de Noronha"]];
const field={display:"grid",gap:6};
export default function OrderScheduleSettings({value,onChange,paused=false,disabled=false}){
 const schedule=value||defaultOrderSchedule();
 const update=patch=>onChange({...schedule,...patch});
 const changePeriod=(index,patch)=>update({periods:schedule.periods.map((p,i)=>i===index?{...p,...patch}:p)});
 const current=orderAvailability({orderSchedule:schedule,acceptingOrders:!paused});
 return <section className="brandSettings" style={{display:"grid",gap:12}}>
 <h3>Horários de recebimento de pedidos online</h3>
 <p>Independente das mensagens do WhatsApp. O cardápio permanece visível 24h. O horário controla novos pedidos de clientes, sem bloquear o PDV ou o pagamento de contas existentes.</p>
 <label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" checked={schedule.enabled} disabled={disabled} onChange={e=>update({enabled:e.target.checked})}/> Controlar os pedidos automaticamente</label>
 {schedule.enabled&&<>
 <label style={field}>Fuso horário<select value={schedule.timeZone} disabled={disabled} onChange={e=>update({timeZone:e.target.value})}>{zones.map(([v,l])=><option key={v} value={v}>{l}</option>)}{!zones.some(([v])=>v===schedule.timeZone)&&<option value={schedule.timeZone}>{schedule.timeZone}</option>}</select></label>
 {schedule.periods.map((p,index)=><div key={index} style={{display:"grid",gap:10,border:"1px solid #dce5ef",borderRadius:12,padding:12,background:"#f8fafc"}}>
 <strong>Turno {index+1}</strong><label style={field}>Nome do turno<input type="text" maxLength={40} value={p.name||""} placeholder="Ex.: Almoço, lanches, pastelaria" disabled={disabled} onChange={e=>changePeriod(index,{name:e.target.value})}/></label><div style={{display:"flex",flexWrap:"wrap",gap:8}}>{days.map((d,i)=><label key={d} style={{display:"inline-flex",alignItems:"center",gap:4,padding:6}}><input type="checkbox" checked={p.days.includes(i)} disabled={disabled} onChange={e=>changePeriod(index,{days:e.target.checked?[...p.days,i]:p.days.filter(x=>x!==i)})}/>{d}</label>)}</div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}><label style={field}>Abertura<input type="time" required value={p.start} disabled={disabled} onChange={e=>changePeriod(index,{start:e.target.value})}/></label><label style={field}>Fechamento<input type="time" required value={p.end} disabled={disabled} onChange={e=>changePeriod(index,{end:e.target.value})}/></label></div>
 <button type="button" className="integrationSecondaryButton" disabled={disabled} onClick={()=>update({periods:schedule.periods.filter((_,i)=>i!==index)})}>Remover horário</button>
 </div>)}
 <button type="button" className="integrationSecondaryButton" disabled={disabled||schedule.periods.length>=12} onClick={()=>update({periods:[...schedule.periods,{name:"",days:[1,2,3,4,5],start:"08:00",end:"17:00"}]})}>＋ Adicionar horário</button>
 <small>Marque os dias de início. Ex.: 19:00–00:00 termina na meia-noite seguinte. Horários iguais representam atendimento de 24h.</small>
 <div role="status" style={{padding:12,borderRadius:10,background:current.open?"#e5f5e9":"#fff3e5",color:"#17243a"}}><b>Prévia da configuração: {current.open?"Recebendo pedidos":current.reason==="invalid"?"Confira os horários":paused?"Pausado manualmente":"Fora do horário"}</b>{!current.open&&<p>{orderClosedMessage({orderSchedule:schedule,acceptingOrders:!paused})}</p>}</div>
 </>}
 <small>A pausa manual do painel inicial sempre tem prioridade. Ao retomar, os pedidos voltam a seguir os horários configurados. Clique em Salvar alterações para aplicar.</small>
 </section>
}