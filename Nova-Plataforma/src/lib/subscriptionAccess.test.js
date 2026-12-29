import {test} from "node:test";
import assert from "node:assert/strict";
import {subscriptionAccess,restaurantMayReceiveOrders} from "./subscriptionAccess.js";
const now=Date.parse("2026-11-03T12:00:00Z");
test("plano grátis legado permanece ativo sem prazo de expiração",()=>{
 assert.equal(subscriptionAccess({planId:"trial",status:"trial",trialEndsAt:new Date(now-86400000)},now).allowed,true);
 assert.equal(subscriptionAccess({planId:"trial",status:"active"},now).allowed,true);
});
test("plano grátis bloqueado manualmente não recebe novos pedidos",()=>assert.equal(subscriptionAccess({planId:"trial",status:"canceled"},now).allowed,false));
test("plano pago ativo libera pedidos",()=>assert.equal(subscriptionAccess({planId:"dishy-completo",status:"active"},now).allowed,true));
test("plano aguardando pagamento bloqueia",()=>assert.equal(subscriptionAccess({planId:"dishy-completo",status:"pending_payment"},now).error,"subscription_inactive"));
test("plano cancelado bloqueia",()=>assert.equal(subscriptionAccess({planId:"dishy-completo",status:"canceled"},now).allowed,false));
test("sem registro de assinatura bloqueia",()=>assert.equal(subscriptionAccess(null,now).error,"subscription_unavailable"));
test("consulta usa documento por restaurante",async()=>{
 let id;const fake={collection:c=>{assert.equal(c,"subscriptions");return{doc:rid=>{id=rid;return{get:async()=>({exists:true,data:()=>({planId:"trial",status:"trial",trialEndsAt:new Date(now-1)})})}}}}};
 const permission=await restaurantMayReceiveOrders(fake,"restaurante_a",now);assert.equal(id,"restaurante_a");assert.equal(permission.allowed,true);
});
test("estabelecimento antigo sem assinatura não perde pedidos já operantes",async()=>{
 const db={collection:()=>({doc:()=>({get:async()=>({exists:false})})})};const result=await restaurantMayReceiveOrders(db,"legacy",now);
 assert.equal(result.allowed,true);assert.equal(result.status,"legacy_without_subscription");
});
test("mensalidade InfinitePay ativa só libera enquanto período estiver pago",()=>{
 const active={planId:"Essencial",status:"active",billingMode:"manual_checkout",paidUntil:new Date(now+86400000)};
 assert.equal(subscriptionAccess(active,now).allowed,true);assert.equal(subscriptionAccess({...active,paidUntil:new Date(now-1)},now).error,"subscription_past_due");assert.equal(subscriptionAccess({...active,paidUntil:null},now).allowed,false);
});

test("cobrança por faturamento mantém a conta acessível mesmo após o período anterior",()=>{const active={planId:"pro",status:"active",billingMode:"revenue_monthly",paidUntil:new Date(now-86400000)};assert.equal(subscriptionAccess(active,now).allowed,true);assert.equal(subscriptionAccess({...active,status:"pending_payment"},now).allowed,true)});
test("restrição gratuita bloqueia pedidos somente ao atingir R$ 2.000 no mês",async()=>{const start=new Date(Date.UTC(2026,10,1,3)),end=new Date(Date.UTC(2026,11,1,3));let calls=0;const db={collection:name=>({doc:id=>({get:async()=>({exists:true,data:()=>({planId:"trial",status:"active",billingMode:"revenue_monthly",billingRestriction:{type:"free_tier_cap",capCents:200000,effectiveMonth:"2026-11"}})}),collection:sub=>({where:(field,op,value)=>({where:()=>({get:async()=>{calls++;assert.equal(field,"createdAt");return {docs:[{data:()=>({status:"COMPLETED",paymentMethod:"CASH",totalCents:200000})}]}}})})})})})};const result=await restaurantMayReceiveOrders(db,"restaurante_a",now);assert.equal(result.allowed,false);assert.equal(result.error,"monthly_revenue_limit_reached");assert.equal(calls,1)});
