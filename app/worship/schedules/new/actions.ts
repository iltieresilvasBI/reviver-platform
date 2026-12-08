"use server";

import {vocalGroupCode} from "@/lib/worship-groups";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {getAccessContext} from "@/lib/auth";

function csv(value:string){
  return Array.from(new Set(value.split(",").map(v=>v.trim()).filter(Boolean))).slice(0,20);
}

export async function createScheduleAndContinue(formData:FormData){
  const ctx=await getAccessContext();
  if(!ctx.isAdmin&&!ctx.isWorshipLeader) redirect("/worship");
  const supabase=ctx.supabase;
  const {data}=await supabase.auth.getClaims();
  const uid=data?.claims?.sub;
  if(!uid) redirect("/login");

  const title=String(formData.get("title")??"").trim();
  const startsAt=String(formData.get("startsAt")??"").trim();
  const callTime=String(formData.get("callTime")??"").trim()||null;
  const serviceType=String(formData.get("serviceType")??"").trim();
  const groupCode=String(formData.get("groupCode")??"").trim()||null;
  const instrumentalGroupId=String(formData.get("instrumentalGroupId")??"").trim()||null;
  if(groupCode&&!vocalGroupCode.test(groupCode)) redirect("/worship/schedules/new?message=Grupo+vocal+inválido.");
  if(instrumentalGroupId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(instrumentalGroupId)) redirect("/worship/schedules/new?message=Grupo+instrumental+inválido.");
  const themes=csv(String(formData.get("themes")??""));
  const notes=String(formData.get("notes")??"").trim()||null;

  if(!title||!startsAt||!serviceType){
    redirect("/worship/schedules/new?message="+encodeURIComponent("Título, tipo de culto e data/hora são obrigatórios."));
  }

  const {data:schedule,error}=await supabase.from("worship_schedules")
    .insert({
      title,
      service_type:serviceType,
      starts_at:startsAt,
      call_time:callTime,
      group_code:groupCode,
      instrumental_group_id:instrumentalGroupId,
      theme:themes[0]??null,
      themes,
      notes,
      status:"planned",
      publication_state:"draft",
      created_by:String(uid)
    })
    .select("id")
    .single();

  if(error||!schedule){
    redirect("/worship/schedules/new?message="+encodeURIComponent(error?.message??"Não foi possível criar a escala."));
  }

  let feedback = "";
  if (groupCode || instrumentalGroupId) {
    const { data: added, error: rosterError } = await supabase.rpc("plan_worship_schedule_groups", {
      p_schedule_id: schedule.id,
      p_include_vocals: Boolean(groupCode),
      p_instrument_group_id: instrumentalGroupId,
    });
    feedback = rosterError ? rosterError.message : rosterFeedback(added ?? 0);
  }
  revalidatePath("/worship");
  redirect(participantsHref(schedule.id, feedback));
}

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function participantsHref(scheduleId: string, message: string) {
  const params = new URLSearchParams({ schedule: scheduleId, step: "participants" });
  if (message) params.set("message", message);
  return "/worship/schedules/new?" + params.toString();
}

function rosterFeedback(added: number) {
  if (!added) return "Nenhum participante novo. Confirma a composição e a disponibilidade do grupo.";
  return added === 1 ? "1 participante adicionado." : added + " participantes adicionados.";
}

export async function fillScheduleGroup(formData: FormData) {
  const ctx = await getAccessContext();
  if (!ctx.isAdmin && !ctx.isWorshipLeader) redirect("/worship");

  const scheduleId = String(formData.get("scheduleId") ?? "");
  const instrumentalGroupId = String(formData.get("instrumentalGroupId") ?? "") || null;
  if (!uuidPattern.test(scheduleId)) redirect("/worship?message=Escala+inválida.");
  if (instrumentalGroupId && !uuidPattern.test(instrumentalGroupId)) {
    redirect(participantsHref(scheduleId, "Grupo instrumental inválido."));
  }

  const { data: added, error } = await ctx.supabase.rpc("plan_worship_schedule_groups", {
    p_schedule_id: scheduleId,
    p_include_vocals: !instrumentalGroupId,
    p_instrument_group_id: instrumentalGroupId,
  });
  revalidatePath("/worship");
  revalidatePath("/worship/schedules/new");
  redirect(participantsHref(scheduleId, error ? error.message : rosterFeedback(added ?? 0)));
}

export async function removePendingParticipant(formData: FormData) {
  const ctx = await getAccessContext();
  if (!ctx.isAdmin && !ctx.isWorshipLeader) redirect("/worship");
  const scheduleId = String(formData.get("scheduleId") ?? "");
  const personId = String(formData.get("personId") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!uuidPattern.test(scheduleId)) redirect("/worship?message=Escala+inválida.");
  if (!uuidPattern.test(personId) || !role) {
    redirect(participantsHref(scheduleId, "Participante inválido."));
  }

  const { data: removed, error } = await ctx.supabase.from("worship_schedule_pending_people")
    .delete().eq("schedule_id", scheduleId).eq("person_id", personId).eq("role", role)
    .select("person_id").maybeSingle();
  revalidatePath("/worship");
  revalidatePath("/worship/schedules/new");
  const feedback = removed ? "Participante removido." : "O registo já mudou. Revê os participantes.";
  redirect(participantsHref(scheduleId, error?.message ?? feedback));
}
