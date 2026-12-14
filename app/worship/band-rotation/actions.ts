"use server";
import {canReviewWorshipAvailability} from "@/lib/worship-availability-access";
import {getAccessContext} from "@/lib/auth";
import {vocalRoles as vocalRoleCodes} from "@/lib/worship-roles";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";

const allowedBandRoles=["violao","guitarra","baixo","bateria","teclado"] as const;

function csv(value:string){
  return Array.from(new Set(value.split(",").map(v=>v.trim()).filter(Boolean))).slice(0,20);
}

function lisbonDate(value:string){
  return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
}

export async function createBandTemplate(formData:FormData){
  const supabase=await createClient();
  const {data}=await supabase.auth.getClaims();
  const uid=data?.claims?.sub;
  if(!uid) redirect("/login");
  const name=String(formData.get("name")??"").trim();
  const serviceTypes=csv(String(formData.get("serviceTypes")??""));
  if(!name) redirect("/worship/band-rotation?message="+encodeURIComponent("Indica o nome da combinação."));
  const {error}=await supabase.from("worship_band_templates").insert({
    name,service_types:serviceTypes,created_by:String(uid)
  });
  if(error) redirect("/worship/band-rotation?message="+encodeURIComponent(error.message));
  revalidatePath("/worship/band-rotation");
}

export async function addBandTemplateSlot(formData:FormData){
  const supabase=await createClient();
  const templateId=String(formData.get("templateId")??"");
  const role=String(formData.get("role")??"");
  const requiredCount=Math.max(1,Math.min(4,Number(formData.get("requiredCount")??1)||1));
  if(!allowedBandRoles.includes(role as any)) redirect("/worship/band-rotation?message="+encodeURIComponent("Instrumento inválido."));
  const {error}=await supabase.from("worship_band_template_slots").upsert({
    template_id:templateId,role,required_count:requiredCount
  },{onConflict:"template_id,role"});
  if(error) redirect("/worship/band-rotation?message="+encodeURIComponent(error.message));
  revalidatePath("/worship/band-rotation");
}

export async function deleteBandTemplateSlot(formData:FormData){
  const supabase=await createClient();
  const slotId=String(formData.get("slotId")??"");
  const {error}=await supabase.from("worship_band_template_slots").delete().eq("id",slotId);
  if(error) redirect("/worship/band-rotation?message="+encodeURIComponent(error.message));
  revalidatePath("/worship/band-rotation");
}

