import assert from "node:assert/strict";
import {readFileSync as file} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
const wrap=tag=>({children,...props})=>React.createElement(tag,props,children);
let owner=true,accesses=[],scenario="future";
const service={id:"svc",title:"Culto de teste",starts_at:"2035-02-11T10:00:00Z",publication_state:"published",group_code:"C",instrumental_group_id:"band",status:"planned"};
const old={...service,starts_at:new Date(Date.now()-86400000).toISOString(),status:"completed"};
const seats=[
 {id:"min",membership_id:"m1",role:"ministro",attendance_status:"assigned",worship_assignment_responses:[{response_status:"confirmed"}]},
 {id:"vo",membership_id:"m2",role:"cantor_principal",attendance_status:"completed",worship_assignment_responses:[{response_status:"confirmed"}]},
 {id:"back",membership_id:"m3",role:"backing_vocal",attendance_status:"assigned",worship_assignment_responses:[{response_status:"declined"}]},
];
function query(table){
  const flags={};
  const get=()=>{
    accesses.push(table);
    switch(table){
      case "worship_schedules":return {data:scenario==="empty"?[]:scenario==="past"?(flags.past?[old]:[]):flags.past?[]:[service]};
      case "worship_backup_roster":return {data:[...seats.map((s,i)=>({membership_id:s.membership_id,display_name:"Voz "+i})),{membership_id:"m4",display_name:"Reserva"}]};
      case "worship_vocal_groups":return {data:{code:"C",name:"Grupo Vocal C"}};
      case "worship_instrument_groups":return {data:{id:"band",name:"B-4"}};
      case "worship_schedule_members":return {data:[...seats,{id:"drum",membership_id:"m5",role:"bateria",attendance_status:"assigned"}]};
      case "worship_schedule_pending_people":return {data:[{person_id:"p6",role:"teclado",ministry_people:{full_name:"Pianista de teste"}}]};
      case "worship_substitution_requests":return {data:scenario==="pending"?[{assignment_id:"back",status:"requested"}]:[]};
      default:return {data:[]};
    }
  };
  const chain={
    select(){return chain},eq(){return chain},neq(){return chain},gte(){return chain},
    lte(k){if(k==="starts_at")flags.past=true;return chain},gt(){return chain},not(){return chain},
    in(){return chain},order(){return chain},limit(){return chain}, maybeSingle(){return chain},
    then(ok,err){return Promise.resolve(get()).then(ok,err)},
  };
  return chain;
}
const preview=new Date(Date.now()-31*86400000).toISOString();
const {outputText,diagnostics}=ts.transpileModule(file("app/worship/management/page.tsx","utf8"),{
  fileName:"page.tsx",reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
});
assert.equal(diagnostics.length,0);
const cjs={exports:{}};
const imports={
  "next/link":wrap("a"),"next/navigation":{redirect:p=>{throw new Error("REDIRECT "+p)}},
  "react/jsx-runtime":await import("react/jsx-runtime"),
  "@/components/app-shell":{AppShell:({children})=>React.createElement("main",null,children)},
  "@/components/submit-button":{SubmitButton:({children})=>React.createElement("button",null,children)},
  "@/lib/auth":{getAccessContext:async()=>({email:"fixture@example.invalid",supabase:{from:query,rpc:async()=>({data:[{membership_id:"m4",display_name:"Reserva",group_code:"A",source:"backup",last_sang:preview}]})}})},
  "@/lib/worship-availability-access":{canReviewWorshipAvailability:async()=>owner},
  "@/lib/worship-roles":{vocalRoles:["ministro","cantor_principal","backing_vocal"]},
  "@/lib/worship-schedule":{formatWorshipDateTime:x=>x,worshipDateKey:x=>new Date(x).toISOString().slice(0,10)},
  "./actions":{inviteManagementBackup:()=>{},recordManagementPresence:()=>{}},"./panel.module.css":{},
};
vm.runInNewContext(outputText,{exports:cjs.exports,module:cjs,URLSearchParams,require:n=>imports[n]??(()=>{throw Error("unexpected import "+n)})()});
const Page=cjs.exports.default;
const render=async()=>renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));
let html=await render();
assert.match(html,/Panorama da escala/);
assert.match(html,/Grupo Vocal C/);
assert.match(html,/B-4/);
assert.match(html,/Pianista de teste/);
assert.match(html,/Piano/);
assert.match(html,/Bateria/);
assert.match(html,/2 de 3 vozes confirmadas/);
assert.match(html,/Vaga sem titular/);
assert.match(html,/Em aberto|Vaga em aberto/);
assert.match(html,/31 dias sem cantar · prioridade/);
assert.match(html,/Convidar no Portal/);
assert.doesNotMatch(html,/Marcar que cantou/);
scenario="pending";html=await render();
assert.match(html,/Aguardando substituto/);
assert.doesNotMatch(html,/Convidar no Portal/);
scenario="past";html=await render();
assert.match(html,/Marcar que cantou/);
assert.match(html,/Desfazer presença/);
assert.doesNotMatch(html,/Convidar no Portal/);
scenario="empty";html=await render();
assert.match(html,/Nenhum culto para exibir/);
owner=false;accesses=[];
await assert.rejects(render,/REDIRECT \/worship/);
assert.equal(accesses.length,0);
console.log("PASS: actual panel rendering; open and pending vacancies, priority, attendance, empty state and owner-only access.");
