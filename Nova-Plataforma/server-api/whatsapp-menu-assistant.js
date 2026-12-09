import {createHmac, timingSafeEqual} from "node:crypto";
import {WHATSAPP_ASSISTANT_MODULE} from "../src/lib/planModules.js";
import {subscriptionAccess} from "../src/lib/subscriptionAccess.js";
import {resolveSchedule} from "../src/lib/whatsappSchedule.js";
import {isAcceptingOrders,orderClosedMessage} from "../src/lib/operationalStatus.js";

const quietPeriod = 24 * 60 * 60 * 1000;
const menuCooldown = 60 * 1000;
const isMenuRequest = value => {
 const normalized = typeof value === "string" ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim() : "";
 return /\b(cardapio|menu)\b/.test(normalized) || /\b(quero|gostaria de|vou|posso) (fazer (um )?pedido|pedir)\b/.test(normalized);
};
const webhookOrigin = "https://dishy.com.br";
const luLancheTestEndsAt = Date.parse("2026-11-27T21:30:00Z");

function signature(key, purpose, value) {
 return createHmac("sha256", key).update(purpose + ":" + value).digest("hex");
}

function menuImage(value) {
 if (typeof value !== "string" || value.length > 4096) return null;
 let url;
 try { url = new URL(value); } catch { return null; }
 if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
 const imgbb = url.hostname === "i.ibb.co" || url.hostname === "i.ibb.co.com";
 const firebase = url.hostname === "firebasestorage.googleapis.com"
  && url.pathname.startsWith("/v0/b/saas-delivery-551a4.firebasestorage.app/o/")
  && url.searchParams.get("alt") === "media";
 if (!imgbb && !firebase) return null;
 const extension = /\.(png|jpe?g|webp)$/i.exec(url.pathname)?.[1]?.toLowerCase();
 if (!extension) return null;
 const format = extension === "jpg" ? "jpeg" : extension;
 return {media:url.href, mimetype:"image/" + format, fileName:"cardapio." + extension};
}

// Download only previously allowlisted public image URLs; never forward credentials or follow redirects.
async function bannerBase64(image) {
 const maxBytes = 4 * 1024 * 1024;
 const response = await fetch(image.media, {redirect:"error", signal:AbortSignal.timeout(6000)});
 if (!response.ok || !response.body) throw Error("banner_download_failed");
 if (Number(response.headers.get("content-length")) > maxBytes) { await response.body.cancel(); throw Error("banner_too_large"); }
 const reader = response.body.getReader();
 const chunks = [];
 let total = 0;
 try {
  for (;;) {
   const {done,value} = await reader.read();
   if (done) break;
   total += value.byteLength;
   if (total > maxBytes) { await reader.cancel(); throw Error("banner_too_large"); }
   chunks.push(Buffer.from(value));
  }
 } finally { reader.releaseLock(); }
 const data = Buffer.concat(chunks,total);
 let mimetype, extension;
 if (data.length > 3 && data[0] === 255 && data[1] === 216 && data[2] === 255) { mimetype="image/jpeg"; extension="jpg"; }
 else if (data.length > 8 && data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) { mimetype="image/png"; extension="png"; }
 else if (data.length > 12 && data.toString("ascii",0,4)==="RIFF" && data.toString("ascii",8,12)==="WEBP") { mimetype="image/webp"; extension="webp"; }
 else throw Error("banner_invalid_image");
 return {media:data.toString("base64"),mimetype,filename:"cardapio."+extension};
}

export async function sendMenuLink({request, instance, number, menu, link, textFirst = false, scheduleContext = null}) {
 const route = encodeURIComponent(instance);
 const title = String(menu.name || "").trim().slice(0, 80);
 const caption = "Olá! 👋 Aqui está o cardápio" + (title ? " de " + title : " digital") + ":\n" + link;
 const image = textFirst ? (menuImage(scheduleContext?.bannerUrl) || menuImage(menu.coverUrl) || menuImage(menu.bannerUrl) || menuImage(menu.logoUrl)) : (menuImage(menu.bannerUrl) || menuImage(menu.logoUrl));
 if (textFirst) {
  const open=isAcceptingOrders(menu);
  const greeting="Olá! 👋 Seja bem-vindo" + (title ? " ao " + title : "") + "!";
  const notice=open?"":"\n\n🕒 "+orderClosedMessage(menu);
  const text=(scheduleContext?scheduleContext.message:greeting)+notice+"\n\n📲 "+(open&&!scheduleContext?"Confira nosso cardápio digital e faça seu pedido:":"Confira nosso cardápio digital:")+"\n"+link;
  const result = await request("POST", "/message/sendText/" + route, {number, text});
  console.info("dishy_assistant_text", result.status);
  if (result.ok && !image) console.warn("dishy_assistant_banner_unavailable", menu.coverUrl ? "unsupported_cover" : "missing_supported_image");
  if (result.ok && image) {
   try {
    const attachment = await bannerBase64(image);
    const banner = await request("POST", "/message/sendMedia/" + route, {number, mediatype:"image", caption:title || "Cardápio digital", delay:1200, ...attachment});
    console.info("dishy_assistant_banner", banner.status);
    if (!banner.ok) console.warn("dishy_assistant_banner_failed", banner.status);
   } catch (error) { console.warn("dishy_assistant_banner_failed", error?.name || "error"); }
  }
  return result;
 }
 if (image) {
  const result = await request("POST", "/message/sendMedia/" + route, {number, mediatype:"image", caption, ...image});
  if (result.ok || ![400, 404, 415, 422].includes(result.status)) return result;
 }
 return request("POST", "/message/sendText/" + route, {number, text:caption});
}