export async function autoFillBand(formData:FormData){
  const ctx=await getAccessContext();
  const supabase=ctx.supabase;
  const scheduleId=String(formData.get("scheduleId")??"");
  const templateId=String(formData.get("templateId")??"");
  const returnToParticipants=formData.get("returnToParticipants")==="true";
  const bandResult=(message:string)=>redirect(returnToParticipants&&scheduleId
    ?"/worship/schedules/new?"+new URLSearchParams({schedule:scheduleId,step:"participants",message}).toString()
    :"/worship/band-rotation?"+new URLSearchParams({schedule:scheduleId,message}).toString());
  if(!await canReviewWorshipAvailability(ctx)) bandResult("Só o Adm Geral pode preencher com base na disponibilidade da equipa.");
  const [{data:schedule,error:scheduleError},{data:slots,error:slotError},{data:profiles,error:profileError},{data:existing}]=await Promise.all([
    supabase.from("worship_schedules").select("id,starts_at").eq("id",scheduleId).maybeSingle(),
    supabase.from("worship_band_template_slots").select("role,required_count,sort_order").eq("template_id",templateId).order("sort_order"),
    supabase.from("worship_member_profiles").select("membership_id,roles,active").eq("active",true),
    supabase.from("worship_schedule_members").select("membership_id,role").eq("schedule_id",scheduleId),
  ]);
  if(scheduleError||slotError||profileError||!schedule){
    bandResult(scheduleError?.message??slotError?.message??profileError?.message??"Dados da escala indisponíveis.");
  }
  if(!schedule) return;
  if(!(slots??[]).length) bandResult("Esta combinação ainda não tem instrumentos.");

  const day=lisbonDate(schedule.starts_at);
  const cutoff=new Date(schedule.starts_at); cutoff.setDate(cutoff.getDate()-120);
  const [{data:unavailability,error:unavailabilityError},{data:history}]=await Promise.all([
    supabase.from("worship_member_unavailability").select("membership_id").lte("starts_on",day).gte("ends_on",day),
    supabase.from("worship_schedule_members")
      .select("membership_id,role,worship_schedules!inner(starts_at,status)")
      .gte("worship_schedules.starts_at",cutoff.toISOString())
      .lt("worship_schedules.starts_at",schedule.starts_at)
      .neq("worship_schedules.status","cancelled"),
  ]);

  if(unavailabilityError) bandResult("Disponibilidade indisponível. Nenhum participante foi alterado.");
  const unavailable=new Set((unavailability??[]).map((x:any)=>x.membership_id));
  const used=new Set((existing??[]).map((x:any)=>x.membership_id));
  const existingKeys=new Set((existing??[]).map((x:any)=>x.membership_id+"|"+(x.role??"")));
  const load=new Map<string,number>();
  const roleLoad=new Map<string,number>();
  for(const row of history??[]){
    load.set(row.membership_id,(load.get(row.membership_id)??0)+1);
    roleLoad.set(row.membership_id+"|"+(row.role??""),(roleLoad.get(row.membership_id+"|"+(row.role??""))??0)+1);
  }

  const expanded=(slots??[]).flatMap((slot:any)=>Array.from({length:slot.required_count},()=>slot.role));
  expanded.sort((a:string,b:string)=>{
    const ca=(profiles??[]).filter((p:any)=>Array.isArray(p.roles)&&p.roles.includes(a)).length;
    const cb=(profiles??[]).filter((p:any)=>Array.isArray(p.roles)&&p.roles.includes(b)).length;
    return ca-cb;
  });

  const rows:any[]=[];
  const missing:string[]=[];
  for(const role of expanded){
    const candidates=(profiles??[])
      .filter((p:any)=>Array.isArray(p.roles)&&p.roles.includes(role)&&!unavailable.has(p.membership_id)&&!used.has(p.membership_id))
      .sort((a:any,b:any)=>{
        const sa=(load.get(a.membership_id)??0)*10+(roleLoad.get(a.membership_id+"|"+role)??0)*4;
        const sb=(load.get(b.membership_id)??0)*10+(roleLoad.get(b.membership_id+"|"+role)??0)*4;
        return sa-sb;
      });
    const picked=candidates[0];
    if(!picked){missing.push(role);continue;}
    const key=picked.membership_id+"|"+role;
    if(existingKeys.has(key)){used.add(picked.membership_id);continue;}
    rows.push({schedule_id:scheduleId,membership_id:picked.membership_id,role});
    used.add(picked.membership_id);
  }

  if(rows.length){
    const {error}=await supabase.from("worship_schedule_members").insert(rows);
    if(error) bandResult(error.message);
  }
  revalidatePath("/worship");
  revalidatePath("/worship/schedules/new");
  bandResult(
    rows.length+" instrumentista"+(rows.length===1?"":"s")+" adicionado"+(rows.length===1?"":"s")+
    (missing.length?" · faltou cobrir: "+missing.join(", "):" · banda coberta")
  );
}

