"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/auth";
import { canReviewWorshipAvailability } from "@/lib/worship-availability-access";

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function managementAction(form:FormData, action:"invite"|"presence") {
  const ctx=await getAccessContext();
  if(!await canReviewWorshipAvailability(ctx)) redirect("/worship");
  const schedule=String(form.get("scheduleId")??"");
  const assignment=String(form.get("assignmentId")??"");
  const value=String(form.get(action==="invite"?"backupId":"present")??"");
  if(!uuid.test(schedule)||!uuid.test(assignment)||(action==="invite"?!uuid.test(value):!["yes","no"].includes(value))){
    redirect("/worship/management?message="+encodeURIComponent("Dados do culto ou da posição inválidos."));
  }
  const {data:slot}=await ctx.supabase.from("worship_schedule_members").select("id")
    .eq("id",assignment).eq("schedule_id",schedule).maybeSingle();
  if(!slot) redirect("/worship/management?message="+encodeURIComponent("A posição não pertence a este culto."));
  const result=action==="invite"
    ? await ctx.supabase.rpc("invite_worship_management_backup",{p_assignment_id:assignment,p_backup_id:value})
    : await ctx.supabase.rpc("record_worship_management_presence",{p_schedule_id:schedule,p_assignment_id:assignment,p_present:value==="yes"});
  for(const path of ["/worship","/worship/management","/worship/substitutions","/worship/reports"]) revalidatePath(path);
  const message=result.error?.message??(action==="invite"?"Convite enviado no Portal. A escala só muda depois do aceite.":"Presença atualizada.");
  redirect("/worship/management?"+new URLSearchParams({schedule,message}).toString());
}

export async function inviteManagementBackup(form:FormData){return managementAction(form,"invite");}
export async function recordManagementPresence(form:FormData){return managementAction(form,"presence");}
