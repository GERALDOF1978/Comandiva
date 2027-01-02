import {createHash} from "node:crypto";
import {cert,getApps,initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";

function adminApp(){
  if(getApps().length)return getApps()[0];
  const projectId=process.env.FIREBASE_PROJECT_ID,clientEmail=process.env.FIREBASE_CLIENT_EMAIL,privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,String.fromCharCode(10));
  if(!projectId||!clientEmail||!privateKey)throw new Error("Firebase Admin não configurado");
  return initializeApp({credential:cert({projectId,clientEmail,privateKey})});
}
export default async function handler(req,res){
  if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
  try{
    adminApp();
    const authorization=req.headers.authorization||"";
    if(!authorization.startsWith("Bearer "))return res.status(401).json({error:"unauthorized"});
    const user=await getAuth().verifyIdToken(authorization.slice(7),true);
    const {restaurantId}=req.body||{};
    if(typeof restaurantId!=="string"||!/^[A-Za-z0-9_-]{5,128}$/.test(restaurantId))return res.status(400).json({error:"invalid_restaurant"});
    const member=await getFirestore().doc(`restaurants/${restaurantId}/members/${user.uid}`).get();
    if(!member.exists||member.data().active!==true||!["owner","manager"].includes(member.data().role))return res.status(403).json({error:"forbidden"});
    const raw=process.env.CLOUDINARY_URL||"";
    const match=raw.match(/^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)$/);
    if(!match)return res.status(503).json({error:"cloudinary_not_configured"});
    const [,apiKey,apiSecret,cloudName]=match;
    const timestamp=Math.floor(Date.now()/1000);
    const folder="dishy/banners";
    const params=`folder=${folder}&timestamp=${timestamp}`;
    const signature=createHash("sha1").update(params+apiSecret).digest("hex");
    return res.status(200).json({apiKey,cloudName,timestamp,folder,signature});
  }catch(error){
    console.error("sign-cloudinary-upload",error);
    return res.status(500).json({error:"upload_signing_failed"});
  }
}
