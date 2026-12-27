import {cert,getApps,initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";

function getAdmin(){
  if(getApps().length)return getApps()[0];
  const projectId=process.env.FIREBASE_PROJECT_ID;
  const clientEmail=process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n");
  if(!projectId||!clientEmail||!privateKey)throw new Error("Firebase Admin não configurado");
  return initializeApp({credential:cert({projectId,clientEmail,privateKey})});
}
function esc(value){return String(value||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
export default async function handler(req,res){
  if(req.method!=="GET")return res.status(405).send("Method not allowed");
  const slug=String(req.query?.slug||"").trim().toLowerCase();
  if(!/^[a-z0-9-]{1,90}$/.test(slug))return res.status(400).send("Link inválido");
  try{
    getAdmin();
    const db=getFirestore();
    const mapping=await db.collection("restaurantSlugs").doc(slug).get();
    if(!mapping.exists)return res.status(404).send("Estabelecimento não encontrado");
    const restaurantId=String(mapping.data()?.restaurantId||"");
    if(!/^[\\w-]{5,128}$/.test(restaurantId))return res.status(404).send("Estabelecimento não encontrado");
    const [settingsSnap,restaurantSnap,brandSnap]=await Promise.all([
      db.collection("restaurants").doc(restaurantId).collection("settings").doc("public").get(),
      db.collection("restaurants").doc(restaurantId).get(),
      db.doc("platformSettings/branding").get()
    ]);
    const settings=settingsSnap.data()||{},restaurant=restaurantSnap.data()||{},brand=brandSnap.data()||{};
    const name=String(settings.name||restaurant.name||"Cardápio Digital").trim().slice(0,90);
    const description=String(settings.brandSlogan||("Peça online pelo cardápio digital de "+name+".")).trim().slice(0,180);
    const image=[settings.logoUrl,settings.coverUrl,brand.logoUrl,brand.bannerUrl].find(v=>/^https:\/\/[^\\s"'<>]+$/i.test(String(v||"")))||"https://dishy.com.br/dishy-icon.svg?v=20261030-d";
    const page="https://dishy.com.br/cardapio/"+encodeURIComponent(slug);
    const target="/?loja="+encodeURIComponent(slug);
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.setHeader("Cache-Control","public, max-age=60, s-maxage=300");
    return res.status(200).send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)} — Cardápio Digital</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${page}"><meta property="og:type" content="website"><meta property="og:site_name" content="Dishy"><meta property="og:title" content="${esc(name)} — Cardápio Digital"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${page}"><meta property="og:image" content="${esc(image)}"><meta property="og:image:alt" content="Logo de ${esc(name)}"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(name)} — Cardápio Digital"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(image)}"></head><body style="font-family:Arial,sans-serif;background:#f8fafc;color:#101828;text-align:center;padding:48px 20px"><img src="${esc(image)}" alt="" style="width:104px;height:104px;object-fit:contain;border-radius:22px;background:#fff"><h1>${esc(name)}</h1><p>${esc(description)}</p><a href="${target}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:#f97316;color:white;text-decoration:none;font-weight:bold">Abrir cardápio</a><script>setTimeout(function(){location.replace(${JSON.stringify(target)})},900)</script></body></html>`);
  }catch(error){console.error("menu_preview_error",error);return res.status(500).send("Não foi possível abrir o cardápio.");}
}
