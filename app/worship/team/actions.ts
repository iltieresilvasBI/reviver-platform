"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {getAccessContext} from "@/lib/auth";

import {worshipRoleCodes as roles} from "@/lib/worship-roles";
import {formationSeed,listVocalGroups,suggestVocalGroups,vocalFormationChanges,vocalGroupCode} from "@/lib/worship-groups";

function returnWith(message:string,formData?:FormData):never{
  const member=String(formData?.get("returnMemberId")??formData?.get("membershipId")??formData?.get("primaryMembershipId")??"");
  const group=String(formData?.get("returnGroup")??"");
  const pending=member.startsWith("person:");
  const extra=(member?"&member="+encodeURIComponent(member):"")+(vocalGroupCode.test(group)?"&group="+group:"");
  redirect("/worship/team?message="+encodeURIComponent(message)+extra+(pending?"#pre-registered":member?"#members":group?"#group-members":""));
}

async function requireLeader(){
  const ctx=await getAccessContext();
  if(!ctx.isAdmin&&!ctx.isWorshipLeader) returnWith("Apenas líderes podem gerir a equipa.");
  return ctx.supabase;
}

export async function saveTeamMember(formData:FormData){
  const supabase=await requireLeader();
  const membershipId=String(formData.get("membershipId")??"");
  if(!membershipId) returnWith("Seleciona um integrante.",formData);
  const groupCode=String(formData.get("groupCode")??"");
  const selected=formData.getAll("roles").map(String);
  if(!membershipId||!selected.every(x=>roles.includes(x))||!vocalGroupCode.test(groupCode)&&groupCode!=="")
    returnWith("Grupo ou funções inválidos.",formData);
  const {data:network}=await supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
  const {data:membership}=await supabase.from("network_memberships").select("id,status")
    .eq("id",membershipId).eq("network_id",network?.id??"").maybeSingle();
  if(!membership||membership.status!=="active") returnWith("O integrante precisa estar ativo no Louvor.",formData);
  const {data:existing,error:readError}=await supabase.from("worship_member_profiles").select("notes")
    .eq("membership_id",membershipId).maybeSingle();
  if(readError) returnWith("Não foi possível consultar o perfil.",formData);
  const {error}=await supabase.from("worship_member_profiles").upsert({
    membership_id:membershipId,group_code:groupCode||null,roles:[...new Set(selected)],
    notes:existing?.notes??null,active:true,updated_at:new Date().toISOString()
  },{onConflict:"membership_id"});
  if(error) returnWith("Não foi possível guardar: "+error.message,formData);
  revalidatePath("/worship/team");
  revalidatePath("/worship/schedules/new");
  const groupSuffix=vocalGroupCode.test(groupCode)?"&group="+groupCode:"";
  redirect("/worship/team?message="+encodeURIComponent("Integrante atualizado.")+"&member="+encodeURIComponent(membershipId)+groupSuffix+"#members");
}

export async function saveDirectoryRoles(formData:FormData){
  const supabase=await requireLeader();
  const identity=String(formData.get("primaryMembershipId")??"");
  const group=String(formData.get("groupCode")??"");
  const selected=formData.getAll("roles").map(String);
  if(!identity.startsWith("person:")||!selected.every(x=>roles.includes(x))||!vocalGroupCode.test(group)&&group!=="")
    returnWith("Grupo ou funções inválidos.",formData);
  const {error}=await supabase.rpc("save_worship_directory_roles",{
    p_person_id:identity.slice(7),p_group:group||null,p_roles:[...new Set(selected)],
  });
  if(error) returnWith(error.message,formData);
  revalidatePath("/worship/team");
  revalidatePath("/worship/schedules/new");
  revalidatePath("/worship/substitutions");
  formData.set("returnGroup",group);
  returnWith("Grupo e funções atualizados.",formData);
}