export async function generateAutomaticBackups(_formData:FormData){
  const supabase=await createClient();
  const cutoff=new Date(); cutoff.setDate(cutoff.getDate()-120);
  const [{data:profiles,error:profileError},{data:history,error:historyError}]=await Promise.all([
    supabase.from("worship_member_profiles").select("membership_id,roles,group_code,active").eq("active",true),
    supabase.from("worship_schedule_members")
      .select("membership_id,role,worship_schedules!inner(starts_at,status)")
      .gte("worship_schedules.starts_at",cutoff.toISOString())
      .neq("worship_schedules.status","cancelled"),
  ]);
  if(profileError||historyError) redirect("/worship/band-rotation?message="+encodeURIComponent(profileError?.message??historyError?.message??"Não foi possível gerar backups."));

  const load=new Map<string,number>();
  const roleLoad=new Map<string,number>();
  for(const row of history??[]){
    load.set(row.membership_id,(load.get(row.membership_id)??0)+1);
    roleLoad.set(row.membership_id+"|"+(row.role??""),(roleLoad.get(row.membership_id+"|"+(row.role??""))??0)+1);
  }

  const rows:any[]=[];
  const vocalRoles:readonly string[]=vocalRoleCodes;
  const profilesList=profiles??[];
  const singers=profilesList.filter((p:any)=>Array.isArray(p.roles)&&p.roles.some((role:string)=>vocalRoles.includes(role)));
  const backupDuty=new Map<string,number>();

  const differentGroups=(a:{group_code:string|null},b:{group_code:string|null})=>
    Boolean(a.group_code&&b.group_code&&a.group_code!==b.group_code);

  // Vocais: exatamente 2 backups fixos por cantor. A mesma dupla é usada para todas as funções vocais
  // que o cantor exerce. A distribuição minimiza quantas pessoas dependem de cada backup.
  const orderedSingers=[...singers].sort((a:any,b:any)=>{
    const ca=singers.filter((p:any)=>p.membership_id!==a.membership_id&&differentGroups(a,p)&&vocalRoles.every(role=>!a.roles.includes(role)||p.roles.includes(role))).length;
    const cb=singers.filter((p:any)=>p.membership_id!==b.membership_id&&differentGroups(b,p)&&vocalRoles.every(role=>!b.roles.includes(role)||p.roles.includes(role))).length;
    return ca-cb;
  });

  for(const primary of orderedSingers){
    const primaryVocalRoles=(primary.roles??[]).filter((role:string)=>vocalRoles.includes(role));
    const candidates=singers
      .filter((p:any)=>p.membership_id!==primary.membership_id&&differentGroups(primary,p))
      .filter((p:any)=>primaryVocalRoles.every((role:string)=>Array.isArray(p.roles)&&p.roles.includes(role)))
      .sort((a:any,b:any)=>{
        const scoreA=(backupDuty.get(a.membership_id)??0)*100+(load.get(a.membership_id)??0);
        const scoreB=(backupDuty.get(b.membership_id)??0)*100+(load.get(b.membership_id)??0);
        return scoreA-scoreB;
      })
      .slice(0,2);

    for(const [index,backup] of candidates.entries()){
      backupDuty.set(backup.membership_id,(backupDuty.get(backup.membership_id)??0)+1);
      for(const role of primaryVocalRoles){
        rows.push({
          primary_membership_id:primary.membership_id,
          role,
          backup_membership_id:backup.membership_id,
          priority:index+1,
          generated_at:new Date().toISOString(),
          active:true
        });
      }
    }
  }

  // Banda: mantém até 5 backups por instrumento, porque a cobertura depende da função tocada.
  for(const primary of profilesList){
    const instrumentalRoles=(Array.isArray(primary.roles)?primary.roles:[]).filter((role:string)=>allowedBandRoles.includes(role as any));
    for(const role of instrumentalRoles){
      const candidates=profilesList
        .filter((p:any)=>p.membership_id!==primary.membership_id&&differentGroups(primary,p)&&Array.isArray(p.roles)&&p.roles.includes(role))
        .sort((a:any,b:any)=>{
          const sa=(load.get(a.membership_id)??0)*10+(roleLoad.get(a.membership_id+"|"+role)??0)*4;
          const sb=(load.get(b.membership_id)??0)*10+(roleLoad.get(b.membership_id+"|"+role)??0)*4;
          return sa-sb;
        })
        .slice(0,5);
      candidates.forEach((backup:any,index:number)=>rows.push({
        primary_membership_id:primary.membership_id,
        role,
        backup_membership_id:backup.membership_id,
        priority:index+1,
        generated_at:new Date().toISOString(),
        active:true
      }));
    }
  }

  const {error:deleteError}=await supabase.from("worship_member_backup_pool").delete().gte("priority",1);
  if(deleteError) redirect("/worship/band-rotation?message="+encodeURIComponent(deleteError.message));
  if(rows.length){
    const {error}=await supabase.from("worship_member_backup_pool").insert(rows);
    if(error) redirect("/worship/band-rotation?message="+encodeURIComponent(error.message));
  }
  revalidatePath("/worship/band-rotation");
  revalidatePath("/worship/substitutions");
  redirect("/worship/band-rotation?message="+encodeURIComponent(
    "Backups recalculados. Cada cantor ficou com até 2 backups fixos e a banda manteve a cobertura por instrumento."
  ));
}
