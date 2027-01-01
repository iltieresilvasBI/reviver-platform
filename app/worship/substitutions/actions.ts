"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {directBackupWhatsAppLink} from "@/lib/worship-backup-contact";
import {worshipRoleLabel} from "@/lib/worship-roles";
import {getWhatsAppConfigStatus,processWhatsAppOutbox,queueSubstitutionWhatsApp} from "@/lib/whatsapp";

function substitutionResult(formData:FormData,message:string){
  const params=new URLSearchParams({message});
  if(formData.get("view")==="mine") params.set("view","mine");
  const schedule=String(formData.get("scheduleId")??"");
  if(schedule) params.set("schedule",schedule);
  redirect("/worship/substitutions?"+params.toString()+"#request-change");
}

// A scoped database RPC enforces ownership of the pending request, current
// backup eligibility and the recipient's explicit opt-in. No admin key needed.
async function directRequestLink(supabase:Awaited<ReturnType<typeof createClient>>,requestId:string){
  if(!requestId) return null;
  try{
    const {data,error}=await supabase.rpc("my_worship_direct_backup_contact",{p_request_id:requestId}).maybeSingle();
    const contact=data as {phone:string|null;title:string;starts_at:string;role:string}|null;
    if(error||!contact) return null;
    return directBackupWhatsAppLink({
      phone:contact.phone,optIn:true,preference:"WhatsApp direto",title:contact.title,
      startsAt:contact.starts_at,role:worshipRoleLabel(contact.role)
    });
  }catch{
    return null;
  }
}

export async function openBackupWhatsApp(formData:FormData){
  const supabase=await createClient();
  const href=await directRequestLink(supabase,String(formData.get("requestId")??""));
  if(href) redirect(href);
  substitutionResult(formData,"Pedido no Portal. O backup precisa de autorizar WhatsApp direto e ter um contacto internacional válido; se necessário, contacta-o pessoalmente.");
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

  const wantsDirect=formData.get("delivery")==="whatsapp";
  if(wantsDirect){
    const href=await directRequestLink(supabase,String(requestId));
    revalidatePath("/worship/substitutions");
    revalidatePath("/worship");
    if(href) redirect(href);
    return substitutionResult(formData,"Pedido registado. O backup ainda não tem WhatsApp direto autorizado ou contacto válido. Contacta-o pessoalmente e pede-lhe que aceite em Trocas.");
  }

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

export async function cancelAutomaticSubstitution(formData:FormData){
  const requestId=String(formData.get("requestId")??"");
  if(!requestId) return substitutionResult(formData,"Pedido inválido.");
  const supabase=await createClient();
  const {error}=await supabase.rpc("cancel_worship_backup_request",{p_request_id:requestId});
  if(error) return substitutionResult(formData,error.message);
  revalidatePath("/worship");
  revalidatePath("/worship/substitutions");
  substitutionResult(formData,"Pedido cancelado. A escala continua contigo e o backup já não pode aceitar.");
}
