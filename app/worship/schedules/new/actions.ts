"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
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
  if(groupCode&&!["A","B","C","D"].includes(groupCode)) redirect("/worship/schedules/new?message=Grupo+vocal+inválido.");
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

  // Populate only active members with compatible vocal/instrumental roles.
  // Never send WhatsApp or add an inactive/unavailable person.
  const allowedInstrumentRoles=["violao","guitarra","baixo","bateria","teclado"];
  const proposed:{membership_id:string;role:string}[]=[];
  if(groupCode){
    const {data:profiles}=await supabase.from("worship_member_profiles")
      .select("membership_id,roles").eq("group_code",groupCode).eq("active",true);
    for(const p of profiles??[]){
      const role=(p.roles??[]).find((r:string)=>["cantor_principal","backing_vocal"].includes(r));
      if(role) proposed.push({membership_id:p.membership_id,role});
    }
  }
  if(instrumentalGroupId){
    const {data:group}=await supabase.from("worship_instrument_groups").select("id").eq("id",instrumentalGroupId).eq("active",true).maybeSingle();
    if(group){
      const {data:members}=await supabase.from("worship_instrument_group_members")
        .select("membership_id,instrument").eq("group_id",group.id);
      for(const m of members??[]){
        if(allowedInstrumentRoles.includes(m.instrument)) proposed.push({membership_id:m.membership_id,role:m.instrument});
      }
    }
  }
  let added=0;
  let missed=0;
  if(proposed.length){
    const ids=[...new Set(proposed.map(p=>p.membership_id))];
    const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(startsAt));
    const [{data:memberships},{data:profiles},{data:unavailable}]=await Promise.all([
      supabase.from("network_memberships").select("id,status").in("id",ids),
      supabase.from("worship_member_profiles").select("membership_id,roles,active").in("membership_id",ids),
      supabase.from("worship_member_unavailability").select("membership_id").in("membership_id",ids).lte("starts_on",day).gte("ends_on",day)
    ]);
    const active=new Set((memberships??[]).filter(m=>m.status==="active").map(m=>m.id));
    const profile=new Map((profiles??[]).map(p=>[p.membership_id,p]));
    const out=new Set((unavailable??[]).map(p=>p.membership_id));
    const unique=new Set<string>();
    const rows=proposed.flatMap(p=>{
      const key=p.membership_id+"|"+p.role;
      const member=profile.get(p.membership_id);
      if(unique.has(key)||!active.has(p.membership_id)||out.has(p.membership_id)||!member?.active||!member?.roles?.includes(p.role)){missed++;return [];}
      unique.add(key);return [{schedule_id:schedule.id,...p}];
    });
    if(rows.length){
      const {error:assignError}=await supabase.from("worship_schedule_members").insert(rows);
      if(assignError) missed+=rows.length; else added=rows.length;
    }
  }
  revalidatePath("/worship");
  const feedback=groupCode||instrumentalGroupId?"&message="+encodeURIComponent(added+" participantes adicionados automaticamente"+(missed?" · "+missed+" não adicionados (verifica a equipa e a disponibilidade)":"")):"";
  redirect("/worship/schedules/new?schedule="+schedule.id+"&step=participants"+feedback);
}
