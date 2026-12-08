import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {join} from "node:path";

const root=process.cwd();
const read=(p)=>readFileSync(join(root,p),"utf8");
const check=(condition,message)=>assert.ok(condition,message);
const routes=[
  "/worship","/worship/team","/worship/schedules/new","/worship/substitutions","/worship/repertoire",
  "/worship/share","/worship/band-rotation","/worship/rotacao","/worship/import",
  "/worship/reports","/worship/themes","/academy"
];
for(const route of routes){
  const page=join(root,"app",route.slice(1),"page.tsx");
  const handler=join(root,"app",route.slice(1),"route.ts");
  check(existsSync(page)||existsSync(handler),"Broken internal route: "+route);
}
const main=read("app/worship/page.tsx");
const team=read("app/worship/team/page.tsx");
const teamActions=read("app/worship/team/actions.ts");
const preregistrationActions=read("app/worship/team/preregistration-actions.ts");
const backupPicker=read("app/worship/team/backup-picker.tsx");
const shell=read("components/app-shell.tsx");
const subs=read("app/worship/substitutions/page.tsx");
const wizard=read("app/worship/schedules/new/page.tsx");
const wizardActions=read("app/worship/schedules/new/actions.ts");
const share=read("app/worship/share/page.tsx");
const actions=read("app/worship/actions.ts");
const substitutionActions=read("app/worship/substitutions/actions.ts");
const shareActions=read("app/worship/share/actions.ts");
const loginPage=read("app/login/page.tsx");
const loginForm=read("app/login/login-form.tsx");
const adminActions=read("app/admin/actions.ts");
const repertoire=read("app/worship/repertoire/page.tsx");
const invite=read("app/convite-louvor/page.tsx");
const rotation=read("app/worship/rotacao/page.tsx");
const usersAdmin=read("app/admin/utilizadores/page.tsx");