export async function assistantEntitlement(db, restaurantId) {
 const subscription = (await db.collection("subscriptions").doc(restaurantId).get()).data();
 if (!subscriptionAccess(subscription).allowed) return false;
 const plan = (await db.collection("plans").doc(subscription.planId).get()).data();
 return Boolean(plan && plan.active !== false && Array.isArray(plan.modules) && plan.modules.includes(WHATSAPP_ASSISTANT_MODULE));
}

export async function configureAssistant({db, base, restaurant, instance, enabled, config, request}) {
 const path = encodeURIComponent(instance);
 const url = new URL("/api/whatsapp-connection", webhookOrigin);
 url.searchParams.set("assistantRestaurant", base.id);
 url.searchParams.set("signature", signature(config.apiKey, "webhook", base.id + ":" + instance));
 if (!enabled) {
  await base.update({whatsappMenuAssistantEnabled: false});
  if (restaurant.whatsappInstance !== instance) return {};
  const webhook = await request("GET", "/webhook/find/" + path);
  const current = webhook.data?.webhook || webhook.data;
  if (webhook.ok && current?.url === url.href && current.enabled) {
   await request("POST", "/webhook/set/" + path, {webhook:{
    enabled:false, url:url.href, byEvents:false, base64:false, events:["MESSAGES_UPSERT"]
   }});
  }
  return {};
 }
 if (restaurant.status !== "active" || !await assistantEntitlement(db, base.id)) return {error:"assistant_plan_required", status:403};
 if (restaurant.whatsappInstance !== instance) return {error:"assistant_whatsapp_required", status:409};
 const connection = await request("GET", "/instance/connectionState/" + path);
 if (!connection.ok || (connection.data?.instance?.state ?? connection.data?.state) !== "open") return {error:"assistant_whatsapp_required", status:409};

 const webhook = await request("GET", "/webhook/find/" + path);
 if (!webhook.ok && webhook.status !== 404) return {error:"assistant_webhook_unavailable", status:502};
 const existing = webhook.data?.webhook || webhook.data;
 if (existing?.url && existing.url !== url.href) return {error:"assistant_existing_webhook", status:409};
 const events = Array.isArray(existing?.events) ? existing.events.map(event => String(event).toUpperCase().replace(/\./g, "_")) : [];
 if (!existing?.enabled || !events.includes("MESSAGES_UPSERT") || existing.byEvents === true || existing.webhookByEvents === true) {
  const result = await request("POST", "/webhook/set/" + path, {webhook:{
   enabled:true, url:url.href, byEvents:false, base64:false, events:["MESSAGES_UPSERT"]
  }});
  if (!result.ok) return {error:"assistant_webhook_unavailable", status:502};
 }
 await base.update({whatsappMenuAssistantEnabled: true});
 return {};
}

