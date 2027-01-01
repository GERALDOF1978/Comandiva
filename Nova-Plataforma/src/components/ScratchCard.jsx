import React,{useEffect,useRef,useState} from "react";

export default function ScratchCard({code,discountPercent=10,minimumCents=5000}){
 const canvasRef=useRef(null),scratching=useRef(false),scratched=useRef(0),[revealed,setRevealed]=useState(false);
 useEffect(()=>{
  const canvas=canvasRef.current;if(!canvas)return;
  const width=Math.max(260,canvas.clientWidth||300),height=88,dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);
  const gradient=ctx.createLinearGradient(0,0,width,height);gradient.addColorStop(0,"#d5d9df");gradient.addColorStop(.45,"#f7f8fa");gradient.addColorStop(1,"#aeb6c2");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  ctx.fillStyle="#596273";ctx.font="800 17px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("RASPE AQUI",width/2,height/2);
  ctx.strokeStyle="#ffffff99";ctx.lineWidth=2;
  for(let x=12;x<width;x+=18){ctx.beginPath();ctx.moveTo(x,8);ctx.lineTo(x-22,height-8);ctx.stroke()}
 },[]);
 function scratch(event){
  if(!scratching.current||revealed)return;
  const canvas=canvasRef.current,ctx=canvas?.getContext("2d");if(!canvas||!ctx)return;
  const rect=canvas.getBoundingClientRect(),dpr=canvas.width/Math.max(1,rect.width);
  const x=(event.clientX-rect.left)*dpr,y=(event.clientY-rect.top)*dpr;
  ctx.globalCompositeOperation="destination-out";ctx.beginPath();ctx.arc(x,y,22*dpr,0,Math.PI*2);ctx.fill();
  scratched.current+=1;if(scratched.current>=16){setRevealed(true);scratching.current=false}
 }
 const money=(Number(minimumCents||0)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 return <div style={{position:"relative",overflow:"hidden",borderRadius:16,border:"1px solid #f2c36d",background:"linear-gradient(135deg,#fff8e7,#ffedc2)",padding:14,marginTop:14,color:"#683b08"}}>
  <div style={{textAlign:"center",fontWeight:900,fontSize:12,letterSpacing:1.5}}>🎟️ RASPADINHA PREMIADA</div>
  <div style={{textAlign:"center",fontWeight:900,fontSize:32,color:"#b85a00",margin:"6px 0"}}>{discountPercent}% DE DESCONTO</div>
  <div style={{textAlign:"center",fontSize:12,marginBottom:10}}>Na próxima compra a partir de {money}</div>
  {!revealed&&<canvas ref={canvasRef} aria-label="Raspe para revelar seu cupom" onPointerDown={event=>{scratching.current=true;event.currentTarget.setPointerCapture?.(event.pointerId);scratch(event)}} onPointerMove={scratch} onPointerUp={()=>{scratching.current=false}} onPointerCancel={()=>{scratching.current=false}} style={{display:"block",width:"100%",height:88,borderRadius:10,touchAction:"none",cursor:"crosshair"}}/>}
  {revealed?<div style={{textAlign:"center",padding:"12px 8px",background:"#fff",borderRadius:10,border:"1px dashed #d97706"}}><b style={{fontSize:13}}>SEU CUPOM</b><div style={{fontSize:22,fontWeight:900,letterSpacing:1,margin:"5px 0"}}>{code}</div><button type="button" onClick={()=>navigator.clipboard?.writeText(code)} style={{border:0,borderRadius:8,background:"#b85a00",color:"#fff",fontWeight:800,padding:"9px 14px",cursor:"pointer"}}>Copiar cupom</button><small style={{display:"block",marginTop:8}}>Use na próxima compra elegível. Válido uma vez.</small></div>:<div><small style={{display:"block",textAlign:"center",marginTop:8}}>Passe o dedo ou o mouse sobre a área para raspar.</small><button type="button" onClick={()=>setRevealed(true)} style={{display:"block",margin:"8px auto 0",border:0,background:"transparent",color:"#8a4b08",textDecoration:"underline",fontWeight:700,cursor:"pointer"}}>Revelar desconto</button></div>}
 </div>
}
