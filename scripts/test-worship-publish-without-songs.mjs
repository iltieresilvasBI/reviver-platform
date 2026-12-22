import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync("app/worship/actions.ts","utf8");
const review=readFileSync("app/worship/schedules/new/page.tsx","utf8");
const declaration=source.slice(source.indexOf("export async function updateWorshipPublication("),source.indexOf("export async function setWorshipPublicRepertoire(")).replace("export async function","async function").replace("formData:FormData","formData");
assert.ok(declaration.startsWith("async function updateWorshipPublication"));

async function scenario({linked=0,planned=0,readError=false,writeError=false,wantError=false}){
  const reads=[],writes=[],revalidations=[];
  const supabase={from(table){
    let updating=false, patch, selected;
    const chain={select(columns){selected=columns;return chain},eq(k,v){
      assert.ok(["schedule_id","id"].includes(k));assert.equal(v,"test-schedule");return chain;
    },update(value){updating=true;patch=value;return chain},maybeSingle(){return chain},then(fn,err){
      if(updating){assert.equal(table,"worship_schedules");writes.push(patch);return Promise.resolve(writeError?{data:null,error:{message:"denied"}}:{data:{id:"test-schedule"},error:null}).then(fn,err);}
      reads.push(table);
      assert.ok(["worship_schedule_members","worship_schedule_pending_people"].includes(table),"No song query in schedule publication");
      return Promise.resolve({count:table==="worship_schedule_members"?linked:planned,error:readError?{message:"failed"}:null}).then(fn,err);
    }};
    return chain;
  }};
  const redirect=(url)=>{throw new Error(decodeURIComponent(url));};
  const action=new Function("createClient","redirect","revalidatePath", declaration+"\nreturn updateWorshipPublication;")(async()=>supabase,redirect,x=>revalidations.push(x));
  const form=new FormData();form.set("publicationAction","publish");form.set("scheduleId","test-schedule");
  if(wantError)await assert.rejects(action(form));else await action(form);
  assert.deepEqual(reads,["worship_schedule_members","worship_schedule_pending_people"]);
  if(wantError&&!writeError)assert.equal(writes.length,0);
  else{
    assert.equal(writes.length,1);const value=writes[0];
    assert.equal(value.publication_state,"published");assert.equal(value.approved_at,value.published_at);assert.equal(value.updated_at,value.published_at);
    assert.deepEqual(Object.keys(value).sort(),["approved_at","publication_state","published_at","updated_at"]);
  }
  assert.deepEqual(revalidations,wantError?[]:["/worship"]);
}
await scenario({linked:1});
await scenario({planned:1});
await scenario({wantError:true});
await scenario({linked:1,readError:true,wantError:true});
await scenario({linked:1,writeError:true,wantError:true});
assert.ok(review.includes('disabled={participantCount===0}'));
assert.ok(!review.includes('disabled={participantCount===0||songCount===0}'));
assert.ok(review.includes('O repertório poderá ser definido depois.'));
assert.ok(review.includes('publication_state==="published"&&<form action={sendScheduleWhatsApp}'));
console.log("PASS: publication with linked or pending participants and no songs; empty/error cases blocked, notifications and public repertoire unchanged.");
