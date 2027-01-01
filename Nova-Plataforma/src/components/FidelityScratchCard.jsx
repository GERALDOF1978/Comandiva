import React,{useEffect,useRef,useState} from "react";

const CONFETTI_COLORS=["#f59e0b","#10b981","#3b82f6","#ef4444","#a855f7","#facc15"];

export default function FidelityScratchCard({ticket,onReveal}){
 const canvasRef=useRef(null),confettiRef=useRef(null),drawing=useRef(false),revealedRef=useRef(ticket?.revealed===true),frameRef=useRef(null);
 const [revealed,setRevealed]=useState(ticket?.revealed===true),[revealError,setRevealError]=useState("");
 useEffect(()=>{if(ticket?.revealed===true){revealedRef.current=true;setRevealed(true)}},[ticket?.revealed]);
 const reward=ticket?.reward||{};
 const none=reward.type==="none";
 const value=reward.type==="percent"?String(reward.value||0)+"% de desconto":
  ["discount","cashback"].includes(reward.type)?(Number(reward.value||0)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):
  reward.type==="free_delivery"?"Frete grátis":
  reward.type==="product"?(reward.productName||reward.name||"Produto grátis"):reward.name;

 useEffect(()=>{
  const canvas=canvasRef.current;
  if(!canvas)return;
  const width=320,height=180,dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=width*dpr;canvas.height=height*dpr;
  const ctx=canvas.getContext("2d");
  if(!ctx)return;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const gradient=ctx.createLinearGradient(0,0,width,height);
  gradient.addColorStop(0,"#d1d5db");gradient.addColorStop(.48,"#f8fafc");gradient.addColorStop(1,"#9ca3af");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  ctx.strokeStyle="rgba(255,255,255,.55)";ctx.lineWidth=1;
  for(let x=-height;x<width;x+=18){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+height,height);ctx.stroke()}
  ctx.fillStyle="#26364b";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font="900 23px system-ui";ctx.fillText("RASPE AQUI",width/2,height/2-10);
  ctx.font="600 12px system-ui";ctx.fillStyle="#475569";ctx.fillText("Arraste o dedo para revelar",width/2,height/2+17);
  return()=>{if(frameRef.current)cancelAnimationFrame(frameRef.current)};
 },[]);

 function scratchAt(event){
  if(!drawing.current||revealedRef.current)return;
  const canvas=canvasRef.current,ctx=canvas?.getContext("2d");
  if(!canvas||!ctx)return;
  const rect=canvas.getBoundingClientRect();
  const scaleX=canvas.width/rect.width,scaleY=canvas.height/rect.height;
  const x=(event.clientX-rect.left)*scaleX,y=(event.clientY-rect.top)*scaleY;
  ctx.save();ctx.globalCompositeOperation="destination-out";ctx.beginPath();
  ctx.arc(x,y,22*Math.min(scaleX,scaleY),0,Math.PI*2);ctx.fill();ctx.restore();
 }
 async function checkProgress(){
  const canvas=canvasRef.current,ctx=canvas?.getContext("2d");
  if(!canvas||!ctx||revealedRef.current)return;
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  let transparent=0,sampled=0;
  for(let i=3;i<pixels.length;i+=64){sampled++;if(pixels[i]===0)transparent++}
  if(sampled&&transparent/sampled>=.55){
   try{
    if(!ticket?.revealed){
     if(typeof onReveal!=="function")throw new Error("Não foi possível salvar a raspadinha. Tente novamente.");
     await onReveal(ticket.id);
    }
    revealedRef.current=true;setRevealed(true);setRevealError("");ctx.clearRect(0,0,canvas.width,canvas.height);
    if(!none)celebrate();
   }catch(e){setRevealError(e?.message||"Não foi possível salvar o resultado. Tente novamente.")}
  }
 }
 function celebrate(){
  const canvas=confettiRef.current,card=canvas?.parentElement;
  const ctx=canvas?.getContext("2d");
  if(!canvas||!ctx||!card)return;
  const w=320,h=180,dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
  const pieces=Array.from({length:48},()=>({x:w/2+(Math.random()-.5)*90,y:h/2,vx:(Math.random()-.5)*6,vy:-Math.random()*5-1,size:Math.random()*5+3,color:CONFETTI_COLORS[Math.floor(Math.random()*CONFETTI_COLORS.length)],life:1,rotation:Math.random()*6,spin:(Math.random()-.5)*.2}));
  const animate=()=>{ctx.clearRect(0,0,w,h);let alive=0;pieces.forEach(p=>{if(p.life<=0)return;alive++;p.x+=p.vx;p.y+=p.vy;p.vy+=.15;p.rotation+=p.spin;p.life-=.014;ctx.save();ctx.globalAlpha=Math.max(0,p.life);ctx.translate(p.x,p.y);ctx.rotate(p.rotation);ctx.fillStyle=p.color;ctx.fillRect(-p.size/2,-p.size/3,p.size,p.size*.65);ctx.restore()});if(alive)frameRef.current=requestAnimationFrame(animate);else ctx.clearRect(0,0,w,h)};
  frameRef.current=requestAnimationFrame(animate);
 }
 const cardStyle={position:"relative",width:"min(100%,320px)",aspectRatio:"16 / 9",overflow:"hidden",borderRadius:18,border:revealed&&!none?"2px solid #f4b942":"1px solid #d8dee8",boxShadow:revealed&&!none?"0 10px 28px rgba(217,150,25,.2)":"0 5px 18px rgba(15,23,42,.10)",background:none?"linear-gradient(135deg,#f8fafc,#e2e8f0)":"linear-gradient(135deg,#fff8e8,#ffedbd)",userSelect:"none"};
 return <section style={{marginTop:14,display:"grid",justifyItems:"center",gap:9}}>
  <div style={{fontSize:12,fontWeight:900,letterSpacing:1.4,color:"#334155"}}>🎟️ SUA RASPADINHA PREMIADA</div>
  <div style={cardStyle}>
   <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:16,textAlign:"center",boxSizing:"border-box"}}>
    <span style={{fontSize:10,fontWeight:900,letterSpacing:1,textTransform:"uppercase",padding:"5px 10px",borderRadius:30,background:none?"#e2e8f0":"#fde7a8",color:none?"#475569":"#854d0e"}}>{none?"Continue tentando":"Você ganhou!"}</span>
    <strong style={{fontSize:22,lineHeight:1.2,marginTop:10,color:none?"#475569":"#713f12"}}>{none?"Não foi dessa vez":reward.name||"Prêmio especial"}</strong>
    <div style={{fontSize:15,fontWeight:800,marginTop:6,color:"#334155"}}>{none?"Faça mais um pedido e tente novamente!":value}</div>
    {!none&&ticket?.code&&<div style={{marginTop:9,padding:"6px 12px",borderRadius:8,background:"#fff",border:"1px dashed #d69e36",color:"#713f12",fontSize:13,fontWeight:900,letterSpacing:1}}>CUPOM: {ticket.code}</div>}
   </div>
   <canvas ref={confettiRef} aria-hidden="true" style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none",zIndex:2}}/>
   {!revealed&&<canvas ref={canvasRef} aria-label="Raspe para revelar seu prêmio" onPointerDown={e=>{drawing.current=true;e.currentTarget.setPointerCapture?.(e.pointerId);scratchAt(e)}} onPointerMove={scratchAt} onPointerUp={()=>{drawing.current=false;checkProgress()}} onPointerCancel={()=>{drawing.current=false;checkProgress()}} style={{position:"absolute",inset:0,width:"100%",height:"100%",touchAction:"none",cursor:"crosshair",zIndex:3}}/>}
  </div>
  <div style={{fontSize:12,color:"#64748b",textAlign:"center"}}>{revealed?(none?"Continue acumulando compras para ganhar outra raspadinha.":"Seu prêmio está guardado na sua conta para usar no próximo pedido."):"Passe o dedo ou o mouse sobre o cartão para raspar."}</div>
  {revealError&&<div role="alert" style={{fontSize:12,color:"#b42318",textAlign:"center"}}>{revealError}</div>}
  {!revealed&&!none&&ticket?.code&&<button type="button" onClick={()=>navigator.clipboard?.writeText(ticket.code)} style={{marginTop:1,padding:"8px 14px",border:0,borderRadius:9,background:"#17365d",color:"#fff",fontWeight:800}}>Copiar cupom</button>}
 </section>
}
