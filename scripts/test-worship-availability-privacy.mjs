import assert from "node:assert/strict";
import {readFileSync as file} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

const items=[{id:"s1",title:"Culto de teste",starts_at:"2035-02-11T10:00:00Z",publication_state:"published",group_code:"C"}];
const assn=[{id:"task",schedule_id:"s1",membership_id:"member",role:"ministro",worship_assignment_responses:[]}];
let mockRole,allow=false,reads=[];
const wrap=(tag)=>({children,...props})=>React.createElement(tag,props,children);
function query(table){
  const filters={}; let columns="";
  const result=()=>{
    reads.push({table,columns,filters:{...filters}});
    switch(table){
      case "networks":return {data:{id:"network"}};
      case "network_memberships":return {data:{id:"member",role:mockRole==="leader"?"leader":"member",status:"active"}};
      case "worship_schedules":return {data:items};
      case "worship_schedule_members":return {data:assn};
      case "worship_member_unavailability":return {data:filters.membership_id?[]:[{id:"x",membership_id:"other",starts_on:"2035-01-02",ends_on:"2035-01-04"}]};
      default:return {data:[]};
    }
  };
  const chain={
    select(x){columns=x;return chain},
    eq(k,v){filters[k]=v;return chain},
    gte(){return chain},in(){return chain},order(){return chain},limit(){return chain},
    single(){return chain},maybeSingle(){return chain},
    then(ok,err){return Promise.resolve(result()).then(ok,err)},
  };
  return chain;
}
const ctx=()=>({isAdmin:mockRole==="admin",email:"tester@example.invalid",userId:"user",supabase:{
  from:query,
  async rpc(name){
    if(name==="can_review_worship_availability")return {data:allow,error:null};
    if(name==="my_worship_backups") return {data:[
      {backup_name:"Backup Único",backup_group:"B",ready:false,role:"ministro",priority:1},
      {backup_name:"Backup Único",backup_group:"B",ready:false,role:"backing_vocal",priority:2},
      {backup_name:"Backup Ativo",backup_group:"D",ready:true,role:"ministro",priority:3},
      {backup_name:"Backup Ativo",backup_group:"D",ready:true,role:"backing_vocal",priority:3},
    ]};
    if(name==="worship_member_directory")return {data:[{membership_id:"other",display_name:"Outro integrante"}]};
    return {data:[]};
  }
}});
const load=(path,imports)=>{
  const src=file(path,"utf8");
  const {outputText,diagnostics}=ts.transpileModule(src,{fileName:path,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
  assert.equal(diagnostics.length,0);
  const cjs={exports:{}};
  vm.runInNewContext(outputText,{exports:cjs.exports,module:cjs,require:n=>imports[n]??(()=>{throw Error("unexpected import "+n)})()});
  return cjs.exports;
};
const {canReviewWorshipAvailability}=load("lib/worship-availability-access.ts",{});
const action=()=>{};
const {default:Page}=load("app/worship/page.tsx",{
  "@/lib/worship-member-backups":load("lib/worship-member-backups.ts",{}),
  "react/jsx-runtime":await import("react/jsx-runtime"),
  "@/lib/worship-roles":{worshipRoleLabel:(role)=>role},
  "next/link":wrap("a"),"@/components/app-shell":{AppShell:({children})=>React.createElement("main",null,children)},
  "@/components/submit-button":{SubmitButton:({children})=>React.createElement("button",null,children)},
  "@/lib/auth":{getAccessContext:async()=>ctx()},
  "@/lib/worship-availability-access":{canReviewWorshipAvailability},
  "@/lib/worship-schedule":{formatWorshipDateTime:x=>x,worshipDateKey:x=>String(x).slice(0,10),worshipResponseStatus:x=>x??"pending",worshipSongResources:()=>[]},
  "./actions":{acceptWorshipInvite:action,createWorshipUnavailability:action,deleteWorshipUnavailability:action,requestWorshipAccess:action,respondToWorshipAssignment:action},
});
const render=async(role,permission,view)=>{
  reads=[];mockRole=role;allow=permission;
  return renderToStaticMarkup(await Page({searchParams:Promise.resolve({view})}));
};
let html=await render("admin",true);
assert.match(html,/Ver disponibilidade/);
assert.match(html,/Outro integrante/);
assert.ok(reads.some(r=>r.table==="worship_member_unavailability"&&!r.filters.membership_id));
for(const [role,permission] of [["leader",true],["admin",false]]){
  html=await render(role,permission);
  assert.doesNotMatch(html,/Ver disponibilidade|Outro integrante/);
  assert.ok(!reads.some(r=>r.table==="worship_member_unavailability"));
  assert.ok(!reads.some(r=>r.table==="worship_schedule_members"&&r.columns.includes("responses")));
}
for(const [role,view] of [["member",undefined],["admin","mine"]]){
  html=await render(role,true,view);
  assert.match(html,/Confirmar presença/);
  const backups=html.match(/<section id="my-backups"[\s\S]*?<\/section>/)?.[0]??"";
  assert.equal((backups.match(/Backup Único/g)??[]).length,1);
  assert.equal((backups.match(/Backup Ativo/g)??[]).length,1);
  assert.equal((backups.match(/Conta por ativar/g)??[]).length,1);
  assert.match(backups,/ministro · 1\.ª prioridade/);
  assert.match(backups,/backing_vocal · 2\.ª prioridade/);
  assert.match(backups,/ministro \/ backing_vocal · Grupo D · 3\.ª prioridade/);
  assert.match(html,/Não posso servir/);
  assert.doesNotMatch(html,/Ver disponibilidade|Outro integrante/);
  assert.ok(reads.some(r=>r.table==="worship_member_unavailability"&&r.filters.membership_id==="member"));
}
const migration=file("supabase/migrations/20261214001500_worship_availability_owner_only.sql","utf8");
assert.match(migration,/can_review_worship_availability\(\)/);
assert.doesNotMatch(migration,/has_network_role/);
console.log("PASS: view rendering and scoped reads for owner, another admin, leader and member; member response buttons retained.");
