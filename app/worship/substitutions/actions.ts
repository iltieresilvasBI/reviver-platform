"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {getWhatsAppConfigStatus,processWhatsAppOutbox,queueSubstitutionWhatsApp} from "@/lib/whatsapp";

function substitutionResult(formData:FormData,message:string){
  const params=new URLSearchParams({message});
  if(formData.get("view")==="mine") params.set("view","mine");
  const schedule=String(formData.get("scheduleId")??"");
  if(schedule) params.set("schedule",schedule);
  redirect("/worship/substitutions?"+params.toString()+"#request-change");
}

export async function requestAutomaticSubstitution(formData:FormData){
  const supabase=await createClient();
  const assignmentId=String(formData.get("assignmentId")??"");
  const backupId=String(formData.get("backupMembershipId")??"");
  const note=String(formData.get("requesterNote")??"").trim()||null;
  if(!assignmentId||!backupId) return substitutionResult(formData,"Escolhe um dos teus backups.");

  const {data:requestId,error}=await supabase.rpc("create_worship_backup_request",{
    p_assignment_id:assignmentId,p_backup_membership_id:backupId,p_note:note,
  });
  if(error||!requestId) return substitutionResult(formData,error?.message??"Não foi possível enviar o pedido.");

  let whatsappQueued=0;
  if(getWhatsAppConfigStatus().configured){
    try{
      const queued=await queueSubstitutionWhatsApp(requestId);
      whatsappQueued=queued.queued;
      if(queued.queued) await processWhatsAppOutbox(10);
    }catch(error){
      console.error("WhatsApp substitution notification failed",error);
    }
  }

  revalidatePath("/worship/substitutions");
  revalidatePath("/worship");
  substitutionResult(formData,whatsappQueued
    ?"Pedido enviado ao backup no portal. A notificação por WhatsApp entrou na fila."
    :"Pedido registado no Portal. Contacta diretamente o backup e pede-lhe que aceite em Trocas.");
}

export async function respondAutomaticSubstitution(formData:FormData){
  const supabase=await createClient();
  const offerId=String(formData.get("offerId")??"");
  const decision=String(formData.get("decision")??"");
  if(!["accept","decline"].includes(decision)) redirect("/worship/substitutions?message="+encodeURIComponent("Resposta inválida."));

  if(decision==="accept"){
    const {error}=await supabase.rpc("accept_worship_substitution_offer",{p_offer_id:offerId});
    if(error) return substitutionResult(formData,error.message);
    revalidatePath("/worship");
    revalidatePath("/worship/substitutions");
    return substitutionResult(formData,"Substituição confirmada. A escala foi atualizada automaticamente.");
  }

  const {error}=await supabase.rpc("decline_worship_backup_offer",{p_offer_id:offerId});
  if(error) return substitutionResult(formData,error.message);
  revalidatePath("/worship/substitutions");
  substitutionResult(formData,"Resposta registada.");
}
