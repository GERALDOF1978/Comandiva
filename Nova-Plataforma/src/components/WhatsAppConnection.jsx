import {normalizeWhatsappPhone} from "../lib/whatsappPhone.js";
import React,{useEffect,useState} from "react";
import {Phone} from "lucide-react";
import QRCode from "qrcode";
import WhatsAppScheduleSettings from "./WhatsAppScheduleSettings.jsx";
import {auth} from "../lib/firebase.js";
const errors={
 assistant_plan_required:"O Assistente de WhatsApp precisa estar incluído no plano ativo.",
 assistant_whatsapp_required:"Conecte o WhatsApp da loja antes de ativar o assistente.",
 assistant_existing_webhook:"Esta instância já tem um webhook. A integração existente precisa ser ajustada antes de ligar o assistente.",
 assistant_webhook_unavailable:"Não foi possível configurar o recebimento das mensagens na Evolution API.",
 evolution_not_configured:"A Evolution API ainda não foi conectada ao servidor. Configure EVOLUTION_API_URL e EVOLUTION_API_KEY no ambiente do Dishy.",
 evolution_connection_unavailable:"Não foi possível consultar a Evolution API. Confira a URL, a chave e a instância.",
 evolution_create_failed:"A Evolution API não permitiu criar a instância. Confira a integração.",
 evolution_connect_failed:"Não foi possível gerar o QR Code. Confira se a instância está funcionando.",
 invalid_phone:"Digite um número brasileiro com DDD para salvar ou gerar o código de pareamento.",
 invalid_allowlist:"Confira os números informados. Use um número por linha, com DDD.",
 empty_allowlist:"Cadastre pelo menos um número autorizado antes de ativar a restrição.",
 owner_only:"Apenas o proprietário do estabelecimento pode conectar o WhatsApp.",
 whatsapp_connection_unavailable:"Falha temporária na consulta ao WhatsApp. Tente novamente."
};
export default function WhatsAppConnection({membership}){
 const [info,setInfo]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [qrImage,setQrImage]=useState(""),[pairCode,setPairCode]=useState(""),[phone,setPhone]=useState("");
 const [mode,setMode]=useState("qr");
 const [restrictOnlyAuthorized,setRestrictOnlyAuthorized]=useState(false);
 const [allowedNumbersText,setAllowedNumbersText]=useState("");
 const restaurantId=membership.restaurantId;
 async function request(method,action,enabled,extra={}){
  const user=auth.currentUser;if(!user)throw Error("Faça login novamente.");
  const body=method==="POST"?JSON.stringify({restaurantId,action,enabled,phone,...extra}):undefined;
  const res=await fetch("/api/whatsapp-connection"+(method==="GET"?"?restaurantId="+encodeURIComponent(restaurantId):""),{method,headers:{Authorization:"Bearer "+await user.getIdToken(),...(body?{"Content-Type":"application/json"}:{})},...(body?{body}:{})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(errors[data.error]||"Não foi possível se comunicar com a Evolution API.");
  return data;
 }
 async function refresh(silent=false){
  if(!silent)setBusy(true);if(!silent)setError("");
  try{const data=await request("GET","status");setInfo(data);setRestrictOnlyAuthorized(data.restrictOnlyAuthorized===true);setAllowedNumbersText((data.allowedNumbers||[]).join("\\n"));if(data.connected){setQrImage("");setPairCode("");setMessage("WhatsApp conectado. A entrega de notificações depende dos fluxos do n8n estarem publicados.")}}catch(e){if(!silent)setError(e.message)}finally{if(!silent)setBusy(false)}
 }
 useEffect(()=>{let active=true;(async()=>{try{const user=auth.currentUser;if(!user)return;const res=await fetch("/api/whatsapp-connection?restaurantId="+encodeURIComponent(restaurantId),{headers:{Authorization:"Bearer "+await user.getIdToken()}});const data=await res.json().catch(()=>({}));if(!active)return;if(res.ok){setInfo(data);setPhone(current=>current||data.pairingPhone||"");setRestrictOnlyAuthorized(data.restrictOnlyAuthorized===true);setAllowedNumbersText((data.allowedNumbers||[]).join("\\n"))}else setError(errors[data.error]||"Não foi possível consultar a integração.")}catch(e){if(active)setError("Não foi possível consultar o WhatsApp.")}})();return()=>{active=false}},[restaurantId]);
 useEffect(()=>{if(info?.connected||(!qrImage&&!pairCode))return;const poll=setInterval(()=>refresh(true),10000);return()=>clearInterval(poll)},[info?.connected,qrImage,pairCode,restaurantId]);
 async function connect(action){setBusy(true);setError("");setMessage("");setQrImage("");setPairCode("");try{const data=await request("POST",action);setInfo(data);if(action==="pair"){if(data.pairingCode){setPairCode(data.pairingCode);setMessage("Abra o WhatsApp do número informado e digite o código de pareamento.")}else setError("A Evolution API não retornou um código de pareamento. Tente gerar o QR em outra tela.")}else if(data.qrImage){setQrImage(data.qrImage);setMessage("Escaneie com o WhatsApp em Aparelhos conectados.")}else if(data.qrCode){const img=await QRCode.toDataURL(data.qrCode,{width:300,margin:2});setQrImage(img);setMessage("Escaneie o QR Code no WhatsApp.")}else{setMessage("Conexão iniciada, mas ainda não há QR Code. Consulte o status e tente novamente.")}}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function savePhone(event){
  event.preventDefault();
  if(!normalizeWhatsappPhone(phone)){setError(errors.invalid_phone);setMessage("");return;}
  setBusy(true);setError("");setMessage("");
  try{
   const data=await request("POST","savePhone");
   setPhone(data.pairingPhone);
   setInfo(current=>({...current,pairingPhone:data.pairingPhone}));
   setMessage("Número do WhatsApp salvo.");
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function saveAssistantAccess(){
  const raw=allowedNumbersText.split(/[\\n,;]+/).map(value=>value.trim()).filter(Boolean);
  const allowedNumbers=raw.map(normalizeWhatsappPhone);
  if(raw.some((value,index)=>!allowedNumbers[index])){
   setError(errors.invalid_allowlist);setMessage("");return;
  }
  if(restrictOnlyAuthorized&&allowedNumbers.length===0){
   setError(errors.empty_allowlist);setMessage("");return;
  }
  setBusy(true);setError("");setMessage("");
  try{
   const data=await request("POST","saveAssistantAccess",undefined,{restrictOnlyAuthorized,allowedNumbers});
   setInfo(current=>({...current,...data}));
   setAllowedNumbersText(data.allowedNumbers.join("\\n"));
   setMessage("Autorização de envio salva.");
  }catch(e){setError(errors[e.message]||e.message)}finally{setBusy(false)}
 }
 async function toggleAssistant(){
  setBusy(true);setError("");setMessage("");
  try{
   const data=await request("POST","assistant",!info.assistantEnabled);
   setInfo(current=>({...current,assistantEnabled:data.assistantEnabled}));
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <section className="panel big dishyIntegrationPanel"><div className="moduleIntro"><div className="moduleIcon"><Phone/></div><div><h2>WhatsApp para notificações</h2><p>Conecte o WhatsApp do restaurante à Evolution API para que os fluxos de avisos do n8n possam enviar mensagens sobre pedidos.</p></div></div>
 <p className="integrationStatus"><b>Status:</b> {info?.connected?"Conectado":info?.configured?"Aguardando conexão":"Integração não configurada"} {info?.instance&&<small>Instância: {info.instance}</small>}</p>
 <form className="integrationConnect" onSubmit={savePhone} style={{display:"grid",gap:10}}>
  <label>WhatsApp do restaurante, com DDD<input type="tel" value={phone} onChange={e=>{setPhone(e.target.value);setError("");setMessage("")}} autoComplete="tel" placeholder="(19) 99999-9999"/></label>
  <button className="integrationPrimaryButton" type="submit" disabled={busy} style={{width:"100%"}}>{busy?"Aguarde...":"Salvar WhatsApp"}</button>
  {error&&<p className="integrationError" role="alert">{error}</p>}{message&&<p className="integrationSuccess" role="status">{message}</p>}
  <small>Depois de salvar, conecte pelo QR Code ou pelo código de pareamento.</small>
 </form>
 <div className="integrationModeTabs"><button type="button" className={mode==="qr"?"active":""} onClick={()=>setMode("qr")}>Conectar por QR Code</button><button type="button" className={mode==="pair"?"active":""} onClick={()=>setMode("pair")}>Mesmo celular: usar código</button></div>
 {!info?.connected&&<div className="integrationConnect">
 {mode==="qr"?<><p>Abra esta página no computador ou em outro aparelho. No celular que tem o WhatsApp, acesse <b>Aparelhos conectados → Conectar um aparelho</b> e escaneie o QR Code abaixo.</p><button className="integrationPrimaryButton" type="button" onClick={()=>connect("connect")} disabled={busy}>{busy?"Consultando...":"Gerar QR Code do WhatsApp"}</button>{qrImage&&<img className="integrationQrImage" src={qrImage} alt="QR Code para conectar o WhatsApp à Evolution API"/>}</>:
 <><p>Se o QR Code aparecer no <b>mesmo celular</b> em que está o WhatsApp, não será possível escanear a própria tela. Use o código de pareamento.</p><button className="integrationPrimaryButton" type="button" disabled={busy||!normalizeWhatsappPhone(phone)} onClick={()=>connect("pair")}>{busy?"Aguarde...":"Gerar código de pareamento"}</button>{pairCode&&<div className="integrationPairCode"><small>Código de pareamento</small><strong>{pairCode}</strong><button type="button" onClick={()=>navigator.clipboard.writeText(pairCode)}>Copiar código</button></div>}<p>No WhatsApp do próprio celular: <b>Configurações / ⋮ → Aparelhos conectados → Conectar aparelho → Conectar com número de telefone</b>. Digite o código exibido aqui. Os nomes podem variar conforme a versão do WhatsApp.</p></>}
 </div>}
 <button type="button" className="integrationSecondaryButton" onClick={()=>refresh(false)} disabled={busy}>{busy?"Verificando...":"Verificar status da conexão"}</button>
 <div className="integrationConnect">
  <h3>Assistente de WhatsApp</h3>
  <p>Envia o link e o banner do cardápio na primeira mensagem. Responde novamente após 24 horas de inatividade ou quando o cliente solicita o cardápio, com proteção contra repetições. Com os turnos ativados, também responde quando o atendimento muda.</p>
  <div style={{border:"1px solid #eaecf0",borderRadius:12,padding:14,margin:"14px 0",display:"grid",gap:10}}>
   <label style={{display:"flex",alignItems:"center",gap:9,fontWeight:700,color:"#344054"}}>
    <input type="checkbox" checked={restrictOnlyAuthorized} onChange={e=>setRestrictOnlyAuthorized(e.target.checked)} disabled={busy}/>
    Enviar link e banner somente para números autorizados
   </label>
   <p style={{margin:0}}>Ative para limitar o envio automático. Com a opção desativada, o atendimento continua funcionando como hoje.</p>
   <label style={{display:"grid",gap:6,fontSize:13,fontWeight:700,color:"#344054"}}>
    Números autorizados (um por linha)
    <textarea value={allowedNumbersText} onChange={e=>setAllowedNumbersText(e.target.value)} rows={3} placeholder={"(19) 99999-9999\\n(19) 98888-8888"} disabled={busy} style={{width:"100%",border:"1px solid #d0d5dd",borderRadius:9,padding:10,resize:"vertical"}}/>
   </label>
   <small style={{color:"#667085"}}>Informe o WhatsApp com DDD. Até 50 números por estabelecimento.</small>
   <button type="button" className="integrationSecondaryButton" onClick={saveAssistantAccess} disabled={busy}>{busy?"Salvando...":"Salvar autorização"}</button>
  </div>

  {info&&(info.assistantIncluded||info.assistantEnabled)
   ?<button type="button" className="integrationSecondaryButton" onClick={toggleAssistant} disabled={busy||(!info.assistantEnabled&&!info.connected)}>{info.assistantEnabled?"Desativar assistente":"Ativar assistente"}</button>
   :info&&<p>Disponível em planos com o Assistente de WhatsApp.</p>}
 </div>
 {(info?.assistantIncluded||info?.assistantEnabled)&&<WhatsAppScheduleSettings restaurantId={restaurantId} initial={info.assistantSchedule} disabled={busy} onSave={schedule=>setInfo(current=>({...current,assistantSchedule:schedule}))}/>}
 <details className="integrationTutorial"><summary>Passo a passo e orientações</summary><ol><li>Use um número do estabelecimento autorizado para receber e enviar notificações.</li><li>Tenha uma instância da Evolution API configurada no servidor Dishy.</li><li>Escolha QR Code para conectar por outra tela ou código de pareamento para usar o mesmo celular.</li><li>No WhatsApp, entre em Aparelhos conectados e confirme a conexão.</li><li>Use Verificar status até aparecer Conectado. Depois valide os eventos de notificação no n8n.</li></ol><p>O QR Code é temporário e deve ser gerado novamente se expirar. Conectar o número não publica automaticamente os fluxos de mensagens.</p><p>Envie apenas notificações esperadas pelos clientes, com respeito às regras e à privacidade do WhatsApp.</p></details>

 </section>
}
