"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";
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

// Read only the chosen backup after the existing scoped RPC verifies the
// requester's own assignment and the recipient's current eligibility.
// Never expose numbers in the candidate directory or send via the Cloud API.
async function directRequestLink(supabase:Awaited<ReturnType<typeof createClient>>,requestId:string){
  const {data:claims}=await supabase.auth.getClaims();
  const uid=claims?.claims?.sub;
  if(!uid||!requestId) return null;
  const {data:request,error:requestError}=await supabase.from("worship_substitution_requests")
    .select("assignment_id,requested_by_membership_id,proposed_membership_id,status")
    .eq("id",requestId).eq("status","requested").maybeSingle();
  if(requestError||!request?.proposed_membership_id) return null;
  const [{data:owner},{data:candidates,error:candidateError},{data:assignment}]=await Promise.all([
    supabase.from("network_memberships").select("id").eq("id",request.requested_by_membership_id)
      .eq("user_id",uid).eq("status","active").maybeSingle(),
    supabase.rpc("my_worship_substitution_candidates"),
    supabase.from("worship_schedule_members").select("id,schedule_id,role,membership_id").eq("id",request.assignment_id).maybeSingle()
  ]);
  if(!owner||candidateError||!assignment||assignment.membership_id!==owner.id||
    !(candidates??[]).some((c:{assignment_id:string;membership_id:string})=>c.assignment_id===assignment.id&&c.membership_id===request.proposed_membership_id)) return null;
  const {data:schedule}=await supabase.from("worship_schedules").select("title,starts_at").eq("id",assignment.schedule_id).maybeSingle();
  if(!schedule) return null;
  try{
    const admin=createAdminClient();
    const [{data:backup},{data:consent}]=await Promise.all([
      admin.from("network_memberships").select("user_id").eq("id",request.proposed_membership_id).eq("status","active").maybeSingle(),
      admin.from("worship_member_profiles").select("communication_opt_in,communication_preference").eq("membership_id",request.proposed_membership_id).maybeSingle()
    ]);
    if(!backup?.user_id||!consent?.communication_opt_in||consent.communication_preference!=="WhatsApp direto") return null;
    const {data:profile}=await admin.from("profiles").select("phone").eq("id",backup.user_id).maybeSingle();
    return directBackupWhatsAppLink({phone:profile?.phone,optIn:true,preference:consent.communication_preference,title:schedule.title,startsAt:schedule.starts_at,role:worshipRoleLabel(assignment.role)});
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
