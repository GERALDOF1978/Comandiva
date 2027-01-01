import test from "node:test";
import assert from "node:assert/strict";
import {isScratchEligible,scratchDiscountCents} from "./scratchCampaign.js";

test("Pix pago com subtotal de R$ 50 ou mais gera elegibilidade",()=>{
 assert.equal(isScratchEligible({paymentMethod:"PIX",paymentStatus:"PAID",subtotalCents:5000,items:[{qty:1}]}),true);
});
test("Pix abaixo de R$ 50 não atende a primeira condição",()=>{
 assert.equal(isScratchEligible({paymentMethod:"PIX",paymentStatus:"PAID",subtotalCents:4999,items:[{qty:1}]}),false);
});
test("três unidades de produtos atendem a segunda condição",()=>{
 assert.equal(isScratchEligible({paymentMethod:"CASH",paymentStatus:"PENDING",subtotalCents:2000,items:[{qty:2},{qty:1}]}),true);
});
test("duas unidades não atendem a segunda condição",()=>{
 assert.equal(isScratchEligible({paymentMethod:"CASH",paymentStatus:"PENDING",subtotalCents:2000,items:[{qty:2}]}),false);
});
test("cupom concede 10% sobre subtotal elegível",()=>{
 assert.equal(scratchDiscountCents(10000,{discountPercent:10,minimumSubtotalCents:5000}),1000);
});
test("cupom não aplica abaixo da compra mínima",()=>{
 assert.equal(scratchDiscountCents(4999,{discountPercent:10,minimumSubtotalCents:5000}),0);
});