async function changeManualBackup(formData:FormData,remove:boolean){
  const supabase=await requireLeader();
  const primaryId=String(formData.get("primaryMembershipId")??"");
  const backupId=String(formData.get("backupMembershipId")??"");
  const role=String(formData.get("role")??"");
  const priority=Number(formData.get("priority")??1);
  if(!primaryId||!backupId||primaryId===backupId) returnWith("Escolhe dois integrantes diferentes.",formData);
  if(!roles.includes(role)||![1,2,3,4,5].includes(priority)) returnWith("Função ou prioridade inválida.",formData);
  const {error}=await supabase.rpc("save_worship_backup",{
    p_primary_key:primaryId,p_backup_key:backupId,p_role:role,p_priority:priority,p_remove:remove,
  });
  if(error) returnWith(error.message,formData);
  revalidatePath("/worship/team");
  revalidatePath("/worship");
  revalidatePath("/worship/substitutions");
  returnWith(remove?"Backup removido.":"Backup atribuído.",formData);
}

export async function addManualBackup(formData:FormData){
  return changeManualBackup(formData,false);
}

export async function removeManualBackup(formData:FormData){
  return changeManualBackup(formData,true);
}

export async function createVocalGroup(formData:FormData){
  const supabase=await requireLeader();
  const requestedCode=String(formData.get("code")??"").trim().toUpperCase();
  const name=String(formData.get("name")??"").trim();
  if(name.length<2||name.length>80||requestedCode&&!vocalGroupCode.test(requestedCode))
    returnWith("Indica um nome entre 2 e 80 caracteres e, se quiseres, um código válido.");
  let code=requestedCode;
  if(!code){
    const used=new Set((await listVocalGroups(supabase)).map(group=>group.code));
    code=[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find(value=>!used.has(value))??"";
    if(!code){
      let sequence=1;
      while(used.has("G"+sequence)) sequence++;
      code="G"+sequence;
    }
  }
  const {error}=await supabase.from("worship_vocal_groups").insert({code,name});
  if(error) returnWith(error.code==="23505"?"Já existe um grupo com esse código ou nome.":error.message);
  revalidatePath("/worship/team");
  revalidatePath("/worship/rotacao");
  revalidatePath("/worship/schedules/new");
  redirect("/worship/team?group="+code+"&message="+encodeURIComponent("Grupo vocal criado.")+"#group-members");
}

export async function applyVocalFormation(formData:FormData){
  const supabase=await requireLeader();
  const [groups,{data:people,error}]=await Promise.all([
    listVocalGroups(supabase),
    supabase.from("worship_backup_roster").select("identity,display_name,group_code,roles"),
  ]);
  if(error) returnWith(error.message);
  const seed=formationSeed(formData.get("seed"));
  const includeAssigned=formData.get("scope")==="all";
  const proposal=vocalFormationChanges(suggestVocalGroups(groups,people??[],seed,includeAssigned));
  if(JSON.stringify(proposal)!==formData.get("formation"))
    returnWith("A equipa mudou. Volta a gerar a proposta.");
  if(!proposal.length) returnWith("Sem novos membros para distribuir.");
  const {error:saveError,data}=await supabase.rpc("save_worship_vocal_formation",{p_formation:proposal});
  if(saveError) returnWith(saveError.message);
  revalidatePath("/worship/team");
  revalidatePath("/worship/schedules/new");
  revalidatePath("/worship/rotacao");
  returnWith(data+" integrantes distribuídos pelos grupos vocais.");
}

async function changeVocalGroupMember(formData:FormData,remove:boolean){
  const supabase=await requireLeader();
  const identity=String(formData.get("identity")??"");
  const group=String(formData.get("returnGroup")??"");
  if(!/^(?:person:)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(identity)||!vocalGroupCode.test(group))
    returnWith("Seleciona um integrante e um grupo válidos.",formData);
  const {error}=await supabase.rpc("set_worship_vocal_group_assignment",{
    p_identity:identity,p_expected_group:remove?group:null,p_new_group:remove?null:group,
  });
  if(error) returnWith(error.message,formData);
  revalidatePath("/worship/team");
  revalidatePath("/worship/schedules/new");
  revalidatePath("/worship/substitutions");
  revalidatePath("/worship");
  returnWith(remove?"Integrante retirado do grupo.":"Integrante adicionado ao grupo.",formData);
}

export async function addVocalGroupMember(formData:FormData){
  return changeVocalGroupMember(formData,false);
}

export async function removeVocalGroupMember(formData:FormData){
  return changeVocalGroupMember(formData,true);
}