export async function handleAssistantEvent({db, restaurantId, token, payload, config, request, res}) {
 const instance = typeof payload?.instance === "string" ? payload.instance : "";
 if (!/^[a-zA-Z0-9_-]{1,80}$/.test(instance) || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).end();
 const expected = signature(config.apiKey, "webhook", restaurantId + ":" + instance);
 if (!timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return res.status(401).end();
 if (String(payload.event).toUpperCase().replace(/\./g,"_") !== "MESSAGES_UPSERT") return res.status(204).end();

 const data = payload.data;
 const key = data?.key;
 const number = /^([1-9]\d{7,14})@s\.whatsapp\.net$/.exec(key?.remoteJid)?.[1]
  || (/^\d+@lid$/.test(key?.remoteJid) ? /^([1-9]\d{7,14})@s\.whatsapp\.net$/.exec(key?.remoteJidAlt)?.[1] : null);
 const now = Date.now();
 const time = Number(data?.messageTimestamp) * 1000;
 const messageText = data?.message?.conversation ?? data?.message?.extendedTextMessage?.text;
 const testCommand = key?.fromMe === true && now < luLancheTestEndsAt &&
  typeof messageText === "string" && messageText.trim().toLowerCase() === "teste cardápio dishy";
 if (!number || (!testCommand && key?.fromMe !== false) || !data?.message || !Number.isFinite(time) || time < now - 5 * 60 * 1000 || time > now + 60 * 1000) return res.status(204).end();

 const base = db.collection("restaurants").doc(restaurantId);
 const restaurant = (await base.get()).data();
 if (!restaurant?.whatsappMenuAssistantEnabled || restaurant.status !== "active" || restaurant.whatsappInstance !== instance
   || !/^[a-z0-9-]{1,90}$/.test(restaurant.slug) || !await assistantEntitlement(db, restaurantId)) return res.status(204).end();
 // O bloqueio é aplicado no servidor, antes de qualquer envio automático do link ou banner.
 if (restaurant.whatsappMenuAssistantRestrictNumbers === true) {
  const allowed = Array.isArray(restaurant.whatsappMenuAssistantAllowedNumbers)
   ? restaurant.whatsappMenuAssistantAllowedNumbers : [];
  if (!allowed.includes(number)) return res.status(204).end();
 }
 const menu = (await base.collection("settings").doc("public").get()).data();
 if (menu?.published !== true) return res.status(204).end();

 const link = new URL("/", webhookOrigin);
 link.searchParams.set("loja", restaurant.slug);
 if (testCommand) {
  if (restaurant.slug !== "lu-lanche" || restaurant.whatsappPairingPhone !== number) return res.status(204).end();
  const testResult = await sendMenuLink({request, instance, number, menu, link:link.href});
  console.info("dishy_assistant_self_test", testResult.status);
  return res.status(testResult.ok ? 204 : 502).end();
 }

 const scheduleContext = resolveSchedule(restaurant.whatsappAssistantSchedule,new Date(now));
 const explicitMenuRequest = isMenuRequest(messageText);
 console.info("dishy_assistant_received", explicitMenuRequest ? "menu_request" : "other_message");
 const contact = base.collection("whatsappAssistantContacts").doc(signature(config.apiKey, "contact", restaurantId + ":" + number));
 // Reserve the delivery atomically; a failed send must not consume the quiet period.
 const attempt = now;
 const reply = await db.runTransaction(async tx => {
  const previous = (await tx.get(contact)).data() || {};
  const last = previous.lastMessageAt ?? 0;
  if (time < last || (time === last && !previous.deliveryPending)) return false;
  const shouldReply = previous.deliveryPending === true || time - last >= quietPeriod || explicitMenuRequest || Boolean(scheduleContext && previous.lastScheduleKey!==scheduleContext.key);
  if (Number(previous.lastMenuAttemptAt || 0) > now - menuCooldown) {
   if (time > last) tx.set(contact, {lastMessageAt:time}, {merge:true});
   return false;
  }
  if (previous.deliveryPending === true && Number(previous.attemptAt || 0) > now - 60000) {
   if (time > last) tx.set(contact, {lastMessageAt:time}, {merge:true});
   return false;
  }
  tx.set(contact, {lastMessageAt:Math.max(time,last), deliveryPending:shouldReply, attemptAt:shouldReply ? attempt : 0, ...(shouldReply ? {lastMenuAttemptAt:attempt} : {})}, {merge:true});
  return shouldReply;
 });
 if (!reply) {
  console.info("dishy_assistant_skipped", "cooldown_or_duplicate");
  return res.status(204).end();
 }
 let delivered = false;
 try {
  const result = await sendMenuLink({request, instance, number, menu, link:link.href, textFirst:true,scheduleContext});
  delivered = result.ok;
  if (!delivered) console.warn("dishy_assistant_send_failed", result.status);
 } catch (error) {
  console.warn("dishy_assistant_send_failed", error?.name || "error");
 }
 await db.runTransaction(async tx => {
  const current = (await tx.get(contact)).data();
  if (current?.attemptAt !== attempt) return;
  tx.set(contact, {deliveryPending:!delivered, attemptAt:0,...(delivered&&scheduleContext?{lastScheduleKey:scheduleContext.key}:{})}, {merge:true});
 });
 return res.status(delivered ? 204 : 502).end();
}
