import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import ts from "typescript";

const source=(p)=>readFileSync(p,"utf8");
const wizard=source("app/worship/schedules/new/page.tsx");
const home=source("app/worship/page.tsx");
const swaps=source("app/worship/substitutions/page.tsx");
const swapActions=source("app/worship/substitutions/actions.ts");
const backupMigration=source("supabase/migrations/"+readdirSync("supabase/migrations").find(filename=>filename.endsWith("_worship_scoped_backup_requests.sql")));
const calendar=source("app/worship/calendar/route.ts");
const share=source("app/worship/share/page.tsx");
const webhook=source("app/api/integrations/whatsapp/webhook/route.ts");
const actions=source("app/worship/actions.ts");
const send=source("lib/whatsapp.ts");
const assertHas=(text,part,label)=>assert.ok(text.includes(part),label);

const requiredSteps=["details","participants","songs","run-sheet","review"];
for(const step of requiredSteps)assertHas(wizard,'["'+step+'"',step+" present in guided wizard");
assertHas(wizard,'step==="review"',"Review is a separate step");
assertHas(wizard,'step==="run-sheet"',"Run sheet is a separate step");
assertHas(wizard,'publicationAction" value="approve"',"Approve is explicit");
assertHas(wizard,'publicationAction" value="publish"',"Publish is explicit");
assertHas(wizard,'disabled={participantCount===0||songCount===0}',"Cannot publish empty participant or song set via wizard");
assertHas(actions,'if(!participantCount||!songCount)',"Server rejects incomplete publication even if UI is bypassed");
assertHas(actions,'if(error||!updated)',"Server checks update permissions and existence");
assertHas(wizard,'publication_state==="published"&&<form action={sendScheduleWhatsApp}',"Meta sends are gated on publication");
assertHas(wizard,'!whatsappIntegration.configured',"Meta disabled until configured");
assertHas(home,'.eq("publication_state", "published")',"Member query excludes drafts");
assertHas(home,'.eq("worship_schedule_members.membership_id", memberId)',"Member query filters by the participant before the limit");
assertHas(home,'.gte("starts_at", now.toISOString()).in("status", ["planned", "confirmed"])',"Agenda excludes past, cancelled and completed services before the limit");
assertHas(home,'href={"/worship/calendar?schedule="+encodeURIComponent(schedule.id)}',"Member can export individual calendar");
assertHas(home,'não atualizam automaticamente',"Calendar import is clearly described as non-synchronising");
assertHas(home,'Tom de referência {referenceKey}',"Song reference key is separate");
assertHas(home,'Tom neste culto {selectedKey}',"Service-specific song key is separate");
assertHas(home,'Panorama de escalas por função',"Leader has cross-service date-by-role panorama");
assertHas(home,'roleOptions.map(([id])=>{',"Leader matrix evaluates each role");
assertHas(home,'Sem atribuição',"Unassigned roles do not imply vacancies");
assertHas(home,'worshipResponseStatus(responseByAssignment.get(member.id)?.response_status)',"Leader matrix shows role-level responses");
assertHas(home,'myRoles.map(assignment =>',"Members can respond for each role");
assertHas(wizard,'.lte("starts_on", date).gte("ends_on", date)',"Participant conflicts include the first and last days of a blackout period");
assertHas(share,'officialPublished&&<CopyTextButton text={groupShareMessage}',"Sharing the group summary is gated on publication");
assertHas(share,'Presença <span',"Presence is shown separately from WhatsApp delivery");
assertHas(calendar,'if(selectedScheduleId&&!scheduleIds.includes(selectedScheduleId))',"Calendar enforces assignment ownership");
assertHas(calendar,'.eq("publication_state","published")',"Calendar excludes drafts");
assertHas(calendar,'selectedScheduleId?r.schedule_id===selectedScheduleId',"Single-schedule export only includes linked rehearsal");
assertHas(swaps,'.eq("publication_state","published")',"Substitution UI excludes drafts");
assertHas(backupMigration,"s.publication_state='published'","Substitution RPC rejects drafts");
assertHas(backupMigration,"s.status in ('planned','confirmed')","Substitution RPC rejects cancelled services");
assertHas(backupMigration,"s.starts_at>now()","Substitution RPC rejects past services");
assertHas(swapActions,'rpc("create_worship_backup_request"',"Substitution action delegates eligibility to the database");
assertHas(webhook,'alreadyProcessed?.processing_status==="processed"',"Duplicate Meta events are ignored when already processed");
assertHas(webhook,'verifyWhatsAppWebhookSignature',"Webhook authenticates Meta signature");
assertHas(send,'Boolean(pref?.communication_opt_in)',"Outbound sends require explicit individual opt-in");
assertHas(send,'dedupe_key:"schedule_published:"',"Outbound schedule messages are deduplicated");
assertHas(send,'dedupe_key:"substitution_request:"',"Outbound backup messages are deduplicated");

