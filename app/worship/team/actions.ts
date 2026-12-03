"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {getAccessContext} from "@/lib/auth";

const roles=["cantor_principal","backing_vocal","violao","guitarra","baixo","bateria","teclado","tecnico_som","iluminacao"] as const;
const groups=["A","B","C","D"];

function returnWith(message:string):never{
  redirect("/worship/team?message="+encodeURIComponent(message));
}

async function requireLeader(){
  const ctx=await getAccessContext();
  if(!ctx.isAdmin&&!ctx.isWorshipLeader) returnWith("Apenas líderes podem gerir a equipa.");
  return ctx.supabase;
}

export async function saveTeamMember(formData:FormData){
  const supabase=await requireLeader();
  const membershipId=String(formData.get("membershipId")??"");
  const groupCode=String(formData.get("groupCode")??"");
  const selected=formData.getAll("roles").map(String);
  if(!membershipId||!selected.every(x=>roles.includes(x as typeof roles[number]))||!groups.includes(groupCode)&&groupCode!=="")
    returnWith("Grupo ou funções inválidos.");
  const {data:network}=await supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
  const {data:membership}=await supabase.from("network_memberships").select("id,status")
    .eq("id",membershipId).eq("network_id",network?.id??"").maybeSingle();
  if(!membership||membership.status!=="active") returnWith("O integrante precisa estar ativo no Louvor.");
  const {data:existing,error:readError}=await supabase.from("worship_member_profiles").select("notes")
    .eq("membership_id",membershipId).maybeSingle();
  if(readError) returnWith("Não foi possível consultar o perfil.");
  const {error}=await supabase.from("worship_member_profiles").upsert({
    membership_id:membershipId,group_code:groupCode||null,roles:[...new Set(selected)],
    notes:existing?.notes??null,active:true,updated_at:new Date().toISOString()
  },{onConflict:"membership_id"});
  if(error) returnWith("Não foi possível guardar: "+error.message);
  revalidatePath("/worship/team");
  revalidatePath("/worship/schedules/new");
  returnWith("Integrante atualizado.");
}

export async function addManualBackup(formData:FormData){
  const supabase=await requireLeader();
  const primaryId=String(formData.get("primaryMembershipId")??"");
  const backupId=String(formData.get("backupMembershipId")??"");
  const role=String(formData.get("role")??"");
  const priority=Number(formData.get("priority")??1);
  if(!primaryId||!backupId||primaryId===backupId) returnWith("Escolhe dois integrantes diferentes.");
  if(!roles.includes(role as typeof roles[number])||![1,2,3,4,5].includes(priority)) returnWith("Função ou prioridade inválida.");
  const {data:network}=await supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
  if(!network) returnWith("Ministério não encontrado.");
  const [{data:memberships,error:memberError},{data:profiles,error:profileError}]=await Promise.all([
    supabase.from("network_memberships").select("id,status").eq("network_id",network.id).in("id",[primaryId,backupId]),
    supabase.from("worship_member_profiles").select("membership_id,roles,active").in("membership_id",[primaryId,backupId])
  ]);
  if(memberError||profileError) returnWith("Não foi possível verificar os integrantes.");
  if((memberships??[]).length!==2||memberships?.some((m:any)=>m.status!=="active")) returnWith("Os dois integrantes têm de estar ativos.");
  if((profiles??[]).length!==2||profiles?.some((p:any)=>!p.active||!(p.roles??[]).includes(role))) returnWith("Os dois integrantes precisam ter a função selecionada.");
  const {data:priorityTaken,error:priorityError}=await supabase.from("worship_member_backup_pool")
    .select("backup_membership_id").eq("primary_membership_id",primaryId).eq("role",role)
    .eq("priority",priority).eq("active",true).maybeSingle();
  if(priorityError) returnWith("Não foi possível verificar a prioridade do backup.");
  if(priorityTaken&&priorityTaken.backup_membership_id!==backupId)
    returnWith("Essa prioridade já está atribuída a outro backup desta função. Remove ou altera o backup anterior.");
  const {error}=await supabase.from("worship_member_backup_pool").upsert({
    primary_membership_id:primaryId,backup_membership_id:backupId,role,priority,active:true,generated_at:new Date().toISOString()
  },{onConflict:"primary_membership_id,role,backup_membership_id"});
  if(error) returnWith("Não foi possível atribuir backup: "+error.message);
  revalidatePath("/worship/team");
  revalidatePath("/worship/substitutions");
  returnWith("Backup atribuído.");
}

export async function removeManualBackup(formData:FormData){
  const supabase=await requireLeader();
  const primaryId=String(formData.get("primaryMembershipId")??"");
  const backupId=String(formData.get("backupMembershipId")??"");
  const role=String(formData.get("role")??"");
  if(!primaryId||!backupId||!roles.includes(role as typeof roles[number])) returnWith("Backup inválido.");
  const {error}=await supabase.from("worship_member_backup_pool").delete()
    .eq("primary_membership_id",primaryId).eq("backup_membership_id",backupId).eq("role",role);
  if(error) returnWith("Não foi possível remover backup: "+error.message);
  revalidatePath("/worship/team");
  revalidatePath("/worship/substitutions");
  returnWith("Backup removido.");
}