const contracts=[
  [invite,'/login?next=%2Fworship%3Fview%3Dmine',"Invitation keeps the target member area after signup"],
  [invite,'Confirma o email recebido',"Invitation tells participants to confirm email"],
  [main,'join_preregistered_worship',"Confirmed preregistered users automatically join worship"],
  [team,'pendingRegistrations.filter',"Group counts include preregistered people"],
  [repertoire,'worship-music-search',"Song library provides a fast search"],
  [repertoire,'worship-song-grid',"Songs are displayed as discoverable song cards"],
  [repertoire,'worship-song-actions',"Song details offer relevant resources"],
  [repertoire,'memberMode&&<input type="hidden" name="view" value="mine"/>',"Search preserves the member view"],
  [team,'id="pre-registered"',"Pre-registered member directory section exists"],
  [team,'active?"Desativar":"Ativar"',"The access control reflects the participant's current status"],
  [team,'ctx.isAdmin&&<AccessToggle',"Only the general admin sees access controls"],
  [team,'Gestor do Louvor (pendente)',"Manager nomination is distinct from active access"],
  [team,'action={setWorshipMemberAccess}',"The access toggle has a server action"],
  [preregistrationActions,'ctx.isAdmin',"Only general admins can activate nominated leaders"],
  [preregistrationActions,'set_worship_member_access',"Member access changes use the restricted database function"],
  [team,'href="/worship/team?add=1#add-member"',"Add member CTA opens form instead of a closed details panel"],
  [team,'open={qs.add==="1"}',"New-member panel opens on direct link"],
  [team,'open={qs.member===member.membership_id?true:undefined}',"Edited member remains expanded after saving"],
  [teamActions,'returnGroup',"Group filter survives a member/backup save"],
  [teamActions,'&member=',"Member identity is retained after saving"],
  [actions,'Integrante aprovado.',"Member approvals have a confirmation message"],
  [actions,'Música adicionada ao repertório.',"Adding a song has visible success feedback"],
  [actions,'Música tornada pública.',"Public visibility changes confirm success"],
  [actions,'Culto semanal adicionado.',"Rotation creation confirms success"],
  [actions,'Grupo da rotação atualizado.',"Rotation adjustments confirm success"],
  [actions,'view=mine&message=',"Member actions keep participant mode"],
  [shell,'/worship/repertoire?view=mine',"Repertoire remains in participant mode"],
  [shell,'/worship/substitutions?view=mine',"Swaps remain in participant mode"],
  [repertoire,'id={"song-"+song.id}',"Song edit results have an anchor"],
  [repertoire,'const canManage=canLead&&!memberMode',"Participant mode hides repertoire editing"],
  [rotation,'active="/worship/rotacao"',"Rotation highlights proper navigation route"],
  [loginPage,"<LoginForm next={safeNext}/>","Login has a single stateful sign-in/signup form"],
  [loginForm,"{creating&&<div","Password confirmation only appears during signup"],
  [loginForm,"action={creating?signup:login}","Login and registration have distinct actions"],
  [main,"showRoleSwitcher={canLead}","Leaders can switch into member mode"],
  [main,'currentWorshipView="member"',"Member mode is explicitly selected"],
  [shell,'Administrador Geral',"General administrator has an explicit identity"],
  [adminActions,"Só o Administrador Geral titular","Admin delegation protected server-side"],
  [usersAdmin,"canGrantGeneralAdmin?","Only owner sees admin delegation controls"],
  [main,'href="/worship/schedules/new"',"Manager can start a schedule"],
  [main,'step=participants',"Manager can resume/edit participant planning"],
  [main,'href="/worship/repertoire"',"Manager can manage the song catalog"],
  [main,'href="/worship/substitutions"',"Users can open substitutions"],
  [main,'href="#my-schedules"',"Member has a working schedules anchor"],
  [main,'id="my-schedules"',"Schedules anchor destination exists"],
  [main,'href="/worship/repertoire"',"Member can open repertoire"],
  [main,'id="my-availability"',"Availability anchor destination exists"],
  [main,'action={respondToWorshipAssignment}',"Attendance response action exists"],
  [main,'action={createWorshipUnavailability}',"Availability form action exists"],
  [team,'action={decideWorship}',"Leadership membership actions exist"],
  [team,'action={createWorshipMember}',"Leaders can add existing portal members"],
  [team,'action={saveTeamMember}',"Leaders can organise groups and roles"],
  [backupPicker,'action={addManualBackup}',"Leaders can assign personal backups"],
  [backupPicker,'candidate.group!==primaryGroup',"Backup picker restricts candidates to a matching function in another group"],
  [backupPicker,"!candidate.roles.includes(role)","Backup picker requires the same function"],
  [main,'rpc("my_worship_backups")',"Members see their own configured backups"],
  [subs,'rpc("my_worship_substitution_candidates")',"Replacement picker gets the caller's assigned backups"],
  [substitutionActions,'rpc("create_worship_backup_request"', "Replacement request only targets the selected backup"],
  [team,'action={removeManualBackup}',"Leaders can remove personal backups"],
  [teamActions,'export async function saveTeamMember',"Profile assignment has server handler"],
  [teamActions,'export async function addManualBackup',"Backup assignment has server handler"],
  [teamActions,'export async function removeManualBackup',"Backup deletion has server handler"],
  [main,'href="/worship/team"',"Manager has a direct team link"],
  [main,'view=mine',"Leaders can preview read-only area"],
  [subs,'id="request-change"',"Replacement request section exists"],
  [subs,'href="#request-change"',"Replacement request link is bound"],
  [subs,'id="backup-offers"',"Backup offer section exists"],
  [subs,'href="#backup-offers"',"Backup offer link is bound"],
  [subs,'action={requestAutomaticSubstitution}',"Replacement request form is bound"],
  [subs,'action={respondAutomaticSubstitution}',"Backup accept/refuse forms bound"],
  [wizard,'action={createScheduleAndContinue}',"Create schedule action exists"],
  [wizard,'action={fillScheduleGroup}',"Assign vocal and fixed instrument groups"],
  [wizard,'participants.length+planned.length',"Participant count includes pre-registered people"],
  [wizardActions,'redirect(participantsHref(scheduleId, error ? error.message : rosterFeedback(added ?? 0)))',"Restoring a group returns to the same manager schedule"],
  [main,'!memberView&&scheduleIds.length',"Pre-registered participant information is loaded only in manager view"],
  [wizard,'action={autoFillBand}',"Fill band action exists"],
  [wizard,'action={assignWorshipMember}',"Add participant action exists"],
  [wizard,'action={updateWorshipPublication}',"Publication action exists"],
  [wizard,'action={sendScheduleWhatsApp}',"WhatsApp publication action exists"],
  [wizard,'!schedule&&id!=="details"',"Wizard prevents uncreated-schedule navigation"],
  [share,'action={saveMyWorshipCommunicationPreference}',"Notification preferences save action bound"],
  [share,'href="/worship"',"Return navigation exists"],
  [shell,'variant==="worship-member"',"Member navigation is isolated"],
  [shell,'variant==="worship-leader"',"Leader navigation is isolated"],
  [actions,'export async function respondToWorshipAssignment',"Attendance handler is implemented"],
  [actions,'export async function saveMyWorshipCommunicationPreference',"Preference handler is implemented"],
  [substitutionActions,'export async function requestAutomaticSubstitution',"Substitution handler is implemented"],
  [substitutionActions,'export async function respondAutomaticSubstitution',"Backup handler is implemented"],
  [shareActions,'export async function sendScheduleWhatsApp',"WhatsApp handler is implemented"],
];
for(const [source,needle,name] of contracts){
  check(source.includes(needle),"Flow contract failed: "+name+" (missing "+needle+")");
}
check(!main.includes("PENDÊNCIAS AUTOMÁTICAS"),"Old pending cards still present");
check(!main.includes("PRONTIDÃO DO CULTO"),"Duplicate readiness dashboard still present");
check(!main.includes("Configurar escala</h2>"),"Duplicate inline schedule editor still present");
check(team.includes("Integrantes e backups"),"Manager can administer members in dedicated screen");
check(!main.includes("Gerir integrantes"),"Member management is no longer duplicated on dashboard");
check(!wizard.includes('href={tabHref(schedule?.id,id)}') || wizard.includes('!schedule&&id!=="details"'),"Wizard tab guards missing");
for(const [name,s] of [["main",main],["team",team],["backupPicker",backupPicker],["subs",subs],["wizard",wizard],["share",share]]){
  check(!/<button(?:\s[^>]*)?\/>/.test(s),"Unexpected empty button in "+name);
}
console.log("PASS: "+routes.length+" internal routes, "+contracts.length+" journey/action contracts and anti-redundancy checks");
