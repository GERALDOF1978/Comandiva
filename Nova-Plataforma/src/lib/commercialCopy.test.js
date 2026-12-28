import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const main=readFileSync(new URL("../main.jsx",import.meta.url),"utf8");
const gallery=readFileSync(new URL("../DishyGallery.jsx",import.meta.url),"utf8");
const marketing=readFileSync(new URL("../DishyMarketing.jsx",import.meta.url),"utf8");
const galleryCss=readFileSync(new URL("../dishy-gallery.css",import.meta.url),"utf8");

test("public marketing pages do not advertise expired trial periods",()=>{
 const copy=[main,gallery,marketing,galleryCss].join("\n");
 assert.doesNotMatch(copy,/37\s*dias?\s*gr[aá]tis|37\s*days?\s*free|100\s*[- ]day\s*trial/i);
});

test("gallery callout points to the current pricing section",()=>{
 assert.match(gallery,/Plano grátis para estabelecimentos com faturamento bruto mensal de até R\$ 2\.000/);
 assert.match(gallery,/href=\{plansUrl\}>Conhecer os planos/);
});

test("commercial homepage keeps the approved monthly pricing tiers",()=>{
 assert.match(main,/R\$ 59,90/);
 assert.match(main,/R\$ 89,00/);
 assert.match(main,/R\$ 159,00/);
 assert.match(main,/até R\$ 2\.000/);
});
