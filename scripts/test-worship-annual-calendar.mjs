import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAnnualCalendar, parseCalendarYear } from "../lib/worship-annual-calendar.ts";
const services=[
{id:"a",title:"Culto de domingo",starts_at:"2027-01-03T10:00:00Z",group_code:"A",instrumental_group_id:"band1",publication_state:"published",status:"confirmed"},
{id:"b",title:"Culto de terça",starts_at:"2027-06-08T19:30:00Z",group_code:"B",instrumental_group_id:"band2",publication_state:"draft",status:"planned"},
{id:"c",title:"Especial",starts_at:"2027-06-08T23:30:00Z",group_code:"C",instrumental_group_id:null,publication_state:"published",status:"confirmed"},
{id:"d",title:"Cancelado",starts_at:"2027-01-03T17:00:00Z",group_code:"D",instrumental_group_id:"band1",publication_state:"published",status:"cancelled"},
{id:"e",title:"Outro ano",starts_at:"2026-12-31T12:00:00Z",group_code:"A",instrumental_group_id:null,publication_state:"published",status:"confirmed"},
];
const result=buildAnnualCalendar(2027,services);
assert.equal(result.length,12);
assert.equal(result[0].days.length,42);
assert.deepEqual(result[0].days.slice(0,5).map(d=>d?.day??null),[null,null,null,null,null]);
assert.equal(result[0].days[5].day,1);
assert.equal(result[0].days[35].day,31);
assert.deepEqual(result[0].days[7].services.map(s=>s.id),["a"]);
assert.equal(result[1].days.filter(Boolean).length,28);
assert.equal(buildAnnualCalendar(2028,[])[1].days.filter(Boolean).length,29);
assert.equal(result[5].days.find(d=>d?.day===8).services[0].id,"b");
assert.equal(result[5].days.find(d=>d?.day===9).services[0].id,"c");
assert.equal(result[5].days.find(d=>d?.day===9).services[0].time,"00:30");
assert.equal(result.reduce((n,m)=>n+m.days.reduce((a,d)=>a+(d?.services.length??0),0),0),3);
assert.equal(parseCalendarYear("2027",2026),2027);
assert.equal(parseCalendarYear("2027junk",2026),2026);
const page=readFileSync("app/worship/annual-calendar/page.tsx","utf8");
assert.match(page,/if\(!canLead\) redirect/);
assert.match(page,/instrumental_group_id/);
assert.match(page,/worship_instrument_groups/);
assert.match(page,/buildAnnualCalendar/);
assert.match(readFileSync("app/worship/page.tsx","utf8"),/\/worship\/annual-calendar/);
console.log("PASS: annual calendar, leap year, Sunday-first, Lisbon dates, drafts, cancelled and out-of-year exclusions, manager navigation.");
