import {test} from "node:test";
import assert from "node:assert/strict";
import {isAcceptingOrders} from "./operationalStatus.js";
test("legacy restaurants accept new orders by default",()=>assert.equal(isAcceptingOrders({published:true}),true));
test("explicitly closed restaurant does not accept new orders",()=>assert.equal(isAcceptingOrders({acceptingOrders:false}),false));
test("explicitly opened restaurant accepts new orders",()=>assert.equal(isAcceptingOrders({acceptingOrders:true}),true));

import {orderAvailability,orderClosedMessage,validateOrderSchedule} from "./operationalStatus.js";
const demoSchedule={enabled:true,timeZone:"America/Sao_Paulo",periods:[
 {name:"Pastelaria",days:[3,4,5,6,0],start:"08:00",end:"17:30"},
 {name:"Lanches",days:[3,4,5,6,0],start:"19:00",end:"00:00"}
]};
test("accepts daytime and evening shifts independently",()=>{
 assert.equal(isAcceptingOrders({orderSchedule:demoSchedule},new Date("2026-12-02T12:00:00Z")),true);
 assert.equal(isAcceptingOrders({orderSchedule:demoSchedule},new Date("2026-12-02T22:00:00Z")),true);
});
test("closes between shifts and announces the next named shift",()=>{
 const status=orderAvailability({orderSchedule:demoSchedule},new Date("2026-12-02T21:00:00Z"));
 assert.equal(status.open,false);
 assert.equal(status.next.time,"19:00");
 assert.equal(status.next.name,"Lanches");
 assert.match(orderClosedMessage({orderSchedule:demoSchedule},new Date("2026-12-02T21:00:00Z")),/Lanches/);
});
test("overnight shift closes at midnight and resumes at the next scheduled opening",()=>{
 assert.equal(isAcceptingOrders({orderSchedule:demoSchedule},new Date("2026-12-03T02:59:00Z")),true);
 assert.equal(isAcceptingOrders({orderSchedule:demoSchedule},new Date("2026-12-03T03:00:00Z")),false);
});
test("manual pause overrides an enabled schedule",()=>{
 assert.equal(isAcceptingOrders({acceptingOrders:false,orderSchedule:demoSchedule},new Date("2026-12-02T22:00:00Z")),false);
});
test("rejects overlapping shifts on the same weekday",()=>{
 assert.throws(()=>validateOrderSchedule({enabled:true,timeZone:"America/Sao_Paulo",periods:[
  {days:[3],start:"08:00",end:"12:00"},{days:[3],start:"11:00",end:"14:00"}
 ]}),/overlapping_periods/);
});