const {outputText}=ts.transpileModule(source("lib/worship-schedule.ts"),{
  compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
});
const resourceCode=ts.transpileModule(readFileSync("lib/worship-song-resources.ts","utf8"),{
  compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},
}).outputText;
const resourcesUrl="data:text/javascript;base64,"+Buffer.from(resourceCode).toString("base64");
const {worshipDateKey,worshipResponseStatus,worshipSongResources}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputText.replace("@/lib/worship-song-resources",resourcesUrl)).toString("base64")
);

assert.equal(worshipDateKey("2026-07-12T23:30:00Z"),"2026-07-13","Lisbon summer time crosses midnight");
assert.equal(worshipDateKey("2026-12-12T23:30:00Z"),"2026-12-12","Lisbon winter time stays on the same day");
assert.deepEqual(
  [undefined,"confirmed","declined"].map(worshipResponseStatus),
  ["pending","confirmed","declined"]
);
assert.deepEqual(worshipSongResources(undefined),[]);
assert.deepEqual(worshipSongResources({
  chord_url:"https://example.test/chords",
  lyrics_url:"javascript:alert(1)",
  youtube_url:"https://example.test/video",
  spotify_url:"ftp://example.test/missing",
  apple_music_url:"https://test:secret@example.test/player",
  deezer_url:"invalid link",
}),[
  {label:"Cifra",href:"https://example.test/chords"},
  {label:"YouTube",href:"https://example.test/video"},
]);
console.log("PASS: Louvor flow contracts, Lisbon time and song links. No data created and no WhatsApp messages sent.");

function asModule(path,replacements={}){
  const {outputText}=ts.transpileModule(source(path),{
    compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},
  });
  const code=Object.entries(replacements).reduce((text,[from,to])=>text.replace(from,to),outputText);
  return "data:text/javascript;base64,"+Buffer.from(code).toString("base64");
}

const roles=asModule("lib/worship-roles.ts");
const {vocalRole,worshipRoleLabel}=await import(roles);
const {suggestVocalGroups,vocalFormationChanges,nextFormationSeed,suggestBandGroups,bandFormationSignature}=await import(
  asModule("lib/worship-groups.ts",{"./worship-roles":roles})
);

assert.equal(vocalRole(["cantor_principal","ministro"]),"ministro");
assert.equal(worshipRoleLabel("ministro"),"Ministro");
const groups=["A","B","C","D"].map(code=>({code,name:"Grupo "+code}));
const singers=Array.from({length:9},(_,i)=>({
  identity:"vocal-"+i,display_name:"Vocal "+i,
  group_code:i===0?"A":null,roles:[i<4?"ministro":"backing_vocal"],
}));
const proposals=(seed,all=false)=>vocalFormationChanges(suggestVocalGroups(groups,singers,seed,all));
const initial=proposals(0);
const next=nextFormationSeed(0,JSON.stringify(initial),candidate=>JSON.stringify(proposals(candidate)));
assert.notEqual(next,null);
assert.notDeepEqual(initial,proposals(next));
assert.equal(initial.some(item=>item.identity==="vocal-0"),false);
assert.ok(proposals(0,true).every(item=>item.previous_group===null||item.previous_group==="A"));
assert.equal(suggestVocalGroups(groups,singers,0).every(team=>team.people.filter(p=>p.role==="ministro").length===1),true);
assert.equal(nextFormationSeed(0,"same",()=> "same"),null);

const artists=Array.from({length:10},(_,i)=>({
  identity:"band-"+i,display_name:"Instrumentista "+i,group_code:null,roles:i<5?["baixo","bateria"]:["teclado","guitarra","violao"],
}));
const bands=suggestBandGroups(artists,4);
const nextBands=nextFormationSeed(0,bandFormationSignature(bands),seed=>bandFormationSignature(suggestBandGroups(artists,4,seed)));
assert.notEqual(nextBands,null);
assert.equal(bands.length,4);
assert.ok(bands.every(({lineup,missing})=>lineup.length===5&&missing.length===0&&new Set(lineup.map(p=>p.person.identity)).size===5));
assert.deepEqual(suggestBandGroups([...artists].reverse(),4,7),suggestBandGroups(artists,4,7));
console.log("PASS: interchangeable vocal and band previews, balanced ministers, stable saves and no duplicate band positions.");
