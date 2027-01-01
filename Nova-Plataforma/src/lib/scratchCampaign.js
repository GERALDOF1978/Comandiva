export function isScratchEligible(order,campaign={}){
 const eligibility=campaign.eligibility||{};
 const pixMinimum=Math.max(0,Number(eligibility.pixSubtotalMinCents)||5000);
 const minimumQuantity=Math.max(1,Number(eligibility.minProductQuantity)||3);
 const subtotal=Number(order.originalSubtotalCents??order.subtotalCents??0);
 const quantity=(order.items||[]).reduce((sum,item)=>sum+Math.max(0,Number(item.qty)||0),0);
 const pixEligible=order.paymentMethod==="PIX"&&order.paymentStatus==="PAID"&&subtotal>=pixMinimum;
 return pixEligible||quantity>=minimumQuantity;
}
export function scratchDiscountCents(subtotalCents,coupon={}){
 const subtotal=Math.max(0,Math.floor(Number(subtotalCents)||0));
 const minimum=Math.max(0,Number(coupon.minimumSubtotalCents??5000));
 if(subtotal<minimum)return 0;
 if(["discount","cashback"].includes(coupon.rewardType))return Math.min(subtotal,Math.max(0,Math.floor(Number(coupon.rewardValueCents)||0)));
 const percent=Math.min(100,Math.max(0,Number(coupon.discountPercent)||0));
 return Math.min(subtotal,Math.floor(subtotal*percent/100));
}
